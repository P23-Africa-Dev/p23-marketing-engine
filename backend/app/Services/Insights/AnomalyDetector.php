<?php

namespace App\Services\Insights;

use App\Models\Crm\CrmLead;
use App\Models\Insights\InsightAnomaly;
use App\Services\Reporting\LeadAttribution;
use App\Support\Reporting\RegionResolver;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Finds the daily metrics that moved well outside their normal range
 * (Settings → Insights → Anomaly alerts):
 *
 * - The day is compared with the same metric on each of the previous
 *   `baseline_days` days (UTC days, as every report counts them).
 * - Normal = the median of those days; spread = 1.4826 × the median absolute
 *   deviation, never less than √median (counts vary that much by chance).
 * - The day is flagged when it sits `threshold` spreads or more away from
 *   normal, and either the day or normal reaches `min_count` (so 1 → 3
 *   leads is not an alert).
 * - A metric needs half its baseline days to have data before it is judged.
 *
 * Metrics: website visits (total, by traffic source, by country, high
 * intent) and new leads (total, by Lead Source Split slice).
 */
class AnomalyDetector
{
    public function __construct(private readonly LeadAttribution $attribution) {}

    /**
     * Detect and store the anomalies of one day; returns the new ones.
     *
     * @return Collection<int, InsightAnomaly>
     */
    public function detect(int $organizationId, CarbonImmutable $day): Collection
    {
        $cfg = (array) config('insights.anomaly');
        $baselineDays = max(7, (int) $cfg['baseline_days']);
        $day = $day->utc()->startOfDay();
        $from = $day->subDays($baselineDays);
        $dates = collect(range($baselineDays, 1))->map(fn ($n) => $day->subDays($n)->toDateString())->all();

        $found = collect();
        foreach ($this->series($organizationId, $from, $day->addDay()) as $metric => [$label, $daily]) {
            $history = array_map(fn ($d) => (float) ($daily[$d] ?? 0), $dates);
            if (count(array_filter($daily, fn ($v, $d) => $d < $day->toDateString(), ARRAY_FILTER_USE_BOTH)) < $baselineDays / 2) {
                continue;
            }
            $result = self::judge((float) ($daily[$day->toDateString()] ?? 0), $history, (float) $cfg['threshold'], (int) $cfg['min_count']);
            if ($result === null) {
                continue;
            }
            $anomaly = InsightAnomaly::query()->firstOrNew(['organization_id' => $organizationId, 'metric' => $metric, 'day' => $day->toDateString()]);
            $isNew = ! $anomaly->exists;
            $anomaly->fill(['label' => $label] + $result)->save();
            if ($isNew) {
                $found->push($anomaly);
            }
        }

        return $found;
    }

    /**
     * The verdict for one value against its history, or null when it is normal.
     *
     * @param  list<float>  $history
     * @return array{value: float, baseline: float, expected_low: float, expected_high: float, score: float, direction: string}|null
     */
    public static function judge(float $value, array $history, float $threshold, int $minCount): ?array
    {
        if ($history === []) {
            return null;
        }
        $median = self::median($history);
        $mad = self::median(array_map(fn ($x) => abs($x - $median), $history));
        $spread = max(1.4826 * $mad, sqrt(max($median, 1.0)));
        $score = ($value - $median) / $spread;

        if (abs($score) < $threshold || max($value, $median) < $minCount) {
            return null;
        }

        return [
            'value' => $value,
            'baseline' => $median,
            'expected_low' => max(0.0, $median - $threshold * $spread),
            'expected_high' => $median + $threshold * $spread,
            'score' => round($score, 2),
            'direction' => $score > 0 ? 'up' : 'down',
        ];
    }

    /**
     * @param  list<float>  $values
     */
    private static function median(array $values): float
    {
        sort($values);
        $n = count($values);
        $mid = intdiv($n, 2);

        return $n % 2 ? $values[$mid] : ($values[$mid - 1] + $values[$mid]) / 2;
    }

    /**
     * Daily counts per metric: metric key => [label, [Y-m-d => count]].
     *
     * @return array<string, array{0: string, 1: array<string, int>}>
     */
    private function series(int $organizationId, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $out = [];
        $sessions = DB::table('web_sessions')
            ->where('started_at', '>=', $from->format('Y-m-d H:i:s'))
            ->where('started_at', '<', $to->format('Y-m-d H:i:s'))
            ->get(['started_at', 'source', 'country', 'high_intent']);

        $byDay = fn (Collection $rows, string $col) => $rows->groupBy(fn ($r) => substr((string) $r->{$col}, 0, 10))->map->count()->all();

        $out['sessions'] = ['Website visits', $byDay($sessions, 'started_at')];
        $out['sessions.high_intent'] = ['High-intent visits', $byDay($sessions->filter(fn ($s) => (bool) $s->high_intent), 'started_at')];

        $sources = (array) config('analytics.sources');
        foreach ($sessions->groupBy('source') as $source => $rows) {
            $out['sessions.source.'.$source] = ['Visits from '.($sources[$source]['label'] ?? ucfirst((string) $source)), $byDay($rows, 'started_at')];
        }

        $countries = $sessions->filter(fn ($s) => filled($s->country) && ! in_array(strtolower((string) $s->country), ['local', 'localhost', 'unknown', 'n/a', '-'], true))
            ->groupBy(fn ($s) => RegionResolver::resolve($s->country)[1] ?? (string) $s->country)
            ->sortByDesc(fn ($rows) => $rows->count())
            ->take((int) config('insights.anomaly.country_limit', 8));
        foreach ($countries as $country => $rows) {
            $out['sessions.country.'.$country] = ["Visits from {$country}", $byDay($rows, 'started_at')];
        }

        $leads = CrmLead::query()->where('organization_id', $organizationId)
            ->whereRaw('COALESCE(acquired_at, created_at) >= ? AND COALESCE(acquired_at, created_at) < ?', [$from->format('Y-m-d H:i:s'), $to->format('Y-m-d H:i:s')])
            ->get(['id', 'source', 'capture_method', 'meta', 'acquired_at', 'created_at'])
            ->map(fn (CrmLead $l) => (object) [
                'day' => ($l->acquired_at ?? $l->created_at)->utc()->toDateString(),
                'slice' => $this->attribution->sliceFor($l->source, $l->capture_method, $l->meta),
            ]);

        $out['leads'] = ['New leads', $byDay($leads, 'day')];
        foreach ($this->attribution->slices() as $slice => $s) {
            $out['leads.source.'.$slice] = ['Leads from '.($slice === 'others' ? 'other sources' : strtolower($s['label'])), $byDay($leads->where('slice', $slice), 'day')];
        }

        return $out;
    }
}
