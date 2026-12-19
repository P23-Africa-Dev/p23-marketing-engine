<?php

namespace App\Services\Analytics;

use App\Models\User;
use App\Services\Analytics\AnalyticsData as D;
use App\Support\Reporting\AnalyticsMetricDefinitions;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Social media tab of /analytics (contract: ChannelAnalyticsSnapshot).
 *
 * Measured today: website sessions that came from social media (UTM tags or
 * a social referrer), and CRM leads from social (SocialLeads). Account
 * figures (impressions, reach, engagements, formats) need P23's own accounts
 * connected (phase 2); until then those cards say so and show no number.
 */
class SocialAnalyticsService
{
    public function __construct(
        private readonly D $data,
        private readonly SocialLeads $social,
        private readonly SocialAccountStats $stats,
        private readonly SocialAccountSection $section,
    ) {}

    /** Sessions from any social platform (organic or paid). */
    public static function socialSessions(Builder $sessions, ?string $platform = null): Builder
    {
        return (clone $sessions)->whereNotNull('platform')->when($platform, fn ($q) => $q->where('platform', $platform));
    }

    /** @return array<string, mixed> */
    public function build(User $user, string $range, ?CarbonImmutable $cutoff = null): array
    {
        $period = $this->data->period($range, $cutoff);
        $all = $this->data->sessions($period->start, $period->end);
        $sessions = self::socialSessions($all);
        $prevSessions = self::socialSessions($this->data->sessions($period->previousStart, $period->previousEnd));
        $t = $this->data->totals($sessions);
        $p = $this->data->totals($prevSessions);
        $siteSessions = (clone $all)->count();

        $leads = $this->socialLeads($this->data->between($this->data->leads($user), $period->start, $period->end));
        $prevLeads = $this->socialLeads($this->data->between($this->data->leads($user), $period->previousStart, $period->previousEnd));
        $visitLeads = $leads->filter(fn ($l) => $l->social['via'] === 'visit');
        $pipeline = $this->data->pipeline($leads);
        $lastSync = $this->data->lastSyncedAt();

        // P23's own connected accounts (any platform).
        $accounts = $this->stats->accounts();
        $connected = $accounts->isNotEmpty();
        $platforms = $accounts->pluck('platform')->unique()->values()->all();
        $acc = $this->stats->totals($platforms, $period->start, $period->end);
        $accPrev = $period->hasPrevious() ? $this->stats->totals($platforms, $period->previousStart, $period->previousEnd) : null;
        $formats = $connected ? $this->stats->engagementsByFormat($platforms, $period->start, $period->end) : [];
        $names = implode(', ', array_map(fn ($k) => (string) config("analytics.platforms.{$k}.label", $k), $platforms));
        $accountFunnel = $connected && $acc['views'] !== null ? [
            ['Views on Connected Accounts', (int) round($acc['views']), $names],
            ['Engagements', (int) round($acc['engagements'] ?? 0), 'Reactions, comments, shares, saves'],
        ] : [];

        return [
            'channel' => 'social',
            'range' => $range,
            'eyebrow' => 'P23 Social Intelligence',
            'title' => 'Social Media Performance & Attribution',
            'subtitle' => 'Website visits and leads from LinkedIn, X, Instagram, YouTube, TikTok and Facebook.',
            'hero' => [
                'label' => 'Website Visits from Social',
                'primaryValue' => $t['sessions'],
                'primaryFormatted' => D::num($t['sessions']),
                'secondaryBadge' => D::num($t['visitors']).' visitors',
                'deltaPct' => D::delta($period, $t['sessions'], $p['sessions']),
                'subtext' => D::pct(D::rate($t['sessions'], $siteSessions)).' of all website sessions · '
                    .D::pct(D::rate($t['engaged'], $t['sessions'])).' engaged · '.($connected
                        ? ($acc['views'] !== null ? D::num($acc['views']).' views on '.count($platforms).' connected '.(count($platforms) === 1 ? 'platform' : 'platforms') : 'connected accounts have no views for this period yet')
                        : 'account views appear once accounts are connected'),
                'simulateLabel' => 'Refresh data',
                'secondaryCtaLabel' => 'Open Social Listening',
                'secondaryCtaHref' => '/social-listening',
            ],
            'bar1' => [
                'label' => 'Stated Budget from Social Leads',
                'valueFormatted' => D::gbp($pipeline),
                'subtext' => 'from '.D::num($leads->count()).' '.($leads->count() === 1 ? 'lead' : 'leads').' · '
                    .D::num($visitLeads->count()).' via a visit, '
                    .D::num($leads->where('social.via', 'self_reported')->count()).' self-reported, '
                    .D::num($leads->where('social.via', 'social_listening')->count()).' Social Listening',
                'deltaPct' => D::delta($period, $pipeline, $this->data->pipeline($prevLeads)),
            ],
            'bar2Left' => $connected
                ? SocialAccountStats::engagementCard('Avg. Engagement Rate', $acc, $accPrev, $period, 'Views')
                : ['label' => 'Avg. Engagement Rate', 'valueFormatted' => '—', 'subValue' => 'not connected', 'deltaPct' => null],
            'bar2Right' => [
                'label' => 'Engaged Social Visits',
                'valueFormatted' => D::num($t['engaged']),
                'subValue' => D::pct(D::rate($t['engaged'], $t['sessions'])).' of social visits',
            ],
            'barChart' => [
                'title' => 'Platform Performance',
                'primaryMetricLabel' => 'Website Visits',
                'secondaryMetricLabel' => 'Visit → Lead (%)',
                'items' => $this->platformBars($sessions, $visitLeads),
            ],
            'donut' => $formats !== [] ? $this->formatDonut($formats) : $this->landingDonut($sessions, $t['sessions']),
            'funnel' => [
                'title' => 'Social → Lead Funnel',
                'subtitle' => $accountFunnel ? 'Views → Engagements → Visits → Leads' : 'Visits → Engaged → High intent → Leads',
                'stages' => $this->funnelStages([
                    ...$accountFunnel,
                    ['Website Visits from Social', $t['sessions'], 'Sessions sent by a social platform'],
                    ['Engaged Visits', $t['engaged'], '2+ pages, or 30+ seconds measured'],
                    ['Engaged on a High-Intent Page', $t['engagedHighIntent'], 'Services, market entry, playbooks, membership & contact'],
                    ['Leads from Social Visits', $visitLeads->count(), D::gbp($this->data->pipeline($visitLeads)).' stated budget'],
                ]),
            ],
            'trackedAssets' => $this->campaignAssets($sessions, $visitLeads),
            'reportTable' => $this->reportTable($sessions, $visitLeads),
            'meta' => [
                'generatedAt' => CarbonImmutable::now('UTC')->toIso8601String(),
                'period' => ['start' => $period->start->toIso8601String(), 'end' => $period->end->toIso8601String(), 'label' => $period->description()],
                'lastSyncedAt' => $lastSync?->toIso8601String(),
                'syncedLabel' => D::syncedLabel($lastSync),
                'connectedAccounts' => SocialAccountStats::accountsMeta($accounts),
                'layout' => SocialAccountSection::split() ? 'split' : 'classic',
                // Website leads whose form could not be matched to a visit: on no social row.
                'unmatchedLeads' => $this->data->between($this->data->leads($user), $period->start, $period->end)
                    ->filter(fn ($l) => $this->data->isWebsiteLead($l) && ($l->visit['matched_by'] ?? 'none') === 'none')->count(),
            ],
            'definitions' => AnalyticsMetricDefinitions::social($connected, $formats !== []),
        ];
    }

