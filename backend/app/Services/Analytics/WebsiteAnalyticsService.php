<?php

namespace App\Services\Analytics;

use App\Models\User;
use App\Services\Analytics\AnalyticsData as D;
use App\Support\CustomerEngines;
use App\Support\Reporting\AnalyticsMetricDefinitions;
use App\Support\Reporting\ReportingPeriod;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Website tab of /analytics (contract: lib/api/contracts/channel-analytics.ts,
 * ChannelAnalyticsSnapshot). Every figure comes from web_sessions (human
 * visits grouped into sessions), the mirrored website form records, CTA
 * clicks the website stores, and CRM leads with their matched visit.
 * Definitions: AnalyticsMetricDefinitions::website().
 */
class WebsiteAnalyticsService
{
    private const BAR_COLORS = ['#2ae9c9', '#a855f7', '#b8f78e', '#38bdf8', '#fbbf24', '#f87171'];

    public function __construct(private readonly D $data) {}

    /** @return array<string, mixed> */
    public function build(User $user, string $range, ?CarbonImmutable $cutoff = null): array
    {
        $period = $this->data->period($range, $cutoff);
        $sessions = $this->data->sessions($period->start, $period->end);
        $prevSessions = $this->data->sessions($period->previousStart, $period->previousEnd);
        $t = $this->data->totals($sessions);
        $p = $this->data->totals($prevSessions);

        $allLeads = $this->data->leads($user);
        $webLeads = $allLeads->filter(fn ($l) => $this->data->isWebsiteLead($l))->values();
        $leads = $this->data->between($webLeads, $period->start, $period->end);
        $prevLeads = $this->data->between($webLeads, $period->previousStart, $period->previousEnd);
        $matched = $leads->filter(fn ($l) => ($l->visit['matched_by'] ?? 'none') !== 'none');

        $pipeline = $this->data->pipeline($leads);
        $cvr = D::rate($leads->count(), $t['sessions']);
        $prevCvr = D::rate($prevLeads->count(), $p['sessions']);
        $hasEvents = DB::table('legacy_tracked_events')->whereNull('deleted_at')->exists();
        $lastSync = $this->data->lastSyncedAt();
        $avgTime = $t['measured'] > 0 ? $t['seconds'] / $t['measured'] : null;

        $byRoute = $this->byEntryRoute($sessions);
        $ctaByRoute = $hasEvents ? $this->ctaClicksByRoute($period) : [];
        $timeByRoute = $this->avgTimeByRoute($period);

        return [
            'channel' => 'website',
            'range' => $range,
            'eyebrow' => 'P23 Website Intelligence',
            'title' => 'Website Traffic & Conversion Analytics',
            'subtitle' => 'Real visits to p23africa.com (bots removed), where they came from, and the leads they became.',
            'hero' => [
                'label' => 'Website Sessions & Visitors',
                'primaryValue' => $t['sessions'],
                'primaryFormatted' => D::num($t['sessions']),
                'secondaryBadge' => D::num($t['visitors']).' visitors',
                'deltaPct' => D::delta($period, $t['sessions'], $p['sessions']),
                'subtext' => implode(' · ', array_filter([
                    $t['sessions'] > 0 ? 'Pages per session '.round($t['views'] / $t['sessions'], 2) : null,
                    'Bounce rate '.D::pct(D::rate($t['bounces'], $t['sessions'])),
                    $avgTime !== null ? 'Avg. time on page '.D::duration($avgTime).' ('.D::num($t['measured']).' measured views)' : 'Time on page not measured in this period',
                ])),
                'simulateLabel' => 'Refresh data',
                'secondaryCtaLabel' => 'Inspect CRM Leads',
                'secondaryCtaHref' => '/crm/leads?source=website',
            ],
            'bar1' => [
                'label' => 'Stated Budget from Website Leads',
                'valueFormatted' => D::gbp($pipeline),
                'subtext' => 'from '.D::num($leads->count()).' website '.($leads->count() === 1 ? 'lead' : 'leads').' ('.D::num($matched->count()).' matched to their visit)',
                'deltaPct' => D::delta($period, $pipeline, $this->data->pipeline($prevLeads)),
            ],
            'bar2Left' => [
                'label' => 'Conversion Rate (CVR)',
                'valueFormatted' => D::pct($cvr),
                'subValue' => D::num($leads->count()).' leads ÷ '.D::num($t['sessions']).' sessions',
                'deltaPct' => D::delta($period, $cvr, $prevCvr),
            ],
            'bar2Right' => [
                'label' => 'Engaged Sessions',
                'valueFormatted' => D::num($t['engaged']),
                'subValue' => D::pct(D::rate($t['engaged'], $t['sessions'])).' of sessions',
            ],
            'barChart' => [
                'title' => 'Landing Page Performance',
                'primaryMetricLabel' => 'Sessions',
                'secondaryMetricLabel' => 'Conversion Rate (%)',
                'items' => $this->landingBars($byRoute, $matched),
            ],
            'donut' => $this->sourceDonut($sessions, $t['sessions'], $matched),
            'funnel' => $this->funnel($t, $leads->count(), $period, $sessions, $hasEvents, $pipeline),
            'trackedAssets' => $hasEvents ? $this->ctaAssets($period, $sessions) : $this->completedActions($period, $sessions),
            'reportTable' => $this->reportTable($byRoute, $matched, $ctaByRoute, $timeByRoute, $hasEvents),
            'meta' => [
                'generatedAt' => CarbonImmutable::now('UTC')->toIso8601String(),
                'period' => ['start' => $period->start->toIso8601String(), 'end' => $period->end->toIso8601String(), 'label' => $period->description()],
                'lastSyncedAt' => $lastSync?->toIso8601String(),
                'syncedLabel' => D::syncedLabel($lastSync),
                'botViewsExcluded' => $this->data->botViews($period->start, $period->end, $t['views']),
                'ctaTracking' => $hasEvents,
                // Website leads whose form could not be matched to a visit: on no page row.
                'unmatchedLeads' => $leads->count() - $matched->count(),
            ],
            'definitions' => AnalyticsMetricDefinitions::website($hasEvents),
        ];
    }

