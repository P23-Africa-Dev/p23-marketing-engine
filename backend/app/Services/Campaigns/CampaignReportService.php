<?php

namespace App\Services\Campaigns;

use App\Models\Customers\CustomerEngagement;
use App\Models\Marketing\Campaign;
use App\Models\User;
use App\Services\Analytics\AnalyticsData;
use App\Services\Crm\CrmLeadService;
use App\Support\CustomerEngines;
use App\Support\Reporting\CampaignMetricDefinitions;
use App\Support\Reporting\Format;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/**
 * The Campaigns page: for each campaign, the sessions its tracked links
 * brought, the website leads credited to it (by first or last touch), how
 * many qualified and were won, the revenue those customers produced, and
 * cost per lead and return on spend. Definitions: CampaignMetricDefinitions.
 */
class CampaignReportService
{
    public const ATTRIBUTIONS = ['last', 'first'];

    public function __construct(
        private readonly AnalyticsData $data,
        private readonly CrmLeadService $crm,
    ) {}

    /** @return array<string, mixed> */
    public function build(User $user, string $range, string $attribution = 'last'): array
    {
        $period = $this->data->period($range);
        $campaigns = Campaign::query()->where('organization_id', $this->crm->org()->id)
            ->with('owner:id,name')->orderByDesc('starts_on')->orderBy('name')->get();

        $sessions = $this->sessionsByCampaign($period->start, $period->end);
        $leads = $this->creditedLeads($user, $period->start, $period->end, $attribution);
        $revenue = $this->revenueByLead($leads->pluck('id')->all());
        $byTag = $leads->groupBy('utm');

        $rows = $campaigns->map(function (Campaign $c) use ($sessions, $byTag, $revenue) {
            $own = $byTag->get($c->utm_campaign, collect());

            return $this->row($c, (int) ($sessions[$c->utm_campaign] ?? 0), $own, $revenue);
        })->values();

        $known = $campaigns->pluck('utm_campaign')->all();
        $untracked = collect(array_keys($sessions))->merge($byTag->keys())->unique()
            ->reject(fn ($tag) => $tag === '' || in_array($tag, $known, true))
            ->map(fn ($tag) => [
                'utmCampaign' => $tag,
                'sessions' => (int) ($sessions[$tag] ?? 0),
                'leads' => $byTag->get($tag, collect())->count(),
            ])
            ->sortByDesc(fn ($r) => [$r['leads'], $r['sessions']])->take(10)->values()->all();

        $spend = (float) $rows->sum('spendGbp');
        $rev = (float) $rows->sum('revenueGbp');
        $creditedLeads = (int) $rows->sum('leads');

        return [
            'meta' => [
                'range' => $period->key,
                'period' => ['start' => $period->start->toIso8601String(), 'end' => $period->end->toIso8601String(), 'label' => $period->description()],
                'attribution' => $attribution,
                'generatedAt' => CarbonImmutable::now('UTC')->toIso8601String(),
            ],
            'totals' => [
                'campaigns' => $rows->count(),
                'live' => $rows->where('status', 'live')->count(),
                'upcoming' => $rows->where('status', 'upcoming')->count(),
                'sessions' => (int) $rows->sum('sessions'),
                'leads' => $creditedLeads,
                'qualified' => (int) $rows->sum('qualified'),
                'won' => (int) $rows->sum('won'),
                'revenueGbp' => round($rev, 2),
                'spendGbp' => round($spend, 2),
                'budgetGbp' => round((float) $rows->sum('budgetGbp'), 2),
                'costPerLeadGbp' => $creditedLeads > 0 && $spend > 0 ? round($spend / $creditedLeads, 2) : null,
                'roas' => $spend > 0 ? round($rev / $spend, 2) : null,
                'websiteLeads' => $leads->count(),
                'websiteLeadsWithCampaign' => $leads->where('utm', '!=', '')->count(),
                'labels' => ['revenue' => Format::gbp($rev), 'spend' => Format::gbp($spend)],
            ],
            'campaigns' => $rows->all(),
            'untracked' => $untracked,
            'definitions' => CampaignMetricDefinitions::all(),
        ];
    }