    /** Engagements on posts published in the period, by format (connected accounts). @param array<string, float> $formats */
    private function formatDonut(array $formats): array
    {
        $colors = ['#a855f7', '#2ae9c9', '#38bdf8', '#fbbf24', '#94a3b8'];
        $values = array_slice($formats, 0, 4, true);
        if (($rest = array_sum(array_slice($formats, 4))) > 0) {
            $values['__other'] = $rest;
        }
        $shares = D::shares($values);
        $segments = [];
        $i = 0;
        foreach ($values as $format => $count) {
            $segments[] = [
                'id' => 'fmt-'.Str::slug($format),
                'name' => $format === '__other' ? 'Other formats' : $format,
                'percentage' => $shares[$format],
                'count' => (int) round($count),
                'color' => $colors[$i++ % count($colors)],
                'highlightMetric' => D::num($count).' engagements',
            ];
        }

        return [
            'title' => 'Engagement by Post Format',
            'subtitle' => 'Engagements on posts published in this period, connected accounts',
            'centerLabel' => 'Engagements',
            'totalFormatted' => D::num(array_sum($formats)),
            'segments' => $segments,
        ];
    }

    /** Leads with a social origin, each given ->social = {platform, via}. */
    public function socialLeads(Collection $leads): Collection
    {
        return $leads->map(function ($l) {
            $l->social = $this->social->of($l);

            return $l;
        })->filter(fn ($l) => $l->social !== null)->values();
    }

