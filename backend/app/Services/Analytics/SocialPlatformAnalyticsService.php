<?php

namespace App\Services\Analytics;

use App\Models\User;
use App\Services\Analytics\AnalyticsData as D;
use App\Support\Reporting\AnalyticsMetricDefinitions;
use Carbon\CarbonImmutable;

/**
 * One social platform's page (/analytics?platform=linkedin…; contract:
 * SocialPlatformAnalyticsSnapshot). Website visits and leads from the
 * platform are always measured; account figures (followers, impressions,
 * engagement) come only from a connected account and show "—" until then.
 */
class SocialPlatformAnalyticsService
{
    public function __construct(
        private readonly D $data,
        private readonly SocialAnalyticsService $social,
        private readonly SocialAccountStats $stats,
        private readonly SocialAccountSection $section,
        private readonly SocialPostAttribution $attribution,
        private readonly SocialContentInsights $insights,
    ) {}

    /** @return array<string, mixed> */
    public function build(User $user, string $platform, string $range, ?CarbonImmutable $cutoff = null): array
    {
        $cfg = (array) config("analytics.platforms.{$platform}");
        $label = (string) $cfg['label'];
        $period = $this->data->period($range, $cutoff);
        $sessions = SocialAnalyticsService::socialSessions($this->data->sessions($period->start, $period->end), $platform);
        $prev = SocialAnalyticsService::socialSessions($this->data->sessions($period->previousStart, $period->previousEnd), $platform);
        $t = $this->data->totals($sessions);
        $p = $this->data->totals($prev);
        $allSocial = SocialAnalyticsService::socialSessions($this->data->sessions($period->start, $period->end))->count();

        $leadsAll = $this->data->leads($user);
        $leads = $this->social->socialLeads($this->data->between($leadsAll, $period->start, $period->end))
            ->filter(fn ($l) => $l->social['platform'] === $platform)->values();
        $prevLeads = $this->social->socialLeads($this->data->between($leadsAll, $period->previousStart, $period->previousEnd))
            ->filter(fn ($l) => $l->social['platform'] === $platform)->values();
        $visitLeads = $leads->filter(fn ($l) => $l->social['via'] === 'visit')->values();
        $pipeline = $this->data->pipeline($leads);
        $lastSync = $this->data->lastSyncedAt();
        $connect = 'not connected';

        // P23's own account(s) on this platform, when connected.
        $accounts = $this->stats->accounts($platform);
        $connected = $accounts->isNotEmpty();
        $acc = $this->stats->totals($platform, $period->start, $period->end);
        $accPrev = $period->hasPrevious() ? $this->stats->totals($platform, $period->previousStart, $period->previousEnd) : null;
        $viewsLabel = (string) config("social_accounts.views_label.{$platform}", 'Views');
        $counting = (string) config("social_accounts.counting.{$platform}", 'daily');
        $reconnect = $accounts->contains(fn ($a) => $a->status !== 'connected');
        $posts = $connected ? $this->stats->topPosts($platform, $period->start, $period->end, 5) : collect();
        $split = SocialAccountSection::split();
        $account = $this->section->build($platform, $accounts, $acc, $accPrev, $period);
        $accountFunnel = $connected && $acc['views'] !== null ? [
            ["{$viewsLabel} on {$label}", (int) round($acc['views']), $counting === 'posts' ? 'On posts published in the period' : 'Reported by '.$label],
            ['Engagements', (int) round($acc['engagements'] ?? 0), 'Reactions, comments, shares, saves'.($platform === 'linkedin' ? ' and clicks' : '')],
        ] : [];

        return [
            'platform' => $platform,
            'range' => $range,
            'platformName' => $label,
            'apiSource' => 'Website '.lcfirst(D::syncedLabel($lastSync)).' · '.($connected
                ? $label.' account '.lcfirst(D::syncedLabel($acc['lastSyncedAt'])).($reconnect ? ' · reconnect needed in Settings' : '')
                : $label.' account not connected'),
            'eyebrow' => "P23 {$label} Intelligence",
            'title' => "{$label} Performance & Attribution",
            'subtitle' => $connected
                ? "{$label} account figures, and the website visits and leads it brought."
                : "Website visits and leads from {$label}. Account figures appear once it is connected.",
            'hero' => [
                'label' => "Website Visits from {$label}",
                'primaryValue' => $t['sessions'],
                'primaryFormatted' => D::num($t['sessions']),
                'secondaryBadge' => D::num($t['visitors']).' visitors',
                'deltaPct' => D::delta($period, $t['sessions'], $p['sessions']),
                'subtext' => D::pct(D::rate($t['sessions'], $allSocial)).' of all social visits · '.D::pct(D::rate($t['engaged'], $t['sessions'])).' engaged · bounce '.D::pct(D::rate($t['bounces'], $t['sessions']))
                    .($connected && $acc['linkClicks'] !== null ? ' · '.D::num($acc['linkClicks']).' link clicks reported by '.$label : ''),
            ],
            'bar1' => [
                'label' => "Stated Budget from {$label} Leads",
                'valueFormatted' => D::gbp($pipeline),
                'subtext' => D::num($leads->count()).' '.($leads->count() === 1 ? 'lead' : 'leads').' · '.D::num($visitLeads->count()).' via a visit, '
                    .D::num($leads->count() - $visitLeads->count()).' self-reported or Social Listening',
                'deltaPct' => D::delta($period, $pipeline, $this->data->pipeline($prevLeads)),
            ],
            'bar2Left' => $connected
                ? SocialAccountStats::engagementCard('Engagement Rate', $acc, $accPrev, $period, $viewsLabel)
                : ['label' => 'Engagement Rate', 'valueFormatted' => '—', 'subValue' => $connect, 'deltaPct' => null],
            'bar2Right' => [
                'label' => $platform === 'youtube' ? 'Subscribers' : 'Followers',
                'valueFormatted' => $connected && $acc['followers'] !== null ? D::num($acc['followers']) : '—',
                'subValue' => ! $connected ? $connect : ($acc['followerGain'] === null ? 'change not reported yet'
                    : ($acc['followerGain'] >= 0 ? '+' : '−').D::num(abs($acc['followerGain'])).' in this period'),
            ],
            'barChart' => [
                'title' => "Visits from {$label} Over Time",
                'primaryMetricLabel' => 'Visits',
                'secondaryMetricLabel' => 'Engaged (%)',
                'items' => $this->timeBars($sessions, $period->start, $period->end, $visitLeads, (string) $cfg['color'], $range),
            ],
            'donut' => $this->social->landingDonut($sessions, $t['sessions'], "Where {$label} Visitors Landed", "{$label} visits by the website page they arrived on"),
            'funnel' => [
                'title' => "{$label} → Lead Funnel",
                'subtitle' => $accountFunnel ? "{$viewsLabel} → Engagements → Visits → Leads" : 'Visits → Engaged → High intent → Leads',
                'stages' => $this->social->funnelStages([
                    ...$accountFunnel,
                    ["Website Visits from {$label}", $t['sessions'], 'Sessions sent by '.$label],
                    ['Engaged Visits', $t['engaged'], '2+ pages, or 30+ seconds measured'],
                    ['Engaged on a High-Intent Page', $t['engagedHighIntent'], 'Services, market entry, playbooks, membership & contact'],
                    ['Leads from these Visits', $visitLeads->count(), D::gbp($this->data->pipeline($visitLeads)).' stated budget'],
                ]),
            ],
            // Split layout: website links stay with the website figures; posts go with the account.
            'topPosts' => ! $split && $posts->isNotEmpty() ? $this->topPosts($posts, $label, $viewsLabel) : $this->topLinks($sessions, $visitLeads, $label, $platform, $connected, $split),
            'account' => $account + [
                'topPosts' => $this->topPosts($posts, $label, $viewsLabel, $this->attribution->forPosts($platform, $posts, $sessions, $visitLeads)),
                'linkBuilder' => [
                    'utmSource' => (string) (((array) ($cfg['utm'] ?? []))[0] ?? $platform),
                    'perPost' => ! in_array($platform, SocialPostAttribution::NO_POST_LINKS, true),
                    'siteUrl' => 'https://'.((array) config('analytics.own_hosts'))[0].'/',
                ],
                'insights' => $connected ? $this->insights->build($accounts, $label) : null,
                'taggedVisits' => $connected && in_array($platform, SocialPostAttribution::NO_POST_LINKS, true)
                    ? $this->taggedVisitsCard($this->attribution->taggedVisits($sessions, $visitLeads), $label) : null,
            ],
            'table' => $this->table($sessions, $visitLeads, $platform),
            'meta' => [
                'generatedAt' => CarbonImmutable::now('UTC')->toIso8601String(),
                'period' => ['start' => $period->start->toIso8601String(), 'end' => $period->end->toIso8601String(), 'label' => $period->description()],
                'lastSyncedAt' => $lastSync?->toIso8601String(),
                'syncedLabel' => D::syncedLabel($lastSync),
                'connected' => $connected,
                'accounts' => SocialAccountStats::accountsMeta($accounts),
                'layout' => $split ? 'split' : 'classic',
            ],
            'definitions' => AnalyticsMetricDefinitions::platform($label, $connected, $counting, $viewsLabel),
        ];
    }

