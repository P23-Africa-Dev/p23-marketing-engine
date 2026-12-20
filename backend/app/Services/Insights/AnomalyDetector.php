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
 * intent), new leads (total, by Lead Source Split slice), the share of
 * website forms left unfinished, engagement on each tracked social account,
 * and leads answered after the response-time target.
 *
 * Some metrics can only be judged later, so they are judged for an earlier
 * day than the one checked and their anomaly is stored on that day:
 * - forms: a form counts as unfinished once the abandon delay has passed, so
 *   forms are judged by the day they were started (1 day back per 24 hours
 *   of delay);
 * - late answers: a lead is only late once the target has passed, so leads
 *   are judged by the day they arrived (1 day back per 24 hours of target). A share is judged only on
 * days with at least `min_count` forms, and a social account only on days
 * its figures were synced (a missing day is not a zero).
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

        $found = collect();
        $minCount = (int) $cfg['min_count'];
        $maxLag = max(self::formLagDays(), self::lateLagDays());
        foreach ($this->series($organizationId, $from->subDays($maxLag), $day->addDay()) as $metric => [$label, $daily, $opts]) {
            $lag = (int) ($opts['lag'] ?? 0);
            $judged = $day->subDays($lag);
            $judgedDate = $judged->toDateString();
            $volume = $opts['volume'] ?? null;
            $usable = function (string $d) use ($daily, $volume, $opts, $minCount) {
                if ($volume !== null) {
                    return ($volume[$d] ?? 0) >= $minCount;
                }

                return empty($opts['skip_missing']) || array_key_exists($d, $daily);
            };
            $historyDates = array_values(array_filter(
                array_map(fn ($n) => $judged->subDays($n)->toDateString(), range($baselineDays, 1)),
                $usable,
            ));
            $history = array_map(fn ($d) => (float) ($daily[$d] ?? 0), $historyDates);
            $withData = $volume !== null || ! empty($opts['skip_missing'])
                ? count($historyDates)
                : count(array_filter($daily, fn ($v, $d) => $d < $judgedDate && $d >= $judged->subDays($baselineDays)->toDateString(), ARRAY_FILTER_USE_BOTH));
            if ($withData < $baselineDays / 2 || ! $usable($judgedDate)) {
                continue;
            }
            $result = self::judge((float) ($daily[$judgedDate] ?? 0), $history, (float) $cfg['threshold'], $volume !== null ? 0 : $minCount);
            if ($result === null) {
                continue;
            }
            $anomaly = InsightAnomaly::query()->firstOrNew(['organization_id' => $organizationId, 'metric' => $metric, 'day' => $judgedDate]);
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
     * Days before the checked day that forms are judged: every form started
     * then has passed the abandon delay (24 hours → the day before).
     */
    public static function formLagDays(): int
    {
        return (int) ceil(max(1, (int) config('customers.intake.draft_abandon_hours', 24)) / 24);
    }

    /**
     * Days before the checked day that leads are judged for a late answer:
     * every lead that arrived then is past the target (4 hours → the day before).
     */
    public static function lateLagDays(): int
    {
        return (int) ceil(max(1, (int) config('insights.speed_to_lead.sla_hours', 4)) / 24);
    }

    /**
     * Daily values per metric: metric key => [label, [Y-m-d => value], options].
     * Options: lag (days back the metric is judged), volume (per-day sample
     * size for a share), skip_missing (a day with no value is not a zero).
     *
     * @return array<string, array{0: string, 1: array<string, float|int>, 2: array<string, mixed>}>
     */
    private function series(int $organizationId, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $out = [];
        $sessions = DB::table('web_sessions')
            ->where('started_at', '>=', $from->format('Y-m-d H:i:s'))
            ->where('started_at', '<', $to->format('Y-m-d H:i:s'))
            ->get(['started_at', 'source', 'country', 'high_intent']);

        $byDay = fn (Collection $rows, string $col) => $rows->groupBy(fn ($r) => substr((string) $r->{$col}, 0, 10))->map->count()->all();

        $out['sessions'] = ['Website visits', $byDay($sessions, 'started_at'), []];
        $out['sessions.high_intent'] = ['High-intent visits', $byDay($sessions->filter(fn ($s) => (bool) $s->high_intent), 'started_at'), []];

        $sources = (array) config('analytics.sources');
        foreach ($sessions->groupBy('source') as $source => $rows) {
            $out['sessions.source.'.$source] = ['Visits from '.($sources[$source]['label'] ?? ucfirst((string) $source)), $byDay($rows, 'started_at'), []];
        }

        $countries = $sessions->filter(fn ($s) => filled($s->country) && ! in_array(strtolower((string) $s->country), ['local', 'localhost', 'unknown', 'n/a', '-'], true))
            ->groupBy(fn ($s) => RegionResolver::resolve($s->country)[1] ?? (string) $s->country)
            ->sortByDesc(fn ($rows) => $rows->count())
            ->take((int) config('insights.anomaly.country_limit', 8));
        foreach ($countries as $country => $rows) {
            $out['sessions.country.'.$country] = ["Visits from {$country}", $byDay($rows, 'started_at'), []];
        }

        $leadRows = CrmLead::query()->where('organization_id', $organizationId)
            ->whereRaw('COALESCE(acquired_at, created_at) >= ? AND COALESCE(acquired_at, created_at) < ?', [$from->format('Y-m-d H:i:s'), $to->format('Y-m-d H:i:s')])
            ->get(['id', 'source', 'capture_method', 'meta', 'acquired_at', 'created_at']);
        $leads = $leadRows->map(fn (CrmLead $l) => (object) [
            'day' => ($l->acquired_at ?? $l->created_at)->utc()->toDateString(),
            'slice' => $this->attribution->sliceFor($l->source, $l->capture_method, $l->meta),
        ]);

        $out['leads'] = ['New leads', $byDay($leads, 'day'), []];
        foreach ($this->attribution->slices() as $slice => $s) {
            $out['leads.source.'.$slice] = ['Leads from '.($slice === 'others' ? 'other sources' : strtolower($s['label'])), $byDay($leads->where('slice', $slice), 'day'), []];
        }

        $out += $this->lateAnswers($leadRows);
        $out += $this->unfinishedForms($from, $to);
        $out += $this->socialEngagement($from, $to);

        return $out;
    }

    /**
     * Leads not answered within the response-time target, by the day they arrived.
     *
     * @param  Collection<int, CrmLead>  $leads
     * @return array<string, array{0: string, 1: array<string, int>, 2: array<string, mixed>}>
     */
    private function lateAnswers(Collection $leads): array
    {
        if ($leads->isEmpty()) {
            return [];
        }
        $slaSeconds = max(1, (int) config('insights.speed_to_lead.sla_hours', 4)) * 3600;
        $first = app(SpeedToLead::class)->firstResponses($leads->pluck('id')->all());
        $late = [];
        $now = CarbonImmutable::now();
        foreach ($leads as $lead) {
            $start = SpeedToLead::clockStart($lead);
            $answered = $first[$lead->id] ?? null;
            $due = $start->addSeconds($slaSeconds);
            $isLate = $answered !== null ? CarbonImmutable::parse($answered)->gt($due) : $due->lt($now);
            if ($isLate) {
                $day = ($lead->acquired_at ?? $lead->created_at)->utc()->toDateString();
                $late[$day] = ($late[$day] ?? 0) + 1;
            }
        }

        return ['leads.answered_late' => ['Leads answered after the response-time target', $late, ['lag' => self::lateLagDays()]]];
    }

    /**
     * The share of website forms (readiness assessment, contact) started each
     * day and never finished, in percent.
     *
     * @return array<string, array{0: string, 1: array<string, float>, 2: array<string, mixed>}>
     */
    private function unfinishedForms(CarbonImmutable $from, CarbonImmutable $to): array
    {
        $started = [];
        $unfinished = [];
        foreach (['legacy_quiz_drafts', 'legacy_contact_drafts'] as $table) {
            $rows = DB::table($table)
                ->where('legacy_created_at', '>=', $from->format('Y-m-d H:i:s'))
                ->where('legacy_created_at', '<', $to->format('Y-m-d H:i:s'))
                ->get(['legacy_created_at', 'status']);
            foreach ($rows as $row) {
                $day = substr((string) $row->legacy_created_at, 0, 10);
                $started[$day] = ($started[$day] ?? 0) + 1;
                if ($row->status === 'in_progress') {
                    $unfinished[$day] = ($unfinished[$day] ?? 0) + 1;
                }
            }
        }
        if ($started === []) {
            return [];
        }
        $share = [];
        foreach ($started as $day => $n) {
            $share[$day] = round(($unfinished[$day] ?? 0) / $n * 100, 1);
        }

        return ['forms.unfinished_share' => ['Unfinished website forms', $share, ['lag' => self::formLagDays(), 'volume' => $started]]];
    }

    /**
     * Engagements per tracked social account per day, as synced.
     *
     * @return array<string, array{0: string, 1: array<string, float>, 2: array<string, mixed>}>
     */
    private function socialEngagement(CarbonImmutable $from, CarbonImmutable $to): array
    {
        $accounts = DB::table('social_accounts')->where('tracked', true)->get(['id', 'platform', 'name', 'handle']);
        if ($accounts->isEmpty()) {
            return [];
        }
        $rows = DB::table('social_account_metrics')->whereIn('social_account_id', $accounts->pluck('id'))
            ->where('metric', 'engagements')
            ->where('date', '>=', $from->toDateString())->where('date', '<', $to->toDateString())
            ->get(['social_account_id', 'date', 'value'])->groupBy('social_account_id');

        $out = [];
        foreach ($accounts as $account) {
            $daily = [];
            foreach ($rows->get($account->id, collect()) as $row) {
                $daily[substr((string) $row->date, 0, 10)] = (float) $row->value;
            }
            if ($daily === []) {
                continue;
            }
            $name = $account->name ?: ($account->handle ?: 'account '.$account->id);
            $out['social.engagements.'.$account->id] = ['Engagements on '.ucfirst((string) $account->platform).' ('.$name.')', $daily, ['skip_missing' => true]];
        }

        return $out;
    }
}
