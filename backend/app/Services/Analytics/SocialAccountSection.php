<?php

namespace App\Services\Analytics;

use App\Models\Social\SocialAccount;
use App\Models\Social\SocialPost;
use App\Services\Analytics\AnalyticsData as D;
use App\Support\Reporting\ReportingPeriod;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/**
 * The "From your {platform} account" part of a split platform page, the same
 * for all six platforms. Only figures the platform reported are shown; a
 * figure it didn't report is "—", and a quiet account's zeros are explained.
 *
 * state: not_connected | connected | no_activity | reconnect
 */
class SocialAccountSection
{
    public function __construct(private readonly SocialAccountStats $stats) {}

    /** The provider whose Connect button adds this platform (meta, google, linkedin, x, tiktok). */
    public static function providerFor(string $platform): ?string
    {
        foreach ((array) config('social_accounts.providers') as $key => $cfg) {
            if (in_array($platform, (array) ($cfg['platforms'] ?? []), true)) {
                return (string) $key;
            }
        }

        return null;
    }

    /** True when the split layout is switched on (Settings → Social account analytics). */
    public static function split(): bool
    {
        return (bool) config('social_accounts.split_layout', true);
    }

    /**
     * @param  array<string, mixed>  $acc  SocialAccountStats::totals() for the period
     * @param  array<string, mixed>|null  $accPrev  the previous period's totals
     * @return array<string, mixed>
     */
    public function build(string $platform, Collection $accounts, array $acc, ?array $accPrev, ReportingPeriod $period): array
    {
        $label = (string) config("analytics.platforms.{$platform}.label", ucfirst($platform));
        $viewsLabel = (string) config("social_accounts.views_label.{$platform}", 'Views');
        $byPosts = config("social_accounts.counting.{$platform}") === 'posts';
        $followersLabel = $platform === 'youtube' ? 'Subscribers' : 'Followers';
        $connected = $accounts->isNotEmpty();
        $lastPostAt = $connected ? $this->lastPostAt($accounts) : null;

        $state = match (true) {
            ! $connected => 'not_connected',
            $accounts->contains(fn (SocialAccount $a) => $a->status !== SocialAccount::CONNECTED) => 'reconnect',
            $this->quiet($acc) && $accounts->contains(fn (SocialAccount $a) => $a->last_synced_at !== null) => 'no_activity',
            default => 'connected',
        };

        $note = match ($state) {
            'reconnect' => "{$label} stopped sharing figures with P23 (the sign-in expired or was removed). Reconnect it in Settings → Social accounts; figures shown are from the last sync.",
            'no_activity' => ($lastPostAt ? 'No posts since '.$lastPostAt->format('j M Y') : 'No posts in this period')
                .": {$label} reports 0 ".strtolower($viewsLabel).'. These are true zeros, not a sync problem. Is this the right account?',
            default => null,
        };

        return [
            'state' => $state,
            'platform' => $platform,
            'platformName' => $label,
            'provider' => self::providerFor($platform),
            'title' => "From your {$label} account",
            'subtitle' => $connected
                ? ($byPosts
                    ? "Figures {$label} reports on posts published in this period."
                    : "Figures {$label} reports for this period.")
                : "Connect P23's {$label} account once and everyone in the workspace sees these figures.",
            'accounts' => SocialAccountStats::accountsMeta($accounts),
            'cards' => $connected ? $this->cards($platform, $acc, $accPrev, $period, $viewsLabel, $followersLabel, $byPosts, $label) : $this->lockedCards($platform, $viewsLabel, $followersLabel),
            'lastPostAt' => $lastPostAt?->toIso8601String(),
            'note' => $note,
            'unlocks' => $this->unlocks($platform, $viewsLabel, $followersLabel),
        ];
    }

    /** Status of every platform, for the overview Social tab. @return list<array<string, mixed>> */
    public function statuses(ReportingPeriod $period): array
    {
        return collect((array) config('analytics.platforms'))->map(function (array $cfg, string $platform) use ($period) {
            $accounts = $this->stats->accounts($platform);
            $section = $this->build($platform, $accounts, $this->stats->totals($platform, $period->start, $period->end), null, $period);

            return [
                'platform' => $platform,
                'platformName' => (string) $cfg['label'],
                'state' => $section['state'],
                'provider' => $section['provider'],
                'accounts' => collect($section['accounts'])->pluck('name')->filter()->values()->all(),
            ];
        })->values()->all();
    }

