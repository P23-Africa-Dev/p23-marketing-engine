<?php

namespace App\Services\Insights;

use App\Http\Controllers\Api\Legacy\EbookController;
use App\Models\Crm\CrmLead;
use App\Models\Customers\CustomerEngagement;
use App\Models\Insights\InsightAnomaly;
use App\Models\Social\SocialPost;
use App\Models\User;
use App\Services\Analytics\AnalyticsData;
use App\Services\Crm\CrmLeadService;
use App\Services\Reporting\LeadAttribution;
use App\Services\Reporting\LeadRevenue;
use App\Support\Reporting\InsightMetricDefinitions;
use App\Support\Reporting\RegionResolver;
use App\Support\Reporting\ReportingPeriod;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * The Insights page (/insights): what changed, how fast the team responds,
 * how leads move through the pipeline, which sources and pages bring leads
 * that buy, and where demand is rising. Definitions: InsightMetricDefinitions.
 *
 * Cohorts are the leads that first contacted P23 in the period, so a recent
 * period has had less time to qualify and win: compare like with like.
 */
class InsightsService
{
    public const RANGES = ['30d', '90d', '1y'];

    /** Country values the website records that are not countries (local development visits and the like). */
    private const NOT_COUNTRIES = ['local', 'localhost', 'unknown', 'n/a', '-'];

    private Collection $leads;

    /** @var array<int, CarbonImmutable> */
    private array $responses = [];

    /** @var array<int, float> */
    private array $revenue = [];

    /** @var array<int, ?string> lead id => country, filled as needed */
    private array $countries = [];

    public function __construct(
        private readonly AnalyticsData $data,
        private readonly CrmLeadService $crm,
        private readonly LeadAttribution $attribution,
        private readonly LeadRevenue $leadRevenue,
        private readonly SpeedToLead $speed,
    ) {}

    /** @return array<string, mixed> */
    public function build(User $user, string $range, ?CarbonImmutable $now = null): array
    {
        $now ??= CarbonImmutable::now('UTC');
        $period = ReportingPeriod::fromKey($range, $now);
        $lostSlugs = $this->crm->labels()->where('is_lost', true)->pluck('slug')->all();

        $this->leads = $this->crm->visibleLeads($user)->with('assignee:id,name')
            ->get(['id', 'name', 'company_name', 'source', 'capture_method', 'status', 'location', 'meta', 'is_hot', 'assigned_to_user_id',
                'acquired_at', 'created_at', 'engaged_at', 'qualified_at', 'converted_at', 'lost_at', 'stage_entered_at'])
            ->each(function (CrmLead $l) use ($lostSlugs) {
                $l->setAttribute('arrived', CarbonImmutable::parse($l->acquired_at ?? $l->created_at));
                $l->setAttribute('is_lost', $l->lost_at !== null || in_array($l->status, $lostSlugs, true));
            });
        $cohort = $this->leads->filter(fn ($l) => $l->arrived->gte($period->start) && $l->arrived->lt($period->end))->values();
        $this->responses = $this->speed->firstResponses($cohort->pluck('id')->all());
        $this->revenue = $this->leadRevenue->byLead($cohort->pluck('id')->all());
        $this->countries = [];

        return [
            'meta' => [
                'range' => $period->key,
                'period' => ['start' => $period->start->toIso8601String(), 'end' => $period->end->toIso8601String(), 'label' => $period->description()],
                'generatedAt' => $now->toIso8601String(),
                'leads' => $cohort->count(),
            ],
            'anomalies' => $this->anomalies($now),
            'speedToLead' => $this->speedToLead($cohort, $now),
            'velocity' => $this->velocity($cohort, $now),
            'sourceQuality' => $this->sourceQuality($cohort),
            'demand' => $this->demand($period, $cohort),
            'content' => $this->content($period, $cohort),
            'definitions' => InsightMetricDefinitions::all(),
        ];
    }

    /** @return list<array<string, mixed>> */
    public function anomalies(?CarbonImmutable $now = null, int $days = 14): array
    {
        $now ??= CarbonImmutable::now('UTC');

        return InsightAnomaly::query()->where('organization_id', $this->crm->org()->id)
            ->where('day', '>=', $now->subDays($days)->toDateString())
            ->orderByDesc('day')->orderByRaw('ABS(score) DESC')->orderBy('id')->limit(20)->get()
            ->map(fn (InsightAnomaly $a) => $a->toPayload())->all();
    }