    /** @return array<string, mixed> */
    private function row(Campaign $c, int $sessions, Collection $leads, array $revenue): array
    {
        $count = $leads->count();
        $won = $leads->where('won', true)->count();
        $rev = (float) $leads->sum(fn ($l) => $revenue[$l->id] ?? 0.0);
        $spend = (float) $c->spend_gbp;

        return [
            'id' => $c->id,
            'name' => $c->name,
            'utmCampaign' => $c->utm_campaign,
            'engine' => $c->engine,
            'engineLabel' => $c->engine ? CustomerEngines::label($c->engine) : null,
            'channel' => $c->channel,
            'status' => $c->status(),
            'paused' => (bool) $c->paused,
            'startsOn' => $c->starts_on?->toDateString(),
            'endsOn' => $c->ends_on?->toDateString(),
            'owner' => $c->owner ? ['id' => $c->owner->id, 'name' => $c->owner->name] : null,
            'notes' => $c->notes,
            'budgetGbp' => (float) $c->budget_gbp,
            'spendGbp' => $spend,
            'sessions' => $sessions,
            'leads' => $count,
            'qualified' => $leads->where('qualified', true)->count(),
            'won' => $won,
            'revenueGbp' => round($rev, 2),
            'leadRate' => $sessions > 0 ? round(100 * $count / $sessions, 2) : null,
            'conversionRate' => $count > 0 ? round(100 * $won / $count, 2) : null,
            'costPerLeadGbp' => $count > 0 && $spend > 0 ? round($spend / $count, 2) : null,
            'roas' => $spend > 0 ? round($rev / $spend, 2) : null,
            'leadIds' => $leads->pluck('id')->values()->all(),
        ];
    }

    /** @return array<string, int> sessions in [start, end) by lower-case utm_campaign */
    private function sessionsByCampaign(CarbonImmutable $start, CarbonImmutable $end): array
    {
        return $this->data->sessions($start, $end)
            ->whereNotNull('utm_campaign')->where('utm_campaign', '!=', '')
            ->selectRaw('LOWER(TRIM(utm_campaign)) AS tag, COUNT(*) AS n')->groupByRaw('LOWER(TRIM(utm_campaign))')
            ->pluck('n', 'tag')->map(fn ($n) => (int) $n)->all();
    }

    /**
     * Website leads that arrived in [start, end), each with the campaign tag of
     * its credited visit ('' when none), and whether it qualified or was won.
     *
     * @return Collection<int, object>
     */
    private function creditedLeads(User $user, CarbonImmutable $start, CarbonImmutable $end, string $attribution): Collection
    {
        return $this->crm->visibleLeads($user)->toBase()
            ->whereIn('capture_method', (array) config('analytics.website_capture_methods'))
            ->whereRaw('COALESCE(acquired_at, crm_leads.created_at) >= ? AND COALESCE(acquired_at, crm_leads.created_at) < ?', [
                $start->format('Y-m-d H:i:s'), $end->format('Y-m-d H:i:s'),
            ])
            ->get(['crm_leads.id', 'meta', 'qualified_at', 'converted_at'])
            ->map(function ($l) use ($attribution) {
                $meta = is_array($l->meta) ? $l->meta : (json_decode((string) $l->meta, true) ?: []);
                $visit = (array) ($meta['web_visit'] ?? []);
                $touch = $attribution === 'first' ? (array) ($visit['first_touch'] ?? $visit) : $visit;

                return (object) [
                    'id' => (int) $l->id,
                    'utm' => Campaign::normalizeUtm((string) ($touch['utm_campaign'] ?? '')),
                    'qualified' => $l->qualified_at !== null || $l->converted_at !== null,
                    'won' => $l->converted_at !== null,
                ];
            });
    }

    /**
     * @param  list<int>  $leadIds
     * @return array<int, float> revenue in GBP by lead id
     */
    private function revenueByLead(array $leadIds): array
    {
        $out = [];
        foreach (array_chunk($leadIds, 500) as $chunk) {
            CustomerEngagement::query()->notCancelled()->whereIn('crm_lead_id', $chunk)
                ->get(['id', 'crm_lead_id', 'value', 'currency', 'value_usd'])
                ->each(function (CustomerEngagement $e) use (&$out) {
                    $out[$e->crm_lead_id] = ($out[$e->crm_lead_id] ?? 0.0) + $e->gbp();
                });
        }

        return $out;
    }
}
