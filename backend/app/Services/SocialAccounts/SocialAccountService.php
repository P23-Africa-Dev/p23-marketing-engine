<?php

namespace App\Services\SocialAccounts;

use App\Jobs\SyncSocialAccountJob;
use App\Models\Social\SocialAccount;
use App\Services\SocialAccounts\Providers\LinkedInProvider;
use App\Services\SocialAccounts\Providers\MetaProvider;
use App\Services\SocialAccounts\Providers\SocialProvider;
use App\Services\SocialAccounts\Providers\TikTokProvider;
use App\Services\SocialAccounts\Providers\XProvider;
use App\Services\SocialAccounts\Providers\YouTubeProvider;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

/** Connect, sync and disconnect P23's own social accounts. */
class SocialAccountService
{
    public function __construct(private readonly SocialOAuth $oauth) {}

    public function provider(string $provider): SocialProvider
    {
        return match ($provider) {
            'meta' => app(MetaProvider::class),
            'google' => app(YouTubeProvider::class),
            'linkedin' => app(LinkedInProvider::class),
            'x' => app(XProvider::class),
            'tiktok' => app(TikTokProvider::class),
            default => throw new \InvalidArgumentException("Unknown provider [{$provider}]."),
        };
    }

    /**
     * Save every account the new token gives access to (reconnecting updates
     * the same rows) and queue their first sync.
     *
     * @return list<SocialAccount>
     */
    public function connect(string $provider, array $tokens, int $userId): array
    {
        try {
            $found = $this->provider($provider)->discover($tokens);
        } catch (SocialApiException $e) {
            throw ValidationException::withMessages(['provider' => [$e->getMessage()]]);
        }
        if ($found === []) {
            $label = SocialOAuth::provider($provider)['label'];
            throw ValidationException::withMessages(['provider' => ["No {$label} account was shared. Make sure you are an admin of it and allowed access to it."]]);
        }

        $accounts = [];
        foreach ($found as $attrs) {
            $account = SocialAccount::firstOrNew(['platform' => $attrs['platform'], 'external_id' => $attrs['external_id']]);
            $account->fill(['status' => SocialAccount::CONNECTED, 'last_error' => null, 'connected_by' => $userId] + $attrs)->save();
            SyncSocialAccountJob::dispatch($account->id, (int) config('social_accounts.initial_days'));
            $accounts[] = $account;
        }

        return $accounts;
    }

    /** Fetch the last $days days (today included). Never throws: the outcome is stored on the account. */
    public function sync(SocialAccount $account, int $days): SocialAccount
    {
        $to = CarbonImmutable::now('UTC')->startOfDay();
        $from = $to->subDays(max(1, $days) - 1);

        try {
            $this->oauth->refreshIfNeeded($account);
            $skipped = $this->provider($account->provider)->sync($account, $from, $to);
            $account->forceFill([
                'status' => SocialAccount::CONNECTED,
                'last_synced_at' => now(),
                'last_error' => $skipped === [] ? null : 'Not available from the platform: '.implode('; ', array_map(
                    fn ($k, $v) => "{$k} ({$v})", array_keys($skipped), $skipped)),
            ])->save();
        } catch (SocialApiException $e) {
            $account->forceFill(['status' => $e->auth ? SocialAccount::RECONNECT : SocialAccount::ERROR, 'last_error' => mb_substr($e->getMessage(), 0, 1000)])->save();
        } catch (\Throwable $e) {
            Log::warning('Social account sync failed', ['account' => $account->id, 'platform' => $account->platform, 'error' => $e->getMessage()]);
            $account->forceFill(['status' => SocialAccount::ERROR, 'last_error' => 'Sync failed: '.mb_substr($e->getMessage(), 0, 500)])->save();
        }

        Cache::increment('analytics:version');

        return $account->refresh();
    }

    public function disconnect(SocialAccount $account): void
    {
        $account->delete();
        Cache::increment('analytics:version');
    }
}