    // ---------------------------------------------------------------------
    // Speed to lead
    // ---------------------------------------------------------------------

    /** @return array<string, mixed> */
    private function speedToLead(Collection $cohort, CarbonImmutable $now): array
    {
        $sla = max(1, (int) config('insights.speed_to_lead.sla_hours'));
        $overdue = $this->speed->overdue($this->crm->org()->id, $now)
            ->filter(fn ($row) => $this->leads->contains('id', $row['lead']->id))->take(15)
            ->map(fn ($row) => [
                'id' => $row['lead']->id,
                'name' => $row['lead']->name,
                'company' => $row['lead']->company_name,
                'hot' => (bool) $row['lead']->is_hot,
                'owner' => $row['lead']->assignee?->name,
                'waitingHours' => $row['waitingHours'],
            ])->values()->all();

        $byOwner = $cohort->groupBy(fn ($l) => (int) $l->assigned_to_user_id)
            ->map(fn (Collection $leads, int $id) => ['id' => $id ?: null, 'name' => $id ? ($leads->first()->assignee?->name ?? 'Former member') : 'Unassigned'] + $this->responseStats($leads, $sla, $now))
            ->sortByDesc('leads')->values()->all();

        $slices = $this->attribution->slices();
        $bySource = collect($slices)->map(fn ($s, $key) => ['key' => $key, 'label' => $s['label']]
            + $this->responseStats($cohort->filter(fn ($l) => $this->slice($l) === $key), $sla, $now))
            ->filter(fn ($row) => $row['leads'] > 0)->values()->all();

        return ['targetHours' => $sla] + $this->responseStats($cohort, $sla, $now) + [
            'byOwner' => $byOwner,
            'bySource' => $bySource,
            'overdue' => $overdue,
        ];
    }

    /**
     * @return array{leads: int, responded: int, waiting: int, medianHours: ?float, withinTargetRate: ?float}
     */
    private function responseStats(Collection $leads, int $sla, CarbonImmutable $now): array
    {
        $hours = [];
        $eligible = 0;
        $within = 0;
        foreach ($leads as $l) {
            $start = SpeedToLead::clockStart($l);
            $first = $this->responses[$l->id] ?? null;
            $h = $first ? max(0, $start->diffInMinutes($first)) / 60 : null;
            if ($h !== null) {
                $hours[] = $h;
            }
            // Only leads whose target has passed can have met or missed it.
            if ($start->diffInHours($now) >= $sla || ($h !== null && $h <= $sla)) {
                $eligible++;
                $within += ($h !== null && $h <= $sla) ? 1 : 0;
            }
        }

        return [
            'leads' => $leads->count(),
            'responded' => count($hours),
            'waiting' => $leads->count() - count($hours),
            'medianHours' => $hours ? round(self::median($hours), 1) : null,
            'withinTargetRate' => $eligible ? round($within / $eligible * 100, 1) : null,
        ];
    }

    // ---------------------------------------------------------------------
    // Pipeline velocity
    // ---------------------------------------------------------------------