    /** @param list<array{0: string, 1: int, 2: string}> $stages */
    public function funnelStages(array $stages): array
    {
        $first = $stages[0][1] ?? 0;

        return array_map(fn ($s, $i) => [
            'id' => 'sf-'.($i + 1),
            'stage' => $s[0],
            'count' => $s[1],
            'percentage' => $i === 0 ? ($first > 0 ? 100 : 0) : D::rate($s[1], $first),
            'note' => $s[2],
        ], $stages, array_keys($stages));
    }

    /** @return list<array<string, mixed>> */
    private function platformBars(Builder $sessions, Collection $visitLeads): array
    {
        $counts = (clone $sessions)->selectRaw('platform, COUNT(*) AS c')->groupBy('platform')->pluck('c', 'platform');

        return collect((array) config('analytics.platforms'))->map(function ($cfg, $key) use ($counts, $visitLeads) {
            $visits = (int) ($counts[$key] ?? 0);
            $leads = $visitLeads->filter(fn ($l) => $l->social['platform'] === $key);
            $rate = D::rate($leads->count(), $visits);
            $pipeline = $this->data->pipeline($leads);

            return [
                'id' => 'pl-'.$key,
                'label' => $cfg['label'],
                'primaryValue' => $visits,
                'secondaryRate' => $rate,
                'secondaryLabel' => D::pct($rate).' to lead',
                'conversions' => $leads->count(),
                'revenueGbp' => round($pipeline, 2),
                'revenueFormatted' => D::gbp($pipeline),
                'color' => $cfg['color'],
            ];
        })->values()->all();
    }

    /** @return array<string, mixed> */
    public function landingDonut(Builder $sessions, int $total, string $title = 'Where Social Visitors Landed', string $subtitle = 'Social visits by the website page they arrived on'): array
    {
        $colors = ['#a855f7', '#2ae9c9', '#38bdf8', '#fbbf24', '#94a3b8'];
        $rows = (clone $sessions)->selectRaw('entry_route, COUNT(*) AS c')->groupBy('entry_route')->orderByDesc('c')->get();
        $values = [];
        foreach ($rows->take(4) as $r) {
            $values[(string) $r->entry_route] = (int) $r->c;
        }
        if (($rest = (int) $rows->slice(4)->sum('c')) > 0) {
            $values['__other'] = $rest;
        }
        $shares = D::shares($values);

        $segments = [];
        $i = 0;
        foreach ($values as $route => $count) {
            $segments[] = [
                'id' => 'land-'.($route === '__other' ? 'other' : $route),
                'name' => $route === '__other' ? 'Other pages' : $this->data->pageTitle($route),
                'percentage' => $shares[$route],
                'count' => $count,
                'color' => $colors[$i++ % count($colors)],
                'highlightMetric' => D::num($count).' visits',
            ];
        }

        return [
            'title' => $title,
            'subtitle' => $subtitle,
            'centerLabel' => 'Social Visits',
            'totalFormatted' => D::num($total),
            'segments' => $segments,
        ];
    }

