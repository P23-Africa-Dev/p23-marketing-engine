<?php

namespace App\Services\SocialAccounts;

use App\Models\Social\SocialAccount;
use App\Models\Social\SocialPost;
use App\Models\User;
use App\Notifications\SocialAccountAlertNotification;
use App\Support\Social\SocialSetupAccess;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Notification;

/**
 * Alerts checked after each sync of a tracked account, on every platform:
 * it needs reconnecting or failed to sync, its sign-in expires soon, its
 * followers dropped, or a new post took off. Each is sent once (remembered
 * in the account's meta.alerts) to the people who can manage social.
 * Thresholds live in Settings → Social account analytics.
 */
class SocialAccountAlerts
{
    /** @return list<string> the alert keys sent */
    public function check(SocialAccount $account, string $previousStatus): array
    {
        if (! config('social_accounts.alerts.enabled', true) || ! ($account->tracked ?? true)) {
            return [];
        }

        $label = (string) config("analytics.platforms.{$account->platform}.label", ucfirst($account->platform));
        $name = $account->name ?: $label;
        $alerts = [];

        if ($previousStatus === SocialAccount::CONNECTED && $account->status === SocialAccount::RECONNECT) {
            $alerts['status:reconnect:'.now()->toDateString()] = ["{$label}: reconnect {$name}",
                "{$label} stopped sharing {$name}'s figures with P23 (the sign-in expired or was revoked). Analytics shows its last synced figures until it's reconnected.",
                'Reconnect in Settings', '/settings/social-accounts'];
        } elseif ($previousStatus === SocialAccount::CONNECTED && $account->status === SocialAccount::ERROR) {
            $alerts['status:error:'.now()->toDateString()] = ["{$label}: {$name} failed to sync",
                "{$name} couldn't be synced: ".($account->last_error ?: 'the platform returned an error').'. It will try again at the next scheduled sync.',
                'Open Social accounts', '/settings/social-accounts'];
        }

        if ($account->status === SocialAccount::CONNECTED) {
            $alerts += $this->tokenExpiry($account, $label, $name);
            $alerts += $this->followerDrop($account, $label, $name);
            $alerts += $this->standoutPosts($account, $label, $name);
        }

        $sent = (array) (($account->meta ?? [])['alerts'] ?? []);
        $new = array_diff_key($alerts, $sent);
        if ($new === []) {
            return [];
        }

        $recipients = User::query()->get()->filter(fn (User $u) => SocialSetupAccess::canManage($u))->values();
        foreach ($new as [$subject, $body, $action, $path]) {
            try {
                Notification::send($recipients, new SocialAccountAlertNotification($subject, $body, $action, $path));
            } catch (\Throwable $e) {
                Log::warning('Social account alert not sent', ['account' => $account->id, 'error' => $e->getMessage()]);
            }
        }

        // Remember what was sent (kept 90 days) so each alert goes out once.
        $keep = array_filter($sent + array_fill_keys(array_keys($new), now()->toDateString()),
            fn ($day) => CarbonImmutable::parse($day)->gte(now()->subDays(90)->startOfDay()));
        $account->forceFill(['meta' => array_merge($account->meta ?? [], ['alerts' => $keep])])->saveQuietly();

        return array_keys($new);
    }

    /** @return array<string, array{0: string, 1: string, 2: string, 3: string}> */
    private function tokenExpiry(SocialAccount $a, string $label, string $name): array
    {
        $days = (int) config('social_accounts.alerts.token_days', 7);
        $at = $a->token_expires_at;
        if (! $at || $a->refresh_token || $at->isPast() || $at->gt(now()->addDays($days))) {
            return [];
        }

        return ['token:'.$at->toDateString() => ["{$label}: {$name}'s sign-in expires on {$at->format('j M Y')}",
            "{$label} sign-ins for {$name} can't renew themselves. Reconnect it before {$at->format('j M Y')} so its figures keep syncing.",
            'Reconnect in Settings', '/settings/social-accounts']];
    }

    /** @return array<string, array{0: string, 1: string, 2: string, 3: string}> */
    private function followerDrop(SocialAccount $a, string $label, string $name): array
    {
        $rows = DB::table('social_account_metrics')->where('social_account_id', $a->id)->where('metric', 'followers');
        $now = (clone $rows)->orderByDesc('date')->first(['date', 'value']);
        if (! $now) {
            return [];
        }
        $then = (clone $rows)->where('date', '<=', CarbonImmutable::parse($now->date)->subDays(7)->toDateString())
            ->orderByDesc('date')->first(['date', 'value']);
        $pct = (int) config('social_accounts.alerts.follower_drop_pct', 10);
        if (! $then || (float) $then->value <= 0) {
            return [];
        }
        $drop = 100 * ((float) $then->value - (float) $now->value) / (float) $then->value;
        if ($drop < $pct) {
            return [];
        }
        $lost = (int) round((float) $then->value - (float) $now->value);
        $week = CarbonImmutable::parse($now->date)->startOfWeek()->toDateString();

        return ['followers:'.$week => ["{$label}: {$name} lost ".number_format($lost).' followers',
            sprintf('%s reports %s followers for %s on %s, down from %s on %s (−%s%%).', $label, number_format((float) $now->value), $name,
                CarbonImmutable::parse($now->date)->format('j M'), number_format((float) $then->value), CarbonImmutable::parse($then->date)->format('j M'), round($drop, 1)),
            'Open Analytics', '/analytics']];
    }

    /** @return array<string, array{0: string, 1: string, 2: string, 3: string}> */
    private function standoutPosts(SocialAccount $a, string $label, string $name): array
    {
        $multiple = max(2, (int) config('social_accounts.alerts.post_multiple', 3));
        $since = now()->subDays(7);
        $posts = SocialPost::query()->where('social_account_id', $a->id)->whereNotNull('published_at')->get(['id', 'external_id', 'title', 'url', 'published_at', 'metrics']);
        $eng = fn ($p) => (float) ($p->metrics['engagements'] ?? 0);
        $earlier = $posts->filter(fn ($p) => $p->published_at->lt($since))->map($eng)->sort()->values();
        if ($earlier->count() < 5) {
            return [];
        }
        $median = (float) $earlier->median();
        if ($median <= 0) {
            return [];
        }

        $out = [];
        foreach ($posts->filter(fn ($p) => $p->published_at->gte($since) && $eng($p) >= $multiple * $median) as $p) {
            $title = $p->title ? mb_strimwidth($p->title, 0, 60, '…') : 'A new post';
            $out['post:'.$p->external_id] = ["{$label}: a post on {$name} is taking off",
                sprintf('"%s" (%s) has %s engagements, %s× the account\'s typical post (%s).', $title, $p->published_at->format('j M'),
                    number_format($eng($p)), round($eng($p) / $median, 1), number_format($median)).' Consider boosting it or following up with the people engaging.',
                'Open Analytics', '/analytics'];
        }

        return $out;
    }
}
