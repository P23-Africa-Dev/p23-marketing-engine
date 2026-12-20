<?php

namespace App\Services\Dashboard;

use App\Models\Crm\CrmLeadActivity;
use App\Models\Customers\CustomerEngagement;
use App\Models\User;
use App\Services\Crm\CrmLeadService;
use App\Services\Reporting\LeadAttribution;
use App\Services\Reporting\LeadMilestones;
use App\Support\CustomerEngines;
use App\Support\Reporting\RegionResolver;
use App\Support\Reporting\ReportingPeriod;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

/**
 * Builds the Executive dashboard (lib/api/contracts/executive-dashboard.ts)
 * from facts in this system. Rules: docs/dashboard.md "Computation rules";
 * the plain-English versions shown in the info hints live in the frontend's
 * lib/dashboard/metric-definitions.ts.
 *
 * - Revenue: customer engagements (paid consultations, Funding Directory
 *   purchases, won deals) in GBP, dated by their start, cancelled ones left out.
 * - Leads: CRM leads the user may see, dated by when they first contacted P23
 *   (acquired_at), with the funnel milestones from LeadMilestones.
 */
class ExecutiveDashboardService
{
    private const ENGINE_CARDS = [
        'b2b_market_entry' => ['id' => 'engine-b2b', 'iconType' => 'b2b', 'description' => 'Grow enterprise pipeline across Africa', 'iconBg' => 'linear-gradient(135deg, #6366f1 0%, #818cf8 100%)'],
        'membership' => ['id' => 'engine-membership', 'iconType' => 'membership', 'description' => 'Expand our community footprint', 'iconBg' => 'linear-gradient(135deg, #a855f7 0%, #e879f9 100%)'],
        'paid_programmes' => ['id' => 'engine-programmes', 'iconType' => 'programmes', 'description' => 'Revenue through structured programmes', 'iconBg' => 'linear-gradient(135deg, #10b981 0%, #4ade80 100%)'],
    ];

    private const FUNNEL_COLORS = ['Leads' => '#a78bfa', 'Engaged' => '#8b5cf6', 'Qualified' => '#2dd4bf', 'Converted' => '#bef264'];

    private const AVATARS = [
        ['#818cf8', '#0f0d1d'], ['#2dd4bf', '#042f2e'], ['#e879f9', '#2e1065'],
        ['#a3e635', '#1a2e05'], ['#38bdf8', '#082f49'], ['#fbbf24', '#451a03'],
    ];

    private CarbonImmutable $cutoff;

    /** @var Collection<int, object> */
    private Collection $leads;

    /** @var Collection<int, CustomerEngagement> */
    private Collection $engagements;