    /** Seven equal slices of the window. @return list<array<string, mixed>> */
    private function timeBars($sessions, CarbonImmutable $start, CarbonImmutable $end, $visitLeads, string $color, string $range): array
    {
        $span = max(1, $end->getTimestamp() - $start->getTimestamp());
        $items = [];
        for ($i = 0; $i < 7; $i++) {
            $from = $start->addSeconds((int) floor($i * $span / 7));
            $to = $i === 6 ? $end : $start->addSeconds((int) floor(($i + 1) * $span / 7));
            $slice = (clone $sessions)->where('started_at', '>=', $from->format('Y-m-d H:i:s'))->where('started_at', '<', $to->format('Y-m-d H:i:s'));
            $t = $this->data->totals($slice);
            $leads = $visitLeads->filter(fn ($l) => $l->acquired_at->gte($from) && $l->acquired_at->lt($to))->count();
            $rate = D::rate($t['engaged'], $t['sessions']);
            $items[] = [
                'id' => 'tb-'.$i,
                'label' => $range === '7d' ? $from->format('D') : ($span > 200 * 86400 ? $from->format('M y') : $from->format('j M')),
                'primaryValue' => $t['sessions'],
                'secondaryRate' => $rate,
                'secondaryLabel' => D::pct($rate).' engaged',
                'detailText' => D::num($leads).' '.($leads === 1 ? 'lead' : 'leads').' · '.$from->format('j M').' – '.$to->subSecond()->format('j M Y'),
                'color' => $color,
            ];
        }

        return $items;
    }