    /** @return array<string, mixed> */
    private function velocity(Collection $cohort, CarbonImmutable $now): array
    {
        $count = fn (string $col) => $cohort->filter(fn ($l) => $l->{$col} !== null)->count();
        $stages = ['leads' => $cohort->count(), 'engaged' => $count('engaged_at'), 'qualified' => $count('qualified_at'), 'won' => $count('converted_at')];
        $days = function (string $from, string $to) use ($cohort): ?float {
            $d = $cohort->filter(fn ($l) => $l->{$to} !== null && ($from === 'arrived' || $l->{$from} !== null))
                ->map(fn ($l) => max(0, CarbonImmutable::parse($from === 'arrived' ? $l->arrived : $l->{$from})->diffInHours(CarbonImmutable::parse($l->{$to}))) / 24)
                ->values()->all();

            return $d ? round(self::median($d), 1) : null;
        };

        $lost = $cohort->filter(fn ($l) => $l->is_lost);
        $stalledDays = max(1, (int) config('insights.velocity.stalled_days'));
        $labels = $this->crm->labels()->pluck('name', 'slug');
        $stalled = $this->leads->filter(fn ($l) => ! $l->is_lost && $l->converted_at === null)
            ->map(function ($l) use ($now) {
                $l->setAttribute('stalled_days', (int) CarbonImmutable::parse($l->stage_entered_at ?? $l->created_at)->diffInDays($now));

                return $l;
            })
            ->filter(fn ($l) => $l->stalled_days >= $stalledDays)
            ->sortByDesc('stalled_days');

        return [
            'stages' => $stages,
            'stepRates' => [
                'engaged' => $this->rate($stages['engaged'], $stages['leads']),
                'qualified' => $this->rate($stages['qualified'], $stages['engaged']),
                'won' => $this->rate($stages['won'], $stages['qualified']),
                'overall' => $this->rate($stages['won'], $stages['leads']),
            ],
            'medianDays' => [
                'toFirstContact' => $days('arrived', 'engaged_at'),
                'toQualified' => $days('engaged_at', 'qualified_at'),
                'toWon' => $days('qualified_at', 'converted_at'),
                'leadToWon' => $days('arrived', 'converted_at'),
            ],
            'lost' => [
                'total' => $lost->count(),
                'beforeContact' => $lost->filter(fn ($l) => $l->engaged_at === null)->count(),
                'afterContact' => $lost->filter(fn ($l) => $l->engaged_at !== null && $l->qualified_at === null)->count(),
                'afterQualifying' => $lost->filter(fn ($l) => $l->qualified_at !== null)->count(),
            ],
            'stalledDays' => $stalledDays,
            'stalledCount' => $stalled->count(),
            'stalled' => $stalled->take(10)->map(fn ($l) => [
                'id' => $l->id,
                'name' => $l->name,
                'company' => $l->company_name,
                'stage' => $labels[$l->status] ?? ucfirst(str_replace('_', ' ', (string) $l->status)),
                'days' => $l->stalled_days,
                'owner' => $l->assignee?->name,
            ])->values()->all(),
        ];
    }

    // ---------------------------------------------------------------------
    // Lead-source quality
    // ---------------------------------------------------------------------

    /** @return array<string, mixed> */
    private function sourceQuality(Collection $cohort): array
    {
        $sources = collect($this->attribution->slices())
            ->map(fn ($s, $key) => ['key' => $key, 'label' => $s['label'], 'color' => $s['color']] + $this->quality($cohort->filter(fn ($l) => $this->slice($l) === $key)))
            ->filter(fn ($row) => $row['leads'] > 0)->sortByDesc('revenueGbp')->values()->all();

        $website = $cohort->filter(fn ($l) => $this->data->isWebsiteLead($l));
        $channels = $website->groupBy(fn ($l) => (string) (($l->meta['web_visit'] ?? [])['source'] ?? ''))
            ->map(fn (Collection $leads, string $source) => [
                'key' => $source ?: 'unmatched',
                'label' => $source ? $this->data->sourceLabel($source) : 'Not matched to a visit',
            ] + $this->quality($leads))
            ->sortByDesc('leads')->values()->all();

        return ['sources' => $sources, 'websiteChannels' => $channels];
    }

    /** @return array{leads: int, qualified: int, won: int, qualifiedRate: ?float, winRate: ?float, revenueGbp: float, revenuePerLeadGbp: ?float} */
    private function quality(Collection $leads): array
    {
        $n = $leads->count();
        $qualified = $leads->filter(fn ($l) => $l->qualified_at !== null || $l->converted_at !== null)->count();
        $won = $leads->filter(fn ($l) => $l->converted_at !== null)->count();
        $revenue = round((float) $leads->sum(fn ($l) => $this->revenue[$l->id] ?? 0.0), 2);

        return [
            'leads' => $n,
            'qualified' => $qualified,
            'won' => $won,
            'qualifiedRate' => $this->rate($qualified, $n),
            'winRate' => $this->rate($won, $n),
            'revenueGbp' => $revenue,
            'revenuePerLeadGbp' => $n ? round($revenue / $n, 2) : null,
        ];
    }

    // ---------------------------------------------------------------------
    // Demand by country
    // ---------------------------------------------------------------------

