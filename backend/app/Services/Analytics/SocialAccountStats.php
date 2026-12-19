<?php

namespace App\Services\Analytics;

use App\Models\Social\SocialAccount;
use App\Models\Social\SocialPost;
use App\Support\Reporting\ReportingPeriod;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Figures from P23's connected accounts for an analytics period.
 *
 * Platforms with daily reports (Facebook, Instagram, LinkedIn, YouTube) add up
 * their days in the period; X and TikTok only report per post, so their
 * period counts the posts published in it (config social_accounts.counting).
 * A figure the platform did not report stays null ("—"), never 0.
 */
class SocialAccountStats
{
    /** Tracked accounts (the ones counted in Analytics). @return Collection<int, SocialAccount> */
    public function accounts(?string $platform = null): Collection
    {
        return SocialAccount::query()->tracked()->with('connectedBy:id,name')
            ->when($platform, fn ($q) => $q->where('platform', $platform))->orderBy('platform')->get();
    }

    /**
     * @param  list<string>|string  $platforms
     * @return array{accounts: int, views: ?float, engagements: ?float, linkClicks: ?float, watchMinutes: ?float, followers: ?float, followerGain: ?float, posts: int, lastSyncedAt: ?CarbonImmutable}
     */
    public function totals(array|string $platforms, CarbonImmutable $start, CarbonImmutable $end): array
    {
        $accounts = SocialAccount::query()->tracked()->whereIn('platform', (array) $platforms)->get();
        $out = ['accounts' => $accounts->count(), 'views' => null, 'engagements' => null, 'linkClicks' => null, 'watchMinutes' => null,
            'followers' => null, 'followerGain' => null, 'posts' => 0, 'lastSyncedAt' => null];
        if ($accounts->isEmpty()) {
            return $out;
        }

        $add = function (string $key, $value) use (&$out) {
            if ($value !== null) {
                $out[$key] = ($out[$key] ?? 0) + (float) $value;
            }
        };

        foreach ($accounts as $a) {
            $daily = (config("social_accounts.counting.{$a->platform}") ?? 'daily') === 'daily';
            if ($daily) {
                $sums = DB::table('social_account_metrics')->where('social_account_id', $a->id)
                    ->whereBetween('date', [$start->toDateString(), $end->toDateString()])
                    ->whereIn('metric', ['views', 'engagements', 'link_clicks', 'watch_minutes', 'follower_gain'])
                    ->selectRaw('metric, SUM(value) AS total')->groupBy('metric')->pluck('total', 'metric');
                $add('views', $sums['views'] ?? null);
                $add('engagements', $sums['engagements'] ?? null);
                $add('linkClicks', $sums['link_clicks'] ?? null);
                $add('watchMinutes', $sums['watch_minutes'] ?? null);
                $add('followerGain', $sums['follower_gain'] ?? null);
            } else {
                $posts = $this->postsBetween($a->id, $start, $end);
                if ($posts->isNotEmpty()) {
                    $add('views', $posts->sum(fn ($p) => $p->metrics['views'] ?? 0));
                    $add('engagements', $posts->sum(fn ($p) => $p->metrics['engagements'] ?? 0));
                }
                $add('followerGain', $this->snapshotGain($a->id, $start, $end));
            }

            $add('followers', DB::table('social_account_metrics')->where('social_account_id', $a->id)->where('metric', 'followers')
                ->where('date', '<=', $end->toDateString())->orderByDesc('date')->value('value'));
            $out['posts'] += $this->postsBetween($a->id, $start, $end)->count();

            if ($a->last_synced_at && (! $out['lastSyncedAt'] || $a->last_synced_at->gt($out['lastSyncedAt']))) {
                $out['lastSyncedAt'] = CarbonImmutable::parse($a->last_synced_at);
            }
        }

        return $out;
    }

    /** Posts published in the period, best first by engagements. @return Collection<int, SocialPost> */
    public function topPosts(array|string $platforms, CarbonImmutable $start, CarbonImmutable $end, int $limit): Collection
    {
        $ids = SocialAccount::query()->tracked()->whereIn('platform', (array) $platforms)->pluck('id');

        return SocialPost::query()->whereIn('social_account_id', $ids)
            ->whereBetween('published_at', [$start->format('Y-m-d H:i:s'), $end->format('Y-m-d H:i:s')])
            ->with('account:id,platform,name')->get()
            ->sortByDesc(fn ($p) => [$p->metrics['engagements'] ?? 0, $p->metrics['views'] ?? 0])
            ->take($limit)->values();
    }

    /** Engagements on posts published in the period, by format. @return array<string, float> */
    public function engagementsByFormat(array|string $platforms, CarbonImmutable $start, CarbonImmutable $end): array
    {
        return $this->topPosts($platforms, $start, $end, PHP_INT_MAX)
            ->groupBy(fn ($p) => $p->format ?: 'Post')
            ->map(fn ($g) => (float) $g->sum(fn ($p) => $p->metrics['engagements'] ?? 0))
            ->filter(fn ($v) => $v > 0)->sortDesc()->all();
    }