    /** @return array<string, mixed> */
    private function topLinks($sessions, $visitLeads, string $label, string $platform, bool $connected = false, bool $split = false): array
    {
        $rows = $this->social->campaigns($sessions);

        return [
            'title' => "Top {$label} Links",
            'subtitle' => 'Tagged links and untagged visits, by website visits'.($split ? '' : ' · '.($connected ? 'no posts published in this period' : 'posts appear once the account is connected')),
            'items' => $rows->take(5)->values()->map(function ($r, $i) use ($visitLeads, $platform) {
                $leads = $this->social->campaignLeads($visitLeads, $platform, $r->tag)->count();

                return [
                    'id' => 'tl-'.$i,
                    'title' => $r->tag ?? 'Untagged links & profile',
                    'meta' => $r->tag !== null ? 'Tagged link'.($r->medium ? ' · '.$r->medium : '') : 'Visits without a campaign tag',
                    'primaryMetric' => D::num($r->sessions).' visits',
                    'secondaryMetric' => D::num($leads).' '.($leads === 1 ? 'lead' : 'leads'),
                ];
            })->all(),
        ];
    }

    /**
     * @param  array<int, array<string, mixed>>  $attribution  by post id (SocialPostAttribution::forPosts)
     * @return array<string, mixed>
     */
    private function topPosts($posts, string $label, string $viewsLabel, array $attribution = []): array
    {
        return [
            'title' => "Top {$label} Posts",
            'subtitle' => 'Published in this period, by engagements (lifetime figures from '.$label.')'
                .($attribution ? ', with the website visits and leads their tracked links brought in this period' : ''),
            'items' => $posts->values()->map(fn ($p, $i) => [
                'id' => 'tp-'.$i,
                'title' => $p->title ? mb_strimwidth($p->title, 0, 90, '…') : ($p->format ?: 'Post'),
                'meta' => trim(($p->format ?: 'Post').' · '.$p->published_at?->format('j M Y')),
                'primaryMetric' => isset($p->metrics['views']) ? D::num($p->metrics['views']).' '.strtolower($viewsLabel) : '— '.strtolower($viewsLabel),
                'secondaryMetric' => D::num($p->metrics['engagements'] ?? 0).' engagements',
                'url' => $p->url,
            ] + (isset($attribution[$p->id]) ? ['attribution' => [
                'status' => $attribution[$p->id]['status'],
                'visits' => $attribution[$p->id]['visits'],
                'leads' => $attribution[$p->id]['leads'],
                'pipelineFormatted' => D::gbp($attribution[$p->id]['pipeline']),
                'label' => $attribution[$p->id]['label'],
            ]] : []))->all(),
        ];
    }