    /** @return array<string, mixed> */
    private function demand(ReportingPeriod $period, Collection $cohort): array
    {
        $cfg = (array) config('insights.demand');
        $countSessions = fn (CarbonImmutable $start, CarbonImmutable $end) => $this->data->sessions($start, $end)
            ->whereNotNull('country')->where('country', '!=', '')->whereRaw('LOWER(country) NOT IN ('.implode(',', array_fill(0, count(self::NOT_COUNTRIES), '?')).')', self::NOT_COUNTRIES)
            ->groupBy('country')->selectRaw('country, COUNT(*) AS n')->pluck('n', 'country')
            ->reduce(function (array $carry, $n, $raw) {
                [, $name] = RegionResolver::resolve((string) $raw);
                $carry[$name ?? (string) $raw] = ($carry[$name ?? (string) $raw] ?? 0) + (int) $n;

                return $carry;
            }, []);
        $now = $countSessions($period->start, $period->end);
        [$prevStart, $prevEnd] = $period->previous();
        $before = $countSessions($prevStart, $prevEnd);

        $sessionCountry = DB::table('web_sessions')
            ->whereIn('session_key', $cohort->map(fn ($l) => ($l->meta['web_visit'] ?? [])['session_key'] ?? null)->filter()->values()->all() ?: ['-'])
            ->pluck('country', 'session_key');
        $leadsBy = [];
        $wonBy = [];
        foreach ($cohort as $l) {
            $country = $this->leadCountry($l, $sessionCountry);
            if ($country === null) {
                continue;
            }
            $leadsBy[$country] = ($leadsBy[$country] ?? 0) + 1;
            $wonBy[$country] = ($wonBy[$country] ?? 0) + ($l->converted_at !== null ? 1 : 0);
        }

        $revenueBy = [];
        CustomerEngagement::query()->notCancelled()->with('customer:id,country')
            ->where('starts_at', '>=', $period->start)->where('starts_at', '<', $period->end)
            ->get(['id', 'customer_id', 'value', 'currency', 'value_usd', 'starts_at'])
            ->each(function (CustomerEngagement $e) use (&$revenueBy) {
                [, $name] = RegionResolver::resolve($e->customer?->country);
                if ($name !== null) {
                    $revenueBy[$name] = ($revenueBy[$name] ?? 0.0) + $e->gbp();
                }
            });

        $guidesBy = $this->byCountry(array_merge(...array_map(
            fn (string $resource) => $this->linkedLeads($resource, $period)->all(),
            array_column(EbookController::TYPES, 1),
        )));
        $consultationsBy = $this->byCountry($this->linkedLeads('consultation_applications', $period, 'submitted_at')->all());

        $names = array_unique(array_merge(array_keys($now), array_keys($leadsBy), array_keys($revenueBy), array_keys($guidesBy), array_keys($consultationsBy)));
        $rows = collect($names)->map(function (string $name) use ($now, $before, $leadsBy, $wonBy, $revenueBy, $guidesBy, $consultationsBy, $cfg) {
            $sessions = $now[$name] ?? 0;
            $prev = $before[$name] ?? 0;
            $growth = $prev > 0 ? round(($sessions - $prev) / $prev * 100, 1) : null;
            $leads = $leadsBy[$name] ?? 0;
            $revenue = round($revenueBy[$name] ?? 0.0, 2);
            $enough = max($sessions, $prev) >= (int) $cfg['min_sessions'];
            $signal = match (true) {
                $enough && $growth !== null && $growth >= (int) $cfg['rising_percent'] => 'rising',
                $enough && $prev > 0 && $sessions === 0, $enough && $growth !== null && $growth <= -(int) $cfg['rising_percent'] => 'falling',
                $enough && $prev === 0 && $sessions > 0 => 'new',
                default => null,
            };

            return [
                'country' => $name,
                'region' => RegionResolver::resolve($name)[0],
                'sessions' => $sessions,
                'sessionsPrevious' => $prev,
                'growthPercent' => $growth,
                'leads' => $leads,
                'guideDownloads' => $guidesBy[$name] ?? 0,
                'consultations' => $consultationsBy[$name] ?? 0,
                'won' => $wonBy[$name] ?? 0,
                'revenueGbp' => $revenue,
                'leadsPer1kVisits' => $sessions ? round($leads / $sessions * 1000, 1) : null,
                'signal' => $signal,
            ];
        })->sortByDesc(fn ($r) => [$r['sessions'] + 50 * ($r['leads'] + $r['guideDownloads'] + $r['consultations']), $r['revenueGbp']])->values();

        $regions = $rows->groupBy('region')->map(fn (Collection $r, string $region) => [
            'region' => $region,
            'sessions' => $r->sum('sessions'),
            'leads' => $r->sum('leads'),
            'guideDownloads' => $r->sum('guideDownloads'),
            'consultations' => $r->sum('consultations'),
            'won' => $r->sum('won'),
            'revenueGbp' => round((float) $r->sum('revenueGbp'), 2),
        ])->sortByDesc('sessions')->values()->all();

        return [
            'countries' => $rows->take(20)->all(),
            'regions' => $regions,
            'rising' => $rows->where('signal', 'rising')->pluck('country')->take(5)->values()->all(),
        ];
    }