    /** @return Collection<string, object> per entry page: sessions, bounces, top source */
    private function byEntryRoute(Builder $sessions): Collection
    {
        $rows = (clone $sessions)->whereNotNull('entry_route')
            ->selectRaw('entry_route, COUNT(*) AS sessions, SUM(CASE WHEN page_views = 1 THEN 1 ELSE 0 END) AS bounces')
            ->groupBy('entry_route')->orderByDesc('sessions')->get()->keyBy('entry_route');

        $topSource = (clone $sessions)->whereNotNull('entry_route')
            ->selectRaw('entry_route, source, COUNT(*) AS c')->groupBy('entry_route', 'source')->get()
            ->groupBy('entry_route')->map(fn ($g) => $g->sortByDesc('c')->first()->source);

        return $rows->map(function ($r) use ($topSource) {
            $r->sessions = (int) $r->sessions;
            $r->bounces = (int) $r->bounces;
            $r->top_source = $topSource[$r->entry_route] ?? 'direct';

            return $r;
        });
    }

    /** @return list<array<string, mixed>> */
    private function landingBars(Collection $byRoute, Collection $matched): array
    {
        return $byRoute->take(6)->values()->map(function ($r, $i) use ($matched) {
            $leads = $matched->filter(fn ($l) => ($l->visit['landing_route'] ?? null) === $r->entry_route);
            $rate = D::rate($leads->count(), $r->sessions);
            $pipeline = $this->data->pipeline($leads);

            return [
                'id' => 'pg-'.$r->entry_route,
                'detail' => ['kind' => 'landing', 'key' => (string) $r->entry_route],
                'label' => $this->data->pageTitle($r->entry_route),
                'primaryValue' => $r->sessions,
                'secondaryRate' => $rate,
                'secondaryLabel' => D::pct($rate).' CVR',
                'conversions' => $leads->count(),
                'revenueGbp' => round($pipeline, 2),
                'revenueFormatted' => D::gbp($pipeline),
                'color' => self::BAR_COLORS[$i % count(self::BAR_COLORS)],
            ];
        })->all();
    }