    /**
     * Instagram and TikTok: visits from their tagged links (bio, stories), credited to the account.
     *
     * @param  array{visits: int, leads: int, pipeline: float}  $t
     * @return array<string, mixed>
     */
    private function taggedVisitsCard(array $t, string $label): array
    {
        return [
            'label' => 'Visits from tagged links',
            'valueFormatted' => D::num($t['visits']),
            'subValue' => D::num($t['leads']).' '.($t['leads'] === 1 ? 'lead' : 'leads').($t['pipeline'] > 0 ? ' · '.D::gbp($t['pipeline']).' stated budget' : '')
                ." · {$label} posts can't carry links, so tagged bio and story links are credited to the account",
        ];
    }

    /** @return array<string, mixed> */
    private function table($sessions, $visitLeads, string $platform): array
    {
        // Tagged links by campaign; untagged visits by the page they landed on.
        $tagged = $this->social->campaigns($sessions)->filter(fn ($r) => $r->tag !== null)->map(function ($r) use ($visitLeads, $platform) {
            $r->title = $r->tag;
            $r->type = 'Tagged link';
            $r->detail = ['kind' => 'campaign', 'key' => $platform.':'.$r->tag];
            $r->leads = $this->social->campaignLeads($visitLeads, $platform, $r->tag);

            return $r;
        });
        $untagged = (clone $sessions)->whereRaw("COALESCE(NULLIF(utm_campaign, ''), NULLIF(utm_source, '')) IS NULL")
            ->selectRaw('entry_route, COUNT(*) AS sessions, SUM(CASE WHEN engaged = 1 THEN 1 ELSE 0 END) AS engaged,
                SUM(CASE WHEN high_intent = 1 THEN 1 ELSE 0 END) AS high_intent, SUM(measured_seconds) AS seconds, SUM(measured_views) AS measured')
            ->groupBy('entry_route')->get()->map(function ($r) use ($visitLeads, $platform) {
                foreach (['sessions', 'engaged', 'high_intent', 'seconds', 'measured'] as $f) {
                    $r->{$f} = (int) $r->{$f};
                }
                $r->title = $this->data->pageTitle($r->entry_route);
                $r->type = 'Untagged · landing page';
                $r->detail = ['kind' => 'platform_landing', 'key' => $platform.':'.$r->entry_route];
                $r->leads = $visitLeads->filter(fn ($l) => ! (($l->visit['utm_campaign'] ?? null) ?: ($l->visit['utm_source'] ?? null))
                    && ($l->visit['landing_route'] ?? null) === $r->entry_route);

                return $r;
            });

        $rows = $tagged->concat($untagged)->sortByDesc('sessions')->take(30)->values()->map(function ($r, $i) {
            $pipeline = $this->data->pipeline($r->leads);

            return [
                'id' => 'pt-'.$r->detail['kind'].'-'.$r->detail['key'],
                'detail' => $r->detail,
                'title' => (string) $r->title,
                'type' => $r->type,
                'col3' => D::num($r->sessions),
                'col4' => D::num($r->engaged),
                'col5' => $r->measured > 0 ? D::duration($r->seconds / $r->measured) : '—',
                'col6' => D::num($r->high_intent),
                'col7' => D::num($r->leads->count()),
                'col8' => D::pct(D::rate($r->leads->count(), $r->sessions)),
                'col9' => D::gbp($pipeline),
            ];
        });

        return [
            'title' => 'Links & Landing Pages',
            'subtitle' => 'Every tagged link and untagged landing page: visits, engagement and the leads they brought',
            'columns' => ['LINK / PAGE', 'TYPE', 'VISITS', 'ENGAGED', 'AVG. TIME', 'HIGH-INTENT', 'LEADS', 'CVR', 'STATED BUDGET'],
            'rows' => $rows->all(),
        ];
    }
}
