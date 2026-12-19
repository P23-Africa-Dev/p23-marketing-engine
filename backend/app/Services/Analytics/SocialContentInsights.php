<?php

namespace App\Services\Analytics;

use App\Models\Social\SocialAccount;
use App\Models\Social\SocialPost;
use App\Services\Analytics\AnalyticsData as D;
use Illuminate\Support\Collection;

/**
 * Which formats, days and times earn P23's posts the most engagement, for
 * any platform. Facts only: average engagements per post, as the platform
 * reported them, across the posts synced from the account. Shown only once
 * there are enough posts (social_accounts.insights_min_posts) to compare.
 */
class SocialContentInsights
{
    private const BLOCKS = [[0, 6, '00:00–06:00'], [6, 9, '06:00–09:00'], [9, 12, '09:00–12:00'], [12, 15, '12:00–15:00'], [15, 18, '15:00–18:00'], [18, 21, '18:00–21:00'], [21, 24, '21:00–24:00']];

    private const DAYS = [1 => 'Monday', 2 => 'Tuesday', 3 => 'Wednesday', 4 => 'Thursday', 5 => 'Friday', 6 => 'Saturday', 7 => 'Sunday'];

    /**
     * @param  Collection<int, SocialAccount>  $accounts  the platform's tracked accounts
     * @return array<string, mixed>
     */
    public function build(Collection $accounts, string $label): array
    {
        $min = max(1, (int) config('social_accounts.insights_min_posts', 10));
        $posts = SocialPost::query()->whereIn('social_account_id', $accounts->pluck('id'))->whereNotNull('published_at')
            ->orderByDesc('published_at')->get(['id', 'format', 'published_at', 'metrics']);
        $n = $posts->count();

        $out = ['ready' => $n >= $min, 'posts' => $n, 'minPosts' => $min,
            'basis' => "Average engagements per post across the {$n} ".($n === 1 ? 'post' : 'posts')." synced from {$label}, as {$label} reports them. Days and times in UTC.",
            'message' => null, 'byFormat' => [], 'byWeekday' => [], 'byTime' => [], 'best' => null];
        if (! $out['ready']) {
            $out['message'] = "Not enough posts yet: {$n} of {$min} synced. Insights appear once there are enough posts to compare.";

            return $out;
        }

        $eng = fn ($p) => (float) ($p->metrics['engagements'] ?? 0);
        $rows = function (Collection $groups, array $order) use ($eng) {
            $rows = collect($order)->map(function ($label, $key) use ($groups, $eng) {
                $g = $groups->get($key, collect());

                return ['label' => $label, 'posts' => $g->count(), 'avg' => $g->isEmpty() ? null : round($g->avg($eng), 1)];
            })->values();
            $max = (float) $rows->max('avg');

            return $rows->map(fn ($r) => $r + [
                'avgFormatted' => $r['avg'] === null ? '—' : D::num($r['avg']),
                'share' => $r['avg'] === null || $max <= 0 ? 0 : (int) round(100 * $r['avg'] / $max),
            ])->all();
        };

        $formats = $posts->groupBy(fn ($p) => $p->format ?: 'Post');
        $out['byFormat'] = collect($rows($formats, $formats->keys()->mapWithKeys(fn ($k) => [$k => $k])->all()))
            ->sortByDesc('avg')->values()->all();
        $out['byWeekday'] = $rows($posts->groupBy(fn ($p) => $p->published_at->copy()->utc()->isoWeekday()), self::DAYS);
        $out['byTime'] = $rows($posts->groupBy(function ($p) {
            $h = (int) $p->published_at->copy()->utc()->format('G');
            foreach (self::BLOCKS as $i => [$from, $to]) {
                if ($h >= $from && $h < $to) {
                    return $i;
                }
            }

            return 0;
        }), array_column(self::BLOCKS, 2));

        // "Best" needs at least two posts in a group, so one lucky post doesn't decide it.
        $best = fn (array $r) => collect($r)->filter(fn ($x) => $x['posts'] >= 2 && $x['avg'] !== null)->sortByDesc('avg')->first();
        $f = $best($out['byFormat']);
        $d = $best($out['byWeekday']);
        $t = $best($out['byTime']);
        $out['best'] = $f && $d && $t
            ? "{$f['label']} posts average {$f['avgFormatted']} engagements. Posts on {$d['label']} and at {$t['label']} UTC have done best so far."
            : null;

        return $out;
    }
}