    /** Sessions grouped by campaign tag: utm_campaign, else utm_source, else "untagged" per platform. */
    public function campaigns(Builder $sessions): Collection
    {
        // The tag is computed in a subquery first, so MySQL's strict GROUP BY accepts grouping by it.
        $tagged = (clone $sessions)->selectRaw("platform, COALESCE(NULLIF(utm_campaign, ''), NULLIF(utm_source, '')) AS tag, utm_medium, visitor_key,
            engaged, high_intent, measured_seconds, measured_views");

        return DB::query()->fromSub($tagged, 't')
            ->selectRaw('platform, tag, MAX(utm_medium) AS medium, COUNT(*) AS sessions, COUNT(DISTINCT visitor_key) AS visitors,
                SUM(CASE WHEN engaged = 1 THEN 1 ELSE 0 END) AS engaged, SUM(CASE WHEN high_intent = 1 THEN 1 ELSE 0 END) AS high_intent,
                SUM(measured_seconds) AS seconds, SUM(measured_views) AS measured')
            ->groupBy('platform', 'tag')
            ->orderByDesc('sessions')->get()
            ->map(function ($r) {
                foreach (['sessions', 'visitors', 'engaged', 'high_intent', 'seconds', 'measured'] as $f) {
                    $r->{$f} = (int) $r->{$f};
                }

                return $r;
            });
    }

    /** Leads whose matched visit carried this platform + tag. */
    public function campaignLeads(Collection $visitLeads, string $platform, ?string $tag): Collection
    {
        return $visitLeads->filter(function ($l) use ($platform, $tag) {
            $leadTag = ($l->visit['utm_campaign'] ?? null) ?: (($l->visit['utm_source'] ?? null) ?: null);

            return ($l->visit['platform'] ?? null) === $platform && $leadTag === $tag;
        });
    }

    /** @return array<string, mixed> */
    private function campaignAssets(Builder $sessions, Collection $visitLeads): array
    {
        $tagged = $this->campaigns($sessions)->filter(fn ($r) => $r->tag !== null);
        $items = $tagged->take(5)->map(function ($r) use ($visitLeads) {
            $leads = $this->campaignLeads($visitLeads, (string) $r->platform, $r->tag)->count();

            return [
                'id' => 'cmp-'.$r->platform.'-'.$r->tag,
                'label' => $r->tag,
                'target' => TrafficSourceClassifier::platformLabel($r->platform).($r->medium ? ' · '.$r->medium : ''),
                'tag' => TrafficSourceClassifier::platformLabel($r->platform),
                'clicks' => $r->sessions,
                'primaryLabel' => 'visits',
                'secondaryCount' => $r->visitors,
                'secondaryLabel' => 'visitors',
                'ctrPct' => D::rate($leads, $r->sessions),
                'rateLabel' => 'to lead',
            ];
        })->values();

        return [
            'title' => 'Tagged Social Links',
            'subtitle' => D::num($tagged->sum('sessions')).' visits from links with UTM tags',
            'items' => $items->all(),
        ];
    }

    /** @return array<string, mixed> */
    private function reportTable(Builder $sessions, Collection $visitLeads): array
    {
        $rows = $this->campaigns($sessions)->take(30)->values()->map(function ($r) use ($visitLeads) {
            $leads = $this->campaignLeads($visitLeads, (string) $r->platform, $r->tag);
            $pipeline = $this->data->pipeline($leads);

            return [
                'id' => 'sr-'.$r->platform.'-'.($r->tag ?? 'untagged'),
                'detail' => ['kind' => 'campaign', 'key' => $r->platform.':'.($r->tag ?? AnalyticsDetailsService::UNTAGGED)],
                'name' => $r->tag ?? 'Profile & untagged links',
                'nameDetail' => $r->tag !== null
                    ? 'Link tagged "'.$r->tag.'"'.($r->medium ? ' · medium '.$r->medium : '')
                    : 'Bio/profile link or shared posts, no tag',
                'group' => TrafficSourceClassifier::platformLabel($r->platform),
                'tag' => $r->tag !== null ? 'Tagged link' : 'Referral',
                'volume' => $r->sessions,
                'metricA' => D::num($r->engaged),
                'metricB' => $r->measured > 0 ? D::duration($r->seconds / $r->measured) : '—',
                'clicks' => $r->high_intent,
                'ratePct' => D::rate($leads->count(), $r->sessions),
                'leads' => $leads->count(),
                'revenueGbp' => round($pipeline, 2),
                'revenueFormatted' => D::gbp($pipeline),
            ];
        });
        $platforms = array_map(fn ($p) => $p['label'], (array) config('analytics.platforms'));

        return [
            'title' => 'Social Links & Attribution Breakdown',
            'subtitle' => 'Each platform and tagged link: visits, engagement on the website, and the leads it brought',
            'filterLabel' => 'Filter social reports by platform',
            'filterAllLabel' => 'All Platforms',
            'filterOptions' => array_values(array_merge(['All Platforms'], $platforms, ['Threads', 'WhatsApp', 'Pinterest', 'Reddit'])),
            'columns' => ['CAMPAIGN / LINK', 'PLATFORM', 'TYPE', 'VISITS', 'ENGAGED', 'AVG. TIME', 'HIGH-INTENT', 'LEADS', 'CVR', 'STATED BUDGET'],
            'rows' => $rows->all(),
        ];
    }
}