    /** @return array<string, mixed> */
    private function sourceDonut(Builder $sessions, int $total, Collection $matched): array
    {
        $counts = (clone $sessions)->selectRaw('source, COUNT(*) AS c')->groupBy('source')->pluck('c', 'source')
            ->map(fn ($c) => (int) $c)->sortDesc();
        // Largest five classes; the rest are combined into "Other".
        $top = $counts->take(5);
        $rest = $counts->slice(5);
        $values = $top->all() + ($rest->sum() > 0 ? ['other' => (int) $rest->sum()] : []);
        $shares = D::shares($values);

        $segments = [];
        foreach ($values as $source => $count) {
            $sources = $source === 'other' ? $rest->keys()->all() : [$source];
            $leads = $matched->filter(fn ($l) => in_array($l->visit['source'] ?? null, $sources, true))->count();
            $segments[] = [
                'id' => 'acq-'.$source,
                'name' => $source === 'other' ? 'Other' : $this->data->sourceLabel($source),
                'percentage' => $shares[$source],
                'count' => $count,
                'color' => (string) (config("analytics.sources.{$source}.color") ?? '#94a3b8'),
                'highlightMetric' => D::pct(D::rate($leads, $count)).' CVR',
            ];
        }

        return [
            'title' => 'Traffic Acquisition Split',
            'subtitle' => 'Where sessions came from, and how many became leads',
            'centerLabel' => 'Total Sessions',
            'totalFormatted' => D::num($total),
            'segments' => $segments,
        ];
    }

    /** @return array<string, mixed> */
    private function funnel(array $t, int $leads, ReportingPeriod $period, Builder $sessions, bool $hasEvents, float $pipeline): array
    {
        if ($hasEvents) {
            $actions = (int) DB::table('legacy_tracked_events')->whereNull('deleted_at')
                ->where('legacy_created_at', '>=', $period->start->format('Y-m-d H:i:s'))
                ->where('legacy_created_at', '<', $period->end->format('Y-m-d H:i:s'))
                ->selectRaw('COUNT(DISTINCT COALESCE(visit_session_id, visitor_id, CAST(legacy_id AS CHAR))) AS c')->value('c');
            $actionStage = ['Clicked a Tracked CTA', 'Sessions with at least one tracked button click'];
        } else {
            $actions = array_sum(array_map(fn ($c) => $c['count'], $this->actionCounts($period)));
            $actionStage = ['Forms Started or Sent', 'Contact & consultation drafts, applications, bookings, downloads'];
        }
        $stages = [
            ['Total Sessions', $t['sessions'], 'Human visits to p23africa.com (bots removed)'],
            ['Engaged Sessions', $t['engaged'], '2+ pages, or 30+ seconds measured on a page'],
            ['Engaged on a High-Intent Page', $t['engagedHighIntent'], 'Services, market entry, playbooks, membership & contact pages'],
            [$actionStage[0], $actions, $actionStage[1]],
            ['Website Leads', $leads, D::gbp($pipeline).' stated budget in the CRM'],
        ];

        return [
            'title' => 'Website Conversion Funnel',
            'subtitle' => 'Sessions → Engaged → High intent → Action → Lead',
            'stages' => array_map(fn ($s, $i) => [
                'id' => 'wf-'.($i + 1),
                'stage' => $s[0],
                'count' => $s[1],
                'percentage' => $i === 0 ? ($t['sessions'] > 0 ? 100 : 0) : D::rate($s[1], $t['sessions']),
                'note' => $s[2],
            ], $stages, array_keys($stages)),
        ];
    }