    public function __construct(
        private readonly CrmLeadService $crm,
        private readonly LeadAttribution $attribution,
        private readonly LeadMilestones $milestones,
        private readonly DashboardActivityFeed $feed,
        private readonly ExecutiveSocialCard $socialCard,
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function build(User $user, string $range, string $revPeriod, ?CarbonImmutable $cutoff = null): array
    {
        $this->cutoff = ($cutoff ?? CarbonImmutable::now('UTC'))->setTimezone('UTC');
        $period = ReportingPeriod::fromKey($range, $this->cutoff);
        $this->load($user);

        $revenue = $this->revenueBetween($period->start, $period->end);
        $prevRevenue = $this->revenueBetween(...$period->previous());
        $revenueChange = $revenue - $prevRevenue;

        $flows = [];
        foreach (['7D', '30D', '90D', '1Y'] as $key) {
            $flows[$key] = $this->revenueBars(ReportingPeriod::fromKey($key, $this->cutoff), $key);
        }
        $flowPeriod = ReportingPeriod::fromKey($revPeriod, $this->cutoff);
        $flowTotal = $this->revenueBetween($flowPeriod->start, $flowPeriod->end);
        $flowPrev = $this->revenueBetween(...$flowPeriod->previous());

        $funnel = $this->funnel($period->start, $period->end);
        $prevFunnel = $this->funnel(...$period->previous());
        $buckets = $period->buckets();

        $qualifiedSpark = array_map(fn ($b) => $this->funnel($b['start'], $b['end'])['Qualified'], $buckets);
        $rateSpark = array_map(fn ($b) => $this->rate($this->funnel($b['start'], $b['end'])), $buckets);
        $openSpark = array_map(fn ($b) => $this->openOpportunitiesAt($b['end']), $buckets);
        $programmeSpark = array_map(fn ($b) => $this->programmesBetween($b['start'], $b['end']), $buckets);

        $rate = $this->rate($funnel);
        $open = $this->openOpportunitiesAt($period->end);
        $programmes = $this->programmesBetween($period->start, $period->end);

        return [
            'range' => $period->key,
            'revPeriod' => strtoupper($flowPeriod->key),
            'generatedAt' => $this->cutoff->toIso8601String(),
            'period' => ['start' => $period->start->toIso8601String(), 'end' => $period->end->toIso8601String(), 'label' => $period->description()],
            'kpis' => [
                'totalRevenue' => [
                    'valueGbp' => round($revenue, 2),
                    'formatted' => self::gbp($revenue),
                    'currency' => 'GBP',
                    'deltaPercent' => self::delta($revenue, $prevRevenue),
                    'deltaAmountFormatted' => self::signedGbp($revenueChange),
                    'subtext' => 'vs. previous period',
                ],
                'qualifiedLeads' => [
                    'value' => $funnel['Qualified'],
                    'formatted' => number_format($funnel['Qualified']),
                    'deltaPercent' => self::delta($funnel['Qualified'], $prevFunnel['Qualified']),
                    'subtext' => 'vs. previous period',
                    'sparkline' => $qualifiedSpark,
                ],
                'conversionRate' => [
                    'valuePercent' => $rate,
                    'formatted' => self::percent($rate),
                    'deltaPercent' => self::delta($rate, $this->rate($prevFunnel)),
                    'subtext' => 'vs. previous period',
                    'sparkline' => $rateSpark,
                ],
                'activeOpps' => [
                    'value' => $open,
                    'formatted' => number_format($open),
                    'deltaPercent' => self::delta($open, $this->openOpportunitiesAt($period->previousEnd)),
                    'subtext' => 'vs. previous period',
                    'sparkline' => $openSpark,
                ],
                'programmes' => [
                    'value' => $programmes,
                    'formatted' => number_format($programmes),
                    'deltaPercent' => self::delta($programmes, $this->programmesBetween(...$period->previous())),
                    'subtext' => 'purchased · vs. previous',
                    'sparkline' => $programmeSpark,
                ],
            ],
            'revenuePerformance' => [
                'headlineValue' => self::gbp($flowTotal),
                'deltaPercent' => self::delta($flowTotal, $flowPrev),
                'subtext' => 'vs. previous period',
                'barsByPeriod' => $flows,
            ],
            'businessEngines' => $this->engines($period),
            'hotLeads' => $this->hotLeads(),
            'leadSources' => $this->sources($period),
            'conversionFunnel' => ['stages' => $this->funnelStages($funnel)],
            'realtimeActivity' => [
                'isLive' => false,
                'items' => $this->feed->events($user, $period->start, $period->end, null, (int) config('reporting.activity_limit', 10))
                    ->map(fn ($e) => $this->activityItem($e))->values()->all(),
            ],
            'breakdownModal' => ['regions' => $this->regions($period)],
            'forecastModal' => $this->forecast(),
            'social' => $this->socialCard->build($user, $period),
        ];
    }

    /**
     * @param  array{id: string, title: string, actor: string, category: string, happened_at: CarbonImmutable, href: ?string}  $event
     * @return array<string, mixed>
     */
    public function activityItem(array $event, ?CarbonImmutable $now = null): array
    {
        return [
            'id' => $event['id'],
            'title' => $event['title'],
            'actor' => $event['actor'],
            'relativeTime' => DashboardActivityFeed::relativeTime($event['happened_at'], $now ?? (isset($this->cutoff) ? $this->cutoff : CarbonImmutable::now('UTC'))),
            'category' => $event['category'],
            'happenedAt' => $event['happened_at']->toIso8601String(),
            'href' => $event['href'],
        ];
    }

    // -----------------------------------------------------------------
    // Data
    // -----------------------------------------------------------------

    private function load(User $user): void
    {
        $this->leads = $this->crm->visibleLeads($user)
            ->toBase()
            ->get([
                'id', 'name', 'company_name', 'source', 'capture_method', 'meta', 'status', 'engine', 'priority',
                'is_hot', 'score', 'budget_amount', 'budget_currency', 'hot_trigger_reason', 'hot_triggered_at',
                'last_activity_at', 'last_interaction', 'acquired_at', 'engaged_at', 'qualified_at', 'converted_at', 'lost_at', 'created_at',
            ])
            ->map(function ($l) {
                foreach (['acquired_at', 'engaged_at', 'qualified_at', 'converted_at', 'lost_at', 'created_at', 'hot_triggered_at', 'last_activity_at'] as $f) {
                    $l->{$f} = $l->{$f} ? CarbonImmutable::parse($l->{$f}, 'UTC') : null;
                }
                $l->acquired_at ??= $l->created_at;
                $l->meta = is_array($l->meta) ? $l->meta : (json_decode((string) $l->meta, true) ?: []);

                return $l;
            });

        $this->engagements = CustomerEngagement::query()->notCancelled()
            ->where('organization_id', $this->crm->org()->id)
            ->whereNull('cancelled_at')->whereNotNull('starts_at')
            ->where('starts_at', '>=', $this->cutoff->subYears(2)->subMonths(1))
            ->where('starts_at', '<', $this->cutoff)
            ->with('customer:id,country')
            ->get(['id', 'customer_id', 'engine', 'value', 'currency', 'value_usd', 'starts_at', 'crm_lead_id', 'renewed_from_id']);
    }

    private function revenueBetween(CarbonImmutable $start, CarbonImmutable $end, ?string $engine = null): float
    {
        return round((float) $this->engagementsBetween($start, $end)
            ->when($engine !== null, fn ($c) => $c->where('engine', $engine))
            ->sum(fn ($e) => $e->gbp()), 2);
    }

    /** @return Collection<int, CustomerEngagement> */
    private function engagementsBetween(CarbonImmutable $start, CarbonImmutable $end): Collection
    {
        return $this->engagements->filter(fn ($e) => $e->starts_at->gte($start) && $e->starts_at->lt($end));
    }

    private function programmesBetween(CarbonImmutable $start, CarbonImmutable $end): int
    {
        return $this->engagementsBetween($start, $end)->where('engine', 'paid_programmes')->count();
    }

    /**
     * Leads acquired in the window and how far each got by the cutoff
     * (a later milestone implies the earlier ones).
     *
     * @return array{Leads: int, Engaged: int, Qualified: int, Converted: int}
     */
    private function funnel(CarbonImmutable $start, CarbonImmutable $end): array
    {
        $by = fn (?CarbonImmutable $d) => $d !== null && $d->lte($this->cutoff);
        $leads = $this->leads->filter(fn ($l) => $l->acquired_at->gte($start) && $l->acquired_at->lt($end));
        $converted = $leads->filter(fn ($l) => $by($l->converted_at));
        $qualified = $leads->filter(fn ($l) => $by($l->qualified_at) || $by($l->converted_at));
        $engaged = $leads->filter(fn ($l) => $by($l->engaged_at) || $by($l->qualified_at) || $by($l->converted_at));

        return ['Leads' => $leads->count(), 'Engaged' => $engaged->count(), 'Qualified' => $qualified->count(), 'Converted' => $converted->count()];
    }

    /** @param array{Leads: int, Converted: int} $funnel */
    private function rate(array $funnel): float
    {
        return $funnel['Leads'] > 0 ? round(100 * $funnel['Converted'] / $funnel['Leads'], 2) : 0.0;
    }

    /** Leads that had reached Qualified and were neither won nor lost at that moment. */
    private function openOpportunitiesAt(CarbonImmutable $at): int
    {
        return $this->leads->filter(fn ($l) => $l->qualified_at !== null && $l->qualified_at->lte($at)
            && ($l->converted_at === null || $l->converted_at->gt($at))
            && ($l->lost_at === null || $l->lost_at->gt($at)))->count();
    }

    // -----------------------------------------------------------------
    // Widgets
    // -----------------------------------------------------------------

    /** @return list<array<string, mixed>> */
    private function revenueBars(ReportingPeriod $period, string $key): array
    {
        $bars = [];
        foreach ($period->buckets() as $i => $b) {
            $value = $this->revenueBetween($b['start'], $b['end']);
            $prior = $this->revenueBetween($b['previousStart'], $b['previousEnd']);
            $bars[] = [
                'id' => $key.'-'.$i,
                'label' => $period->bucketLabel($b['start'], $b['lastDay']),
                'axisLabel' => $period->axisLabel($b['start']),
                'value' => $value,
                'formattedValue' => self::gbp($value),
                'deltaLabel' => self::signedPercent(self::delta($value, $prior)),
                'isHighlighted' => $i === ReportingPeriod::BUCKETS - 1,
            ];
        }

        return $bars;
    }

    /** @return array{totalCount: int, items: list<array<string, mixed>>} */
    private function engines(ReportingPeriod $period): array
    {
        $engines = CustomerEngines::all();
        $revenue = [];
        foreach (array_keys(self::ENGINE_CARDS) as $slug) {
            $revenue[$slug] = $this->revenueBetween($period->start, $period->end, $slug);
        }
        $shares = self::shares($revenue);

        $items = [];
        foreach (self::ENGINE_CARDS as $slug => $card) {
            $prior = $this->revenueBetween($period->previousStart, $period->previousEnd, $slug);
            $items[] = [
                'id' => $card['id'],
                'slug' => $slug,
                'name' => (string) ($engines[$slug]['label'] ?? Str::headline($slug)),
                'description' => $card['description'],
                'percentage' => $shares[$slug],
                'trend' => $revenue[$slug] >= $prior ? 'up' : 'down',
                'accentColor' => (string) ($engines[$slug]['color'] ?? '#6366f1'),
                'iconBg' => $card['iconBg'],
                'iconType' => $card['iconType'],
                'revenueContributionGbp' => (int) round($revenue[$slug]),
                'activeDeals' => $this->leads->filter(fn ($l) => $l->engine === $slug && $l->converted_at === null && $l->lost_at === null)->count(),
            ];
        }

        return ['totalCount' => count($items), 'items' => $items];
    }

    /** @return array{totalCount: int, items: list<array<string, mixed>>} */
    private function hotLeads(): array
    {
        $cfg = (array) config('reporting.hot_leads');
        $open = $this->leads->filter(fn ($l) => $l->converted_at === null && $l->lost_at === null);
        $enquiries = CrmLeadActivity::query()->whereIn('crm_lead_id', $open->pluck('id'))->where('type', 'enquiry')
            ->selectRaw('crm_lead_id, COUNT(*) as n')->groupBy('crm_lead_id')->pluck('n', 'crm_lead_id');

        $ranked = $open->map(function ($l) use ($enquiries) {
            $l->match_score = $this->matchScore($l, (int) ($enquiries[$l->id] ?? 0));
            $l->intent_at = $l->hot_triggered_at ?? $l->last_activity_at ?? $l->acquired_at;

            return $l;
        })
            ->filter(fn ($l) => $l->is_hot || $l->match_score >= (int) $cfg['min_score'])
            ->sort(fn ($a, $b) => [$b->match_score, $b->intent_at?->getTimestamp() ?? 0, $b->id] <=> [$a->match_score, $a->intent_at?->getTimestamp() ?? 0, $a->id])
            ->values();

        $items = $ranked->take((int) $cfg['limit'])->map(function ($l) {
            $company = trim((string) ($l->company_name ?: $l->name));
            [$bg, $text] = self::AVATARS[$l->id % count(self::AVATARS)];
            $reason = $l->hot_trigger_reason ?: $l->last_interaction ?: 'Open lead';

            return [
                'id' => 'hot-'.$l->id,
                'leadId' => (string) $l->id,
                'initials' => self::initials($company),
                'company' => $company,
                'intentLabel' => Str::limit($reason, 60).' · '.$l->match_score.' score',
                'matchScore' => $l->match_score,
                'temperature' => self::temperature($l->match_score),
                'avatarBg' => $bg,
                'avatarText' => $text,
            ];
        })->values()->all();

        return ['totalCount' => $ranked->count(), 'items' => $items];
    }

    /**
     * The lead's own score (Smart Leads / Social Listening fit) when it has
     * one, otherwise points for facts on the lead (config/reporting.php).
     */
    private function matchScore(object $l, int $enquiries): int
    {
        if ($l->score !== null && (float) $l->score > 0) {
            return (int) round(min(100, max(0, (float) $l->score)));
        }
        $p = (array) config('reporting.hot_leads.intent_points');
        $days = $l->last_activity_at ? $l->last_activity_at->diffInDays($this->cutoff) : null;
        $score = ($l->is_hot ? $p['flagged_hot'] : 0)
            + ((float) $l->budget_amount > 0 ? $p['budget_stated'] : 0)
            + match ($l->priority) {
                'urgent' => $p['priority_urgent'], 'high' => $p['priority_high'], default => 0
            }
        + ($l->qualified_at !== null ? $p['qualified'] : 0)
        + ($enquiries > 1 ? $p['repeat_enquiry'] : 0)
        + match (true) {
            $days !== null && $days <= 7 => $p['recent_7_days'], $days !== null && $days <= 30 => $p['recent_30_days'], default => 0
        };

        return min(100, (int) $score);
    }

    /** @return array<string, mixed> */
    private function sources(ReportingPeriod $period): array
    {
        $slices = $this->attribution->slices();
        $counts = array_fill_keys(array_keys($slices), 0);
        $this->leads->filter(fn ($l) => $l->acquired_at->gte($period->start) && $l->acquired_at->lt($period->end))
            ->each(function ($l) use (&$counts) {
                $counts[$this->attribution->sliceFor($l->source, $l->capture_method, $l->meta)]++;
            });
        $total = array_sum($counts);
        $shares = self::shares($counts);
        $ids = ['website' => 'src-web', 'referrals' => 'src-ref', 'events' => 'src-evt', 'partnerships' => 'src-prt', 'others' => 'src-oth'];

        return [
            'monthLabel' => $period->monthLabel(),
            'totalLeads' => $total,
            'totalLeadsFormatted' => number_format($total),
            'segments' => collect($slices)->map(fn ($s, $key) => [
                'id' => $ids[$key] ?? 'src-'.$key,
                'key' => $key,
                'name' => $s['label'],
                'percentage' => $shares[$key],
                'count' => $counts[$key],
                'color' => $s['color'],
            ])->values()->all(),
        ];
    }

    /**
     * @param  array{Leads: int, Engaged: int, Qualified: int, Converted: int}  $funnel
     * @return list<array<string, mixed>>
     */
    private function funnelStages(array $funnel): array
    {
        $stages = [];
        foreach ($funnel as $stage => $count) {
            $stages[] = [
                'id' => 'fn-'.strtolower($stage),
                'stage' => $stage,
                'count' => $count,
                'percentage' => $funnel['Leads'] > 0 ? round(100 * $count / $funnel['Leads'], 2) : 0,
                'color' => self::FUNNEL_COLORS[$stage],
            ];
        }

        return $stages;
    }

    /**
     * Revenue by region of the customer's country, against the same window a
     * year earlier. Regions sum to the hero total ("Unknown" = no country).
     *
     * @return list<array<string, mixed>>
     */
    private function regions(ReportingPeriod $period): array
    {
        $group = function (Collection $rows): array {
            $out = [];
            foreach ($rows as $e) {
                [$region, $country] = RegionResolver::resolve($e->customer?->country);
                $out[$region]['gbp'] = ($out[$region]['gbp'] ?? 0) + $e->gbp();
                if ($country) {
                    $out[$region]['countries'][$country] = true;
                }
            }

            return $out;
        };
        $now = $group($this->engagementsBetween($period->start, $period->end)->filter(fn ($e) => $e->gbp() != 0.0));
        $before = $group($this->engagementsBetween(...$period->yearEarlier()));
        $shares = self::shares(array_map(fn ($r) => round($r['gbp'], 2), $now));

        return collect($now)->map(fn ($r, $region) => [
            'region' => $region,
            'countries' => implode(', ', array_keys($r['countries'] ?? [])) ?: '—',
            'revenueGbp' => (int) round($r['gbp']),
            'sharePercent' => $shares[$region],
            'yoyGrowthPercent' => self::delta($r['gbp'], $before[$region]['gbp'] ?? 0.0),
        ])->sortByDesc('revenueGbp')->values()->all();
    }

    /**
     * Transparent forecast (version in config/reporting.php):
     * - run rate: average daily revenue over the last 12 months;
     * - pipeline: stated budgets (GBP) of open leads that reached Qualified,
     *   weighted by the 12-month win rate (leads won ÷ leads acquired);
     * - next 90 days = run rate × 90 + weighted pipeline;
     * - each of the next 3 months = monthly run rate + a third of the weighted
     *   pipeline, with a band of ± one standard deviation of monthly revenue;
     * - growth: the last 12 months against the 12 months before;
     * - coverage: open qualified pipeline ÷ the 90-day projection;
     * - confidence: grows with the number of paid transactions behind it
     *   (60 for full confidence), 5 points less per month further out.
     *
     * @return array<string, mixed>
     */
    /**
     * Projection = baseline run rate × 90 days + open qualified pipeline × win rate.
     *
     * The baseline leaves out first deals won from CRM leads: that new business
     * is what the weighted pipeline forecasts, so counting it in both would
     * double-count it. Renewals and revenue with no lead behind it stay in.
     * The win rate is won ÷ (won + lost) among qualified leads that have
     * closed; leads still open are neither, so they do not drag it down.
     */
    private function forecast(): array
    {
        $cfg = (array) config('reporting.forecast');
        $months = (int) $cfg['history_months'];
        $from = $this->cutoff->subMonthsNoOverflow($months);
        $history = $this->engagementsBetween($from, $this->cutoff);
        $total = (float) $history->sum(fn ($e) => $e->gbp());
        $isNewBusiness = fn ($e) => $e->crm_lead_id !== null && $e->renewed_from_id === null;
        $baseline = (float) $history->reject($isNewBusiness)->sum(fn ($e) => $e->gbp());
        $days = max(1, (int) round(abs($from->diffInDays($this->cutoff))));
        $daily = $baseline / $days;

        $closed = $this->leads->filter(fn ($l) => $l->acquired_at->gte($from)
            && ($l->qualified_at !== null || $l->converted_at !== null)
            && ($l->converted_at !== null || $l->lost_at !== null));
        $won = $closed->filter(fn ($l) => $l->converted_at !== null)->count();
        $winRate = $closed->count() > 0 ? $won / $closed->count() : 0.0;
        $pipeline = (float) $this->leads
            ->filter(fn ($l) => $l->qualified_at !== null && $l->converted_at === null && $l->lost_at === null && (float) $l->budget_amount > 0)
            ->sum(fn ($l) => CustomerEngines::toGbp((float) $l->budget_amount, $l->budget_currency));
        $weighted = $pipeline * $winRate;
        $projected = $daily * 90 + $weighted;

        // Baseline revenue over the same trailing window, as consecutive months ending at the cutoff.
        $monthly = [];
        for ($i = $months; $i >= 1; $i--) {
            $monthly[] = (float) $this->engagementsBetween($this->cutoff->subMonthsNoOverflow($i), $this->cutoff->subMonthsNoOverflow($i - 1))
                ->reject($isNewBusiness)
                ->sum(fn ($e) => $e->gbp());
        }
        $mean = array_sum($monthly) / max(1, count($monthly));
        $sd = sqrt(array_sum(array_map(fn ($m) => ($m - $mean) ** 2, $monthly)) / max(1, count($monthly)));
        $paid = $history->filter(fn ($e) => $e->gbp() > 0)->count();
        $confidence = (int) round(95 * min(1, $paid / max(1, (int) $cfg['full_confidence_transactions'])));

        $quarters = [];
        for ($i = 1; $i <= 3; $i++) {
            $month = $this->cutoff->startOfMonth()->addMonthsNoOverflow($i);
            $expected = $daily * $month->daysInMonth + $weighted / 3;
            $quarters[] = [
                'period' => $month->format('M Y').' (Projected)',
                'projectedGbp' => (int) round($expected),
                'lowerBoundGbp' => (int) round(max(0, $expected - $sd)),
                'upperBoundGbp' => (int) round($expected + $sd),
                'confidencePercent' => max(0, $confidence - 5 * ($i - 1)),
            ];
        }

        $previousYear = (float) $this->engagementsBetween($from->subMonthsNoOverflow($months), $from)->sum(fn ($e) => $e->gbp());

        return [
            'projectedNext90DaysGbp' => (int) round($projected),
            'growthRateAssumedPercent' => self::delta($total, $previousYear),
            'pipelineCoverageRatio' => $projected > 0 ? round($pipeline / $projected, 1) : 0,
            'quarters' => $quarters,
            'model' => [
                'version' => (string) $cfg['version'],
                'runRateDailyGbp' => round($daily, 2),
                'newBusinessExcludedGbp' => round($total - $baseline, 2),
                'openQualifiedPipelineGbp' => round($pipeline, 2),
                'winRatePercent' => round($winRate * 100, 2),
                'closedLeads' => $closed->count(),
                'paidTransactions' => $paid,
            ],
        ];
    }

    // -----------------------------------------------------------------
    // Formatting (docs/dashboard.md rule 7)
    // -----------------------------------------------------------------

    /** 100 × (current − prior) / prior; 100 from zero, 0 when both are zero. */
    public static function delta(float|int $current, float|int $prior): float
    {
        if ((float) $prior == 0.0) {
            return (float) $current == 0.0 ? 0.0 : ((float) $current > 0 ? 100.0 : -100.0);
        }

        return round(100 * ($current - $prior) / abs($prior), 2);
    }

    /**
     * Percentages of the total rounded to 2 decimals, the rounding residual
     * going to the largest value so they add up to exactly 100 (or all 0).
     *
     * @param  array<string, float|int>  $values
     * @return array<string, float>
     */
    public static function shares(array $values): array
    {
        $total = array_sum($values);
        if ($total <= 0) {
            return array_map(fn () => 0.0, $values);
        }
        $shares = array_map(fn ($v) => round(100 * $v / $total, 2), $values);
        $largest = array_keys($values, max($values))[0];
        $shares[$largest] = round($shares[$largest] + (100 - array_sum($shares)), 2);

        return $shares;
    }

    /** Pounds sterling, whole units: £1,234 / -£50. */
    public static function gbp(float|int $amount): string
    {
        return ($amount < 0 ? '-' : '').'£'.number_format(abs(round($amount)));
    }

    public static function signedGbp(float|int $amount): string
    {
        return ($amount > 0 ? '+' : '').self::gbp($amount);
    }

    public static function percent(float $value): string
    {
        return rtrim(rtrim(number_format($value, 2, '.', ''), '0'), '.').'%';
    }

    public static function signedPercent(float $value): string
    {
        return ($value > 0 ? '+' : '').self::percent($value);
    }

    public static function temperature(int $score): string
    {
        foreach ((array) config('reporting.hot_leads.temperatures') as $name => $min) {
            if ($score >= $min) {
                return $name;
            }
        }

        return 'Cold';
    }

    private static function initials(string $name): string
    {
        $words = preg_split('/\s+/', trim(preg_replace('/[^\pL\pN\s]+/u', ' ', $name) ?? '')) ?: [];
        $letters = array_map(fn ($w) => mb_strtoupper(mb_substr($w, 0, 1)), array_slice(array_values(array_filter($words)), 0, 2));

        return implode('', $letters) ?: '?';
    }
}