    /**
     * The lead's country: its website visit's country, else its stated location.
     *
     * @param  Collection<string, ?string>  $sessionCountry
     */
    private function leadCountry(CrmLead $lead, Collection $sessionCountry): ?string
    {
        $key = ($lead->meta['web_visit'] ?? [])['session_key'] ?? null;
        if ($key && filled($sessionCountry[$key] ?? null) && ! in_array(strtolower((string) $sessionCountry[$key]), self::NOT_COUNTRIES, true)) {
            return RegionResolver::resolve($sessionCountry[$key])[1];
        }
        $location = trim((string) $lead->location);
        if ($location === '') {
            return null;
        }
        $parts = array_map('trim', explode(',', $location));
        [$region, $name] = RegionResolver::resolve(end($parts));

        return $region === 'Other' ? null : $name;
    }

    /**
     * Website actions of one kind in the period, each with the CRM lead it
     * became (downloads, consultations and event seats are linked to a lead
     * when they come in). Only leads this user can see are counted.
     *
     * @return Collection<int, object{legacy_id: int, crm_lead_id: int, extra: ?int}>
     */
    private function linkedLeads(string $resource, ReportingPeriod $period, string $dateColumn = 'legacy_created_at', ?string $extra = null): Collection
    {
        $table = 'legacy_'.$resource;
        $visible = $this->leads->keyBy('id');

        return DB::table($table.' as r')
            ->join('legacy_links as k', fn ($j) => $j->on('k.legacy_id', '=', 'r.legacy_id')->where('k.legacy_resource', '=', $resource))
            ->whereNotNull('k.crm_lead_id')
            ->where('r.'.$dateColumn, '>=', $period->start->format('Y-m-d H:i:s'))
            ->where('r.'.$dateColumn, '<', $period->end->format('Y-m-d H:i:s'))
            ->get(array_filter(['r.legacy_id', 'k.crm_lead_id', $extra ? 'r.'.$extra.' as extra' : null]))
            ->filter(fn ($row) => $visible->has((int) $row->crm_lead_id))
            ->values();
    }

    /**
     * Count actions per country of the lead each became.
     *
     * @param  list<object{crm_lead_id: int}>  $rows
     * @return array<string, int>
     */
    private function byCountry(array $rows): array
    {
        $this->resolveCountries(array_map(fn ($r) => (int) $r->crm_lead_id, $rows));
        $out = [];
        foreach ($rows as $row) {
            $country = $this->countries[(int) $row->crm_lead_id] ?? null;
            if ($country !== null) {
                $out[$country] = ($out[$country] ?? 0) + 1;
            }
        }

        return $out;
    }

    /** @param  list<int>  $ids */
    private function resolveCountries(array $ids): void
    {
        $missing = array_values(array_diff(array_unique($ids), array_keys($this->countries)));
        if ($missing === []) {
            return;
        }
        $leads = $this->leads->whereIn('id', $missing);
        $sessionCountry = DB::table('web_sessions')
            ->whereIn('session_key', $leads->map(fn ($l) => ($l->meta['web_visit'] ?? [])['session_key'] ?? null)->filter()->values()->all() ?: ['-'])
            ->pluck('country', 'session_key');
        foreach ($missing as $id) {
            $lead = $leads->firstWhere('id', $id);
            $this->countries[$id] = $lead ? $this->leadCountry($lead, $sessionCountry) : null;
        }
    }

    /**
     * The visible leads with these ids, with their revenue loaded.
     *
     * @param  iterable<int>  $ids
     * @return Collection<int, CrmLead>
     */
    private function leadsWithRevenue(iterable $ids): Collection
    {
        $ids = collect($ids)->map(fn ($id) => (int) $id)->unique();
        $missing = $ids->reject(fn ($id) => array_key_exists($id, $this->revenue))->values()->all();
        if ($missing !== []) {
            $this->revenue += $this->leadRevenue->byLead($missing) + array_fill_keys($missing, 0.0);
        }

        return $this->leads->whereIn('id', $ids->all())->values();
    }

