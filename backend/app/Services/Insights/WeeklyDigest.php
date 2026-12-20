<?php

namespace App\Services\Insights;

use App\Models\Crm\CrmLead;
use App\Models\Customers\CustomerEngagement;
use App\Models\Insights\InsightAnomaly;
use App\Services\Reporting\LeadAttribution;
use App\Support\Reporting\Format;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * The Monday email to admins and supervisors: the last seven full days
 * against the seven before (UTC days, the whole workspace), what changed,
 * leads waiting for a first response, and stalled deals.
 */
class WeeklyDigest
{
    public function __construct(
        private readonly LeadAttribution $attribution,
        private readonly SpeedToLead $speed,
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

        $overdue = $this->speed->overdue($organizationId, $now);
        $stalledDays = max(1, (int) config('insights.velocity.stalled_days'));

        return [
            'period' => $start->format('j M').' – '.$end->subDay()->format('j M Y'),
            'kpis' => array_map(fn ($k) => $k + ['formatted' => $k['label'] === 'Revenue' ? Format::gbp($k['value']) : number_format($k['value'])], $kpis),
            'sources' => $sources->map(fn ($n, $key) => ['label' => $labels[$key]['label'] ?? $key, 'leads' => $n])->values()->all(),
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
}
