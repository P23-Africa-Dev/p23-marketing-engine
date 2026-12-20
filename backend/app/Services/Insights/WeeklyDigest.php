<?php

namespace App\Services\Insights;

use App\Http\Controllers\Api\Legacy\EbookController;
use App\Models\Crm\CrmLead;
use App\Models\Customers\CustomerEngagement;
use App\Models\Insights\InsightAnomaly;
use App\Models\Marketing\Campaign;
use App\Services\Analytics\AnalyticsData;
use App\Services\Reporting\LeadAttribution;
use App\Support\Reporting\Format;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * The Monday email to admins and supervisors: the last seven full days
 * against the seven before (UTC days, the whole workspace), new hot leads,
 * the campaigns and content that brought leads, what changed, leads waiting
 * for a first response, and stalled deals.
 */
class WeeklyDigest
{
    public function __construct(
        private readonly LeadAttribution $attribution,
        private readonly SpeedToLead $speed,
        private readonly AnalyticsData $data,
    ) {}

    /** @return array<string, mixed> */
    public function build(int $organizationId, ?CarbonImmutable $now = null): array
    {
        $now ??= CarbonImmutable::now('UTC');
        $end = $now->utc()->startOfDay();
        $start = $end->subDays(7);
        $prevStart = $start->subDays(7);

        $kpi = function (string $label, callable $count) use ($start, $end, $prevStart) {
            $current = (float) $count($start, $end);
            $previous = (float) $count($prevStart, $start);

            return ['label' => $label, 'value' => $current, 'previous' => $previous,
                'change' => $previous > 0 ? round(($current - $previous) / $previous * 100, 1) : null];
        };
        $leads = fn (string $col) => fn ($a, $b) => CrmLead::query()->where('organization_id', $organizationId)
            ->whereRaw($col === 'acquired_at' ? 'COALESCE(acquired_at, created_at) >= ? AND COALESCE(acquired_at, created_at) < ?' : "{$col} >= ? AND {$col} < ?", [$a, $b])
            ->count();

        $kpis = [
            $kpi('Website visits', fn ($a, $b) => DB::table('web_sessions')->where('started_at', '>=', $a)->where('started_at', '<', $b)->count()),
            $kpi('New leads', $leads('acquired_at')),
            $kpi('Qualified', $leads('qualified_at')),
            $kpi('Won', $leads('converted_at')),
            $kpi('Revenue', fn ($a, $b) => round((float) CustomerEngagement::query()->notCancelled()
                ->where('starts_at', '>=', $a)->where('starts_at', '<', $b)
                ->get(['id', 'value', 'currency', 'value_usd'])->sum(fn ($e) => $e->gbp()), 2)),
        ];

        $sources = CrmLead::query()->where('organization_id', $organizationId)
            ->whereRaw('COALESCE(acquired_at, created_at) >= ? AND COALESCE(acquired_at, created_at) < ?', [$start, $end])
            ->get(['source', 'capture_method', 'meta'])
            ->countBy(fn ($l) => $this->attribution->sliceFor($l->source, $l->capture_method, $l->meta))
            ->sortDesc();
        $labels = $this->attribution->slices();

        $weekLeads = CrmLead::query()->where('organization_id', $organizationId)
            ->whereIn('capture_method', (array) config('analytics.website_capture_methods'))
            ->whereRaw('COALESCE(acquired_at, created_at) >= ? AND COALESCE(acquired_at, created_at) < ?', [$start, $end])
            ->get(['id', 'meta'])
            ->map(fn ($l) => (array) ($l->meta['web_visit'] ?? []));

        $hot = CrmLead::query()->where('organization_id', $organizationId)->where('is_hot', true)
            ->where(fn ($q) => $q->where(fn ($w) => $w->where('hot_triggered_at', '>=', $start)->where('hot_triggered_at', '<', $end))
                ->orWhere(fn ($w) => $w->whereNull('hot_triggered_at')
                    ->whereRaw('COALESCE(acquired_at, created_at) >= ? AND COALESCE(acquired_at, created_at) < ?', [$start, $end])))
            ->with('assignee:id,name')
            ->orderByDesc('score')->get(['id', 'name', 'company_name', 'assigned_to_user_id', 'score']);

        $overdue = $this->speed->overdue($organizationId, $now);
        $stalledDays = max(1, (int) config('insights.velocity.stalled_days'));

        return [
            'period' => $start->format('j M').' – '.$end->subDay()->format('j M Y'),
            'kpis' => array_map(fn ($k) => $k + ['formatted' => $k['label'] === 'Revenue' ? Format::gbp($k['value']) : number_format($k['value'])], $kpis),
            'sources' => $sources->map(fn ($n, $key) => ['label' => $labels[$key]['label'] ?? $key, 'leads' => $n])->values()->all(),
            'hotCount' => $hot->count(),
            'hot' => $hot->take(3)->map(fn ($l) => $l->name.($l->company_name ? " ({$l->company_name})" : '').' · '.($l->assignee?->name ?? 'not assigned'))->values()->all(),
            'campaigns' => $this->topCampaigns($organizationId, $weekLeads, $start, $end),
            'content' => $this->topContent($weekLeads, $start, $end),
            'anomalies' => InsightAnomaly::query()->where('organization_id', $organizationId)
                ->where('day', '>=', $start->toDateString())->where('day', '<', $end->toDateString())
                ->get()->sortByDesc(fn ($a) => abs($a->score))->take(5)->map->summary()->values()->all(),
            'overdueCount' => $overdue->count(),
            'overdue' => $overdue->take(3)->map(fn ($r) => $r['lead']->name.($r['lead']->company_name ? " ({$r['lead']->company_name})" : '').' · waiting '.(int) floor($r['waitingHours']).'h')->values()->all(),
            'stalledCount' => CrmLead::query()->where('organization_id', $organizationId)->whereNull('converted_at')->whereNull('lost_at')
                ->whereRaw('COALESCE(stage_entered_at, created_at) <= ?', [$now->subDays($stalledDays)])->count(),
            'stalledDays' => $stalledDays,
        ];
    }