    private function postsBetween(int $accountId, CarbonImmutable $start, CarbonImmutable $end): Collection
    {
        return SocialPost::query()->where('social_account_id', $accountId)
            ->whereBetween('published_at', [$start->format('Y-m-d H:i:s'), $end->format('Y-m-d H:i:s')])->get();
    }

    /** Follower change from the first to the last daily count in the period (needs two counts). */
    private function snapshotGain(int $accountId, CarbonImmutable $start, CarbonImmutable $end): ?float
    {
        $rows = DB::table('social_account_metrics')->where('social_account_id', $accountId)->where('metric', 'followers')
            ->whereBetween('date', [$start->toDateString(), $end->toDateString()])->orderBy('date')->pluck('value');

        return $rows->count() >= 2 ? (float) $rows->last() - (float) $rows->first() : null;
    }

    /**
     * Engagement-rate card (engagements ÷ views) with its change on the previous period.
     *
     * @return array{label: string, valueFormatted: string, subValue: string, deltaPct: ?float}
     */
    public static function engagementCard(string $label, array $now, ?array $prev, ReportingPeriod $period, string $viewsLabel): array
    {
        if ($now['views'] === null || $now['views'] <= 0 || $now['engagements'] === null) {
            return ['label' => $label, 'valueFormatted' => '—', 'subValue' => 'no '.strtolower($viewsLabel).' reported', 'deltaPct' => null];
        }
        $rate = AnalyticsData::rate($now['engagements'], $now['views']);
        $prevRate = $prev && ($prev['views'] ?? 0) > 0 && $prev['engagements'] !== null ? AnalyticsData::rate($prev['engagements'], $prev['views']) : null;

        return [
            'label' => $label,
            'valueFormatted' => AnalyticsData::pct($rate),
            'subValue' => AnalyticsData::num($now['engagements']).' engagements · '.AnalyticsData::num($now['views']).' '.strtolower($viewsLabel),
            'deltaPct' => $prevRate === null ? null : AnalyticsData::delta($period, $rate, $prevRate),
        ];
    }

    /**
     * Whether an account has done anything lately, in the platform's own terms.
     * Quiet = synced at least once, no posts in the last `social_accounts.idle_days`
     * days and no views reported for them: true zeros, not a sync problem.
     *
     * @return array{quiet: bool, days: int, posts: int, views: ?float, lastPostAt: ?string, message: ?string}
     */
    public static function activity(SocialAccount $a): array
    {
        $days = max(1, (int) config('social_accounts.idle_days', 90));
        $to = CarbonImmutable::now('UTC');
        $from = $to->subDays($days)->startOfDay();
        $posts = SocialPost::query()->where('social_account_id', $a->id)
            ->whereBetween('published_at', [$from->format('Y-m-d H:i:s'), $to->format('Y-m-d H:i:s')])->get();
        $daily = (config("social_accounts.counting.{$a->platform}") ?? 'daily') === 'daily';
        $views = $daily
            ? DB::table('social_account_metrics')->where('social_account_id', $a->id)->where('metric', 'views')
                ->whereBetween('date', [$from->toDateString(), $to->toDateString()])->sum('value')
            : $posts->sum(fn ($p) => $p->metrics['views'] ?? 0);
        $hasViews = $daily
            ? DB::table('social_account_metrics')->where('social_account_id', $a->id)->where('metric', 'views')
                ->whereBetween('date', [$from->toDateString(), $to->toDateString()])->exists()
            : $posts->isNotEmpty();
        $last = SocialPost::query()->where('social_account_id', $a->id)->max('published_at');
        $lastPostAt = $last ? CarbonImmutable::parse($last, 'UTC') : null;
        $quiet = $a->last_synced_at !== null && $posts->isEmpty() && (! $hasViews || (float) $views <= 0);

        $label = (string) config("analytics.platforms.{$a->platform}.label", ucfirst($a->platform));
        $viewsLabel = strtolower((string) config("social_accounts.views_label.{$a->platform}", 'Views'));
        $message = $quiet
            ? ($lastPostAt ? 'No posts since '.$lastPostAt->format('j M Y') : "No posts in the last {$days} days")
                .": {$label} reports 0 {$viewsLabel}. These are true zeros, not a sync problem."
            : null;

        return [
            'quiet' => $quiet,
            'days' => $days,
            'posts' => $posts->count(),
            'views' => $hasViews ? (float) $views : null,
            'lastPostAt' => $lastPostAt?->toIso8601String(),
            'message' => $message,
        ];
    }

    /** @return list<array<string, mixed>> for meta.accounts */
    public static function accountsMeta(Collection $accounts): array
    {
        return $accounts->map(fn (SocialAccount $a) => [
            'platform' => $a->platform, 'name' => $a->name, 'handle' => $a->handle, 'status' => $a->status,
            'lastSyncedAt' => $a->last_synced_at?->toIso8601String(),
            'connectedBy' => $a->connectedBy?->name,
            'connectedAt' => $a->created_at?->toIso8601String(),
        ])->values()->all();
    }
}