    // ---------------------------------------------------------------------
    // Content → pipeline
    // ---------------------------------------------------------------------

    /** @return array<string, mixed> */
    private function content(ReportingPeriod $period, Collection $cohort): array
    {
        $entries = $this->data->sessions($period->start, $period->end)->whereNotNull('entry_route')
            ->groupBy('entry_route')->selectRaw('entry_route, COUNT(*) AS n')->pluck('n', 'entry_route')->map(fn ($n) => (int) $n);
        $byRoute = $cohort->filter(fn ($l) => $this->data->isWebsiteLead($l))
            ->groupBy(fn ($l) => (string) (($l->meta['web_visit'] ?? [])['landing_route'] ?? ''))
            ->forget('');

        $routes = $byRoute->keys()->merge($entries->sortDesc()->keys()->take(15))->unique();
        $pages = $routes->map(function (string $route) use ($entries, $byRoute) {
            $leads = $byRoute->get($route, collect());
            $q = $this->quality($leads);
            $sessions = $entries[$route] ?? 0;

            return [
                'route' => $route,
                'title' => $this->data->pageTitle($route),
                'sessions' => $sessions,
                'leadRate' => $sessions ? round($q['leads'] / $sessions * 100, 2) : null,
            ] + $q;
        })->sortByDesc(fn ($p) => [$p['revenueGbp'], $p['leads'], $p['sessions']])->values();

        return [
            'pages' => $pages->take(15)->all(),
            'guides' => $this->guides($period),
            'events' => $this->events($period),
            'socialPosts' => $this->socialPosts($period, $cohort),
            'leadsWithLandingPage' => $byRoute->flatten(1)->count(),
            // Pages people land on often but that rarely produce a lead.
            'missedOpportunities' => $pages->filter(fn ($p) => $p['sessions'] >= (int) config('insights.demand.min_sessions') && $p['leads'] === 0)
                ->sortByDesc('sessions')->take(5)->map(fn ($p) => ['route' => $p['route'], 'title' => $p['title'], 'sessions' => $p['sessions']])->values()->all(),
        ];
    }

    /**
     * Each ebook: downloads in the period, and how the leads they became did.
     *
     * @return list<array<string, mixed>>
     */
    private function guides(ReportingPeriod $period): array
    {
        $out = [];
        foreach (EbookController::TYPES as [, $resource, $label]) {
            $downloads = DB::table('legacy_'.$resource)
                ->where('legacy_created_at', '>=', $period->start->format('Y-m-d H:i:s'))
                ->where('legacy_created_at', '<', $period->end->format('Y-m-d H:i:s'))->count();
            $leads = $this->leadsWithRevenue($this->linkedLeads($resource, $period)->pluck('crm_lead_id'));
            if ($downloads === 0 && $leads->isEmpty()) {
                continue;
            }
            $out[] = ['key' => $resource, 'title' => $label, 'downloads' => $downloads] + $this->quality($leads);
        }

        return collect($out)->sortByDesc(fn ($g) => [$g['revenueGbp'], $g['leads'], $g['downloads']])->values()->all();
    }

    /**
     * Events: seats booked in the period per event, and how those people did.
     *
     * @return list<array<string, mixed>>
     */
    private function events(ReportingPeriod $period): array
    {
        $seats = DB::table('legacy_seats')
            ->where('legacy_created_at', '>=', $period->start->format('Y-m-d H:i:s'))
            ->where('legacy_created_at', '<', $period->end->format('Y-m-d H:i:s'))
            ->whereNotNull('event_id')
            ->groupBy('event_id')->selectRaw('event_id, COUNT(*) AS n')->pluck('n', 'event_id');
        if ($seats->isEmpty()) {
            return [];
        }
        $leadsByEvent = $this->linkedLeads('seats', $period, extra: 'event_id')->groupBy('extra');
        $events = DB::table('legacy_events')->whereIn('legacy_id', $seats->keys())->get(['legacy_id', 'title', 'event_date'])->keyBy('legacy_id');

        return $seats->map(function ($n, $eventId) use ($leadsByEvent, $events) {
            $event = $events->get($eventId);

            return [
                'key' => 'event-'.$eventId,
                'title' => $event->title ?? 'Event '.$eventId,
                'date' => $event?->event_date ? substr((string) $event->event_date, 0, 10) : null,
                'seats' => (int) $n,
            ] + $this->quality($this->leadsWithRevenue($leadsByEvent->get($eventId, collect())->pluck('crm_lead_id')));
        })->sortByDesc(fn ($e) => [$e['revenueGbp'], $e['leads'], $e['seats']])->values()->take(10)->all();
    }