    /** @param array<string, mixed> $acc */
    private function quiet(array $acc): bool
    {
        return ($acc['posts'] ?? 0) === 0 && (($acc['views'] ?? null) === null || (float) $acc['views'] <= 0);
    }

    private function lastPostAt(Collection $accounts): ?CarbonImmutable
    {
        $at = SocialPost::query()->whereIn('social_account_id', $accounts->pluck('id'))->max('published_at');

        return $at ? CarbonImmutable::parse($at, 'UTC') : null;
    }

    /**
     * @param  array<string, mixed>  $acc
     * @param  array<string, mixed>|null  $accPrev
     * @return list<array<string, mixed>>
     */
    private function cards(string $platform, array $acc, ?array $accPrev, ReportingPeriod $period, string $viewsLabel, string $followersLabel, bool $byPosts, string $label): array
    {
        $source = $byPosts ? 'on posts published in this period' : 'reported by '.$label;
        $engagement = SocialAccountStats::engagementCard('Engagement rate', $acc, $accPrev, $period, $viewsLabel);
        $gain = $acc['followerGain'];

        $cards = [
            [
                'key' => 'followers', 'label' => $followersLabel,
                'valueFormatted' => $acc['followers'] !== null ? D::num($acc['followers']) : '—',
                'subValue' => $acc['followers'] === null ? 'not reported yet'
                    : ($gain === null ? 'change not reported yet' : ($gain >= 0 ? '+' : '−').D::num(abs($gain)).' in this period'),
                'deltaPct' => null,
            ],
            [
                'key' => 'views', 'label' => $viewsLabel,
                'valueFormatted' => $acc['views'] !== null ? D::num($acc['views']) : '—',
                'subValue' => $acc['views'] !== null ? $source : 'not reported',
                'deltaPct' => $acc['views'] !== null && $accPrev && $accPrev['views'] !== null ? D::delta($period, $acc['views'], $accPrev['views']) : null,
            ],
            ['key' => 'engagement'] + $engagement,
            [
                'key' => 'posts', 'label' => 'Posts',
                'valueFormatted' => D::num($acc['posts']),
                'subValue' => 'published in this period',
                'deltaPct' => null,
            ],
        ];

        if ($platform === 'youtube') {
            $cards[] = [
                'key' => 'watch_time', 'label' => 'Watch time',
                'valueFormatted' => $acc['watchMinutes'] !== null ? D::num($acc['watchMinutes'] / 60).' hrs' : '—',
                'subValue' => $acc['watchMinutes'] !== null ? 'reported by YouTube' : 'not reported',
                'deltaPct' => null,
            ];
        }
        if (in_array($platform, ['instagram', 'linkedin'], true)) {
            $cards[] = [
                'key' => 'link_clicks', 'label' => 'Link clicks',
                'valueFormatted' => $acc['linkClicks'] !== null ? D::num($acc['linkClicks']) : '—',
                'subValue' => $acc['linkClicks'] !== null ? 'reported by '.$label : 'not reported',
                'deltaPct' => null,
            ];
        }

        return $cards;
    }

    /** @return list<array<string, mixed>> */
    private function lockedCards(string $platform, string $viewsLabel, string $followersLabel): array
    {
        $keys = [['followers', $followersLabel], ['views', $viewsLabel], ['engagement', 'Engagement rate'], ['posts', 'Posts']];
        if ($platform === 'youtube') {
            $keys[] = ['watch_time', 'Watch time'];
        }
        if (in_array($platform, ['instagram', 'linkedin'], true)) {
            $keys[] = ['link_clicks', 'Link clicks'];
        }

        return array_map(fn (array $k) => ['key' => $k[0], 'label' => $k[1], 'valueFormatted' => '—', 'subValue' => 'connect to see', 'deltaPct' => null], $keys);
    }

    /** @return list<string> */
    private function unlocks(string $platform, string $viewsLabel, string $followersLabel): array
    {
        $days = (int) config('social_accounts.initial_days', 90);
        $list = [
            "{$followersLabel} and their growth",
            strtolower($viewsLabel) === 'views' ? 'Views' : $viewsLabel,
            'Engagement rate',
            'Your posts ranked by engagement',
            'Which posts brought website visits, leads and their stated budget (tracked links)',
            "{$days} days of history on day one",
        ];
        if ($platform === 'youtube') {
            array_splice($list, 2, 0, ['Watch time']);
        }
        if (in_array($platform, ['instagram', 'linkedin'], true)) {
            array_splice($list, 2, 0, ['Link clicks']);
        }

        return $list;
    }
}