    /**
     * The three campaigns that brought the most website leads this week (by the
     * campaign tag on the visit that brought them), then visits.
     *
     * @param  Collection<int, array<string, mixed>>  $visits
     * @return list<string>
     */
    private function topCampaigns(int $organizationId, Collection $visits, CarbonImmutable $start, CarbonImmutable $end): array
    {
        $leads = $visits->map(fn ($v) => Campaign::normalizeUtm((string) ($v['utm_campaign'] ?? '')))->filter()->countBy();
        $sessions = DB::table('web_sessions')->where('started_at', '>=', $start)->where('started_at', '<', $end)
            ->whereNotNull('utm_campaign')->where('utm_campaign', '!=', '')
            ->selectRaw('LOWER(TRIM(utm_campaign)) AS tag, COUNT(*) AS n')->groupByRaw('LOWER(TRIM(utm_campaign))')
            ->pluck('n', 'tag');
        $names = Campaign::query()->where('organization_id', $organizationId)->pluck('name', 'utm_campaign');

        return $leads->keys()->merge($sessions->keys())->unique()
            ->map(fn ($tag) => ['tag' => $tag, 'leads' => (int) ($leads[$tag] ?? 0), 'visits' => (int) ($sessions[$tag] ?? 0)])
            ->sortByDesc(fn ($r) => [$r['leads'], $r['visits']])->take(3)
            ->map(fn ($r) => ($names[$r['tag']] ?? $r['tag']).': '.number_format($r['leads']).' '.($r['leads'] === 1 ? 'lead' : 'leads')
                .' from '.number_format($r['visits']).' '.($r['visits'] === 1 ? 'visit' : 'visits'))
            ->values()->all();
    }

    /**
     * The pages that brought the most website leads this week, and the ebook downloads.
     *
     * @param  Collection<int, array<string, mixed>>  $visits
     * @return list<string>
     */
    private function topContent(Collection $visits, CarbonImmutable $start, CarbonImmutable $end): array
    {
        $pages = $visits->map(fn ($v) => (string) ($v['landing_route'] ?? ''))->filter()->countBy()->sortDesc()->take(3)
            ->map(fn ($n, $route) => $this->data->pageTitle($route).': '.$n.' '.($n === 1 ? 'lead' : 'leads'))->values();
        $guides = collect(EbookController::TYPES)
            ->map(fn ($t) => [$t[2], DB::table('legacy_'.$t[1])->where('legacy_created_at', '>=', $start)->where('legacy_created_at', '<', $end)->count()])
            ->filter(fn ($g) => $g[1] > 0)->sortByDesc(fn ($g) => $g[1])
            ->map(fn ($g) => $g[0].': '.$g[1].' '.($g[1] === 1 ? 'download' : 'downloads'))->values();

        return $pages->merge($guides)->all();
    }
}