    /**
     * Social posts with a tracked link, credited as on the social pages
     * (same utm_campaign, and utm_content when the post's link has one; a
     * campaign tag several posts share is not credited to any of them).
     * Leads are those of the period that came through the post's link.
     *
     * @return list<array<string, mixed>>
     */
    private function socialPosts(ReportingPeriod $period, Collection $cohort): array
    {
        $posts = SocialPost::query()->with('account:id,platform,name,handle')
            ->whereHas('account', fn ($q) => $q->where('tracked', true))
            ->whereNotNull('utm_campaign')->where('utm_campaign', '!=', '')
            ->where('published_at', '<', $period->end)
            ->where('published_at', '>=', $period->start->subDays(90))
            ->get(['id', 'social_account_id', 'url', 'title', 'utm_campaign', 'utm_content', 'published_at']);
        if ($posts->isEmpty()) {
            return [];
        }
        $shared = SocialPost::query()->whereHas('account', fn ($q) => $q->where('tracked', true))
            ->whereNotNull('utm_campaign')->whereNull('utm_content')
            ->join('social_accounts as a', 'a.id', '=', 'social_posts.social_account_id')
            ->selectRaw('a.platform AS platform, LOWER(utm_campaign) AS c, COUNT(*) AS n')->groupBy('a.platform', 'c')->get()
            ->filter(fn ($r) => (int) $r->n > 1)->map(fn ($r) => $r->platform.'|'.$r->c)->flip();

        $website = $cohort->filter(fn ($l) => filled(($l->meta['web_visit'] ?? [])['utm_campaign'] ?? null));
        $sessions = DB::table('web_sessions')
            ->where('started_at', '>=', $period->start->format('Y-m-d H:i:s'))->where('started_at', '<', $period->end->format('Y-m-d H:i:s'))
            ->whereNotNull('utm_campaign')->where('utm_campaign', '!=', '')
            ->selectRaw('LOWER(utm_campaign) AS c, LOWER(COALESCE(utm_content, \'\')) AS t, COUNT(*) AS n')->groupBy('c', 't')->get();

        return $posts->map(function (SocialPost $post) use ($shared, $website, $sessions) {
            $platform = (string) $post->account?->platform;
            $campaign = strtolower((string) $post->utm_campaign);
            $content = $post->utm_content ? strtolower((string) $post->utm_content) : null;
            if ($content === null && $shared->has($platform.'|'.$campaign)) {
                return null;
            }
            $visits = (int) $sessions->filter(fn ($r) => $r->c === $campaign && ($content === null || $r->t === $content))->sum('n');
            $leads = $website->filter(fn ($l) => strtolower((string) $l->meta['web_visit']['utm_campaign']) === $campaign
                && ($content === null || strtolower((string) (($l->meta['web_visit'] ?? [])['utm_content'] ?? '')) === $content));
            if ($visits === 0 && $leads->isEmpty()) {
                return null;
            }

            return [
                'key' => 'post-'.$post->id,
                'title' => trim((string) $post->title) !== '' ? mb_strimwidth(trim((string) $post->title), 0, 90, '…') : 'Post of '.$post->published_at?->format('j M Y'),
                'platform' => $platform,
                'account' => $post->account?->name ?: $post->account?->handle,
                'url' => $post->url,
                'publishedAt' => $post->published_at?->toDateString(),
                'visits' => $visits,
            ] + $this->quality($this->leadsWithRevenue($leads->pluck('id')));
        })->filter()->sortByDesc(fn ($p) => [$p['revenueGbp'], $p['leads'], $p['visits']])->values()->take(10)->all();
    }

    // ---------------------------------------------------------------------

    private function slice(CrmLead $lead): string
    {
        return $this->attribution->sliceFor($lead->source, $lead->capture_method, $lead->meta);
    }

    private function rate(int $a, int $b): ?float
    {
        return $b > 0 ? round($a / $b * 100, 1) : null;
    }

    /** @param  list<float>  $values */
    private static function median(array $values): float
    {
        sort($values);
        $n = count($values);
        $mid = intdiv($n, 2);

        return $n % 2 ? (float) $values[$mid] : ($values[$mid - 1] + $values[$mid]) / 2;
    }
}