    /**
     * Completed website actions in the window, each from its own record.
     *
     * @return array<string, array{count: int, people: int}>
     */
    private function actionCounts(ReportingPeriod $period): array
    {
        $in = fn (string $table, string $dateSql, ?\Closure $extra = null) => (function () use ($table, $dateSql, $extra, $period) {
            $q = DB::table($table)->whereNull('deleted_at')
                ->whereRaw("{$dateSql} >= ? AND {$dateSql} < ?", [$period->start->format('Y-m-d H:i:s'), $period->end->format('Y-m-d H:i:s')]);
            if ($extra) {
                $extra($q);
            }
            $row = $q->selectRaw('COUNT(*) AS c, COUNT(DISTINCT LOWER(email)) AS p')->first();

            return ['count' => (int) $row->c, 'people' => (int) $row->p];
        })();

        return [
            'contact' => $in('legacy_contact_submissions', 'submitted_at', fn ($q) => $q->whereNotNull('submitted_at')),
            'quiz' => $in('legacy_quiz_submissions', 'legacy_created_at'),
            'consultation' => $in('legacy_consultation_applications', 'submitted_at', fn ($q) => $q->whereNotNull('submitted_at')),
            'brn' => $in('legacy_brn_submissions', 'legacy_created_at'),
            'playbook' => $in('legacy_playbook_downloads', 'legacy_created_at'),
            'sales_book' => $in('legacy_sales_book_downloads', 'legacy_created_at'),
            'funding' => $in('legacy_ultimate_funding_downloads', 'COALESCE(payment_date, legacy_created_at)', fn ($q) => $q->where('payment_completed', true)),
            'seat' => $in('legacy_seats', 'legacy_created_at'),
        ];
    }

    /** @return array<string, mixed> */
    private function completedActions(ReportingPeriod $period, Builder $sessions): array
    {
        $counts = $this->actionCounts($period);
        $items = collect((array) config('analytics.completed_actions'))->map(function ($cfg, $key) use ($counts, $sessions) {
            $count = $counts[$key]['count'] ?? 0;
            $viewers = $cfg['route'] ? $this->data->sessionsViewing($sessions, $cfg['route']) : 0;

            return [
                'id' => 'act-'.$key,
                'label' => $cfg['label'],
                'target' => $cfg['target'],
                'tag' => $cfg['tag'],
                'clicks' => $count,
                'primaryLabel' => $count === 1 ? 'completed' : 'completed',
                'secondaryCount' => $counts[$key]['people'] ?? 0,
                'secondaryLabel' => 'people',
                'ctrPct' => $cfg['route'] && $viewers > 0 ? D::rate($count, $viewers) : null,
                'rateLabel' => 'of page sessions',
            ];
        })->sortByDesc('clicks')->values();

        $total = $items->sum('clicks');

        return [
            'title' => 'Completed Website Actions',
            'subtitle' => D::num($total).' forms sent, bookings & downloads · button clicks appear once the website sends them',
            'items' => $items->filter(fn ($i) => $i['clicks'] > 0)->take(5)->values()->all() ?: $items->take(5)->all(),
        ];
    }

    /** @return array<string, mixed> */
    private function ctaAssets(ReportingPeriod $period, Builder $sessions): array
    {
        $rows = DB::table('legacy_tracked_events')->whereNull('deleted_at')
            ->where('legacy_created_at', '>=', $period->start->format('Y-m-d H:i:s'))
            ->where('legacy_created_at', '<', $period->end->format('Y-m-d H:i:s'))
            ->selectRaw('event_key, MAX(label) AS label, MAX(route_name) AS route, COUNT(*) AS clicks, COUNT(DISTINCT COALESCE(visitor_id, CAST(legacy_id AS CHAR))) AS visitors')
            ->groupBy('event_key')->orderByDesc('clicks')->limit(5)->get();
        $labels = (array) config('analytics.cta_labels');

        $items = $rows->map(function ($r) use ($sessions, $labels) {
            $viewers = $r->route ? $this->data->sessionsViewing($sessions, $r->route) : 0;

            return [
                'id' => 'cta-'.$r->event_key,
                'label' => $labels[$r->event_key] ?? ($r->label ?: Str::headline((string) $r->event_key)),
                'target' => $r->route ? $this->data->pageTitle($r->route) : 'Several pages',
                'tag' => $this->data->engineLabel($this->data->engineOf($r->route)),
                'clicks' => (int) $r->clicks,
                'primaryLabel' => 'clicks',
                'secondaryCount' => (int) $r->visitors,
                'secondaryLabel' => 'unique',
                'ctrPct' => $viewers > 0 ? D::rate((int) $r->clicks, $viewers) : null,
                'rateLabel' => 'CTR',
            ];
        });

        return [
            'title' => 'Tracked CTAs & Conversion Events',
            'subtitle' => D::num($items->sum('clicks')).' tracked button clicks',
            'items' => $items->all(),
        ];
    }

    /** @return array<string, int> CTA clicks per page */
    public function ctaClicksByRoute(ReportingPeriod $period): array
    {
        return DB::table('legacy_tracked_events')->whereNull('deleted_at')->whereNotNull('route_name')
            ->where('legacy_created_at', '>=', $period->start->format('Y-m-d H:i:s'))
            ->where('legacy_created_at', '<', $period->end->format('Y-m-d H:i:s'))
            ->selectRaw('route_name, COUNT(*) AS c')->groupBy('route_name')->pluck('c', 'route_name')
            ->map(fn ($c) => (int) $c)->all();
    }

    /** @return array<string, float> average measured seconds on each page (real visits only) */
    public function avgTimeByRoute(ReportingPeriod $period): array
    {
        return DB::table('legacy_page_visits')->whereNull('deleted_at')
            ->where('time_on_page', '>', 0)->where(fn ($q) => $q->whereNull('is_bot')->orWhere('is_bot', false))
            ->where('legacy_created_at', '>=', $period->start->format('Y-m-d H:i:s'))
            ->where('legacy_created_at', '<', $period->end->format('Y-m-d H:i:s'))
            ->selectRaw('route_name, AVG(time_on_page) AS s')->groupBy('route_name')->pluck('s', 'route_name')
            ->map(fn ($s) => (float) $s)->all();
    }

    /** @return array<string, mixed> */
    private function reportTable(Collection $byRoute, Collection $matched, array $ctaByRoute, array $timeByRoute, bool $hasEvents): array
    {
        $rows = $byRoute->take(25)->values()->map(function ($r) use ($matched, $ctaByRoute, $timeByRoute) {
            $leads = $matched->filter(fn ($l) => ($l->visit['landing_route'] ?? null) === $r->entry_route);
            $pipeline = $this->data->pipeline($leads);

            return [
                'id' => 'wr-'.$r->entry_route,
                'detail' => ['kind' => 'landing', 'key' => (string) $r->entry_route],
                'name' => $this->data->pageTitle($r->entry_route),
                'nameDetail' => 'First page of '.D::num($r->sessions).' '.($r->sessions === 1 ? 'session' : 'sessions'),
                'group' => $this->data->engineLabel($this->data->engineOf($r->entry_route)),
                'tag' => $this->data->sourceLabel($r->top_source),
                'volume' => $r->sessions,
                'metricA' => isset($timeByRoute[$r->entry_route]) ? D::duration($timeByRoute[$r->entry_route]) : '—',
                'metricB' => D::pct(D::rate($r->bounces, $r->sessions)),
                'clicks' => $ctaByRoute[$r->entry_route] ?? 0,
                'ratePct' => D::rate($leads->count(), $r->sessions),
                'leads' => $leads->count(),
                'revenueGbp' => round($pipeline, 2),
                'revenueFormatted' => D::gbp($pipeline),
            ];
        });
        $engines = array_map(fn ($e) => CustomerEngines::label($e), CustomerEngines::slugs());

        return [
            'title' => 'Landing Page & Attribution Breakdown',
            'subtitle' => 'Each page people arrived on: sessions, time, bounce, clicks, and the leads it brought',
            'filterLabel' => 'Filter website reports by engine',
            'filterAllLabel' => 'All Engines',
            'filterOptions' => array_values(array_merge(['All Engines'], $engines, [(string) config('analytics.general_engine_label', 'General')])),
            'columns' => ['LANDING PAGE', 'ENGINE', 'TOP SOURCE', 'SESSIONS', 'AVG. TIME', 'BOUNCE', 'CTA CLICKS', 'LEADS', 'CVR', 'STATED BUDGET'],
            'rows' => $rows->all(),
        ];
    }
}
