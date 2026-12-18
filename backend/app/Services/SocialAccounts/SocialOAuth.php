<?php

namespace App\Services\SocialAccounts;

use App\Models\Social\SocialAccount;
use App\Models\Social\SocialAppCredential;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * OAuth for P23's own social accounts: the consent URL, the one-time state,
 * the code exchange and token refresh, for each provider in
 * config/social_accounts.php.
 */
class SocialOAuth
{
    public const STATE_MINUTES = 10;

    /** Optional per-provider settings that can also be saved in Settings. */
    public const OPTION_KEYS = [
        'meta' => ['config_id', 'graph_version'],
        'linkedin' => ['api_version'],
    ];

    /**
     * The provider's settings. App keys saved in Settings → Social accounts
     * win over the env file's; `source` says which is in use (settings,
     * server or none). Read fresh each time so queue workers pick up new keys.
     *
     * @return array<string, mixed>
     */
    public static function provider(string $provider): array
    {
        $cfg = config("social_accounts.providers.{$provider}");
        if (! is_array($cfg)) {
            throw ValidationException::withMessages(['provider' => ['Unknown provider.']]);
        }

        $saved = SocialAppCredential::where('provider', $provider)->first();
        if ($saved) {
            $cfg['client_id'] = $saved->client_id;
            $cfg['client_secret'] = $saved->client_secret;
            foreach (self::OPTION_KEYS[$provider] ?? [] as $option) {
                $value = trim((string) ($saved->options[$option] ?? ''));
                if ($value !== '') {
                    $cfg[$option] = $value;
                } elseif ($option === 'config_id') {
                    $cfg[$option] = null;
                }
            }
            $cfg['source'] = 'settings';
        } else {
            $cfg['source'] = trim((string) $cfg['client_id']) !== '' && trim((string) $cfg['client_secret']) !== '' ? 'server' : 'none';
        }

        return $cfg;
    }

    public static function configured(string $provider): bool
    {
        $cfg = self::provider($provider);

        return trim((string) $cfg['client_id']) !== '' && trim((string) $cfg['client_secret']) !== '';
    }

    /** @return array{authorization_url: string, expires_in_seconds: int} */
    public function authorizationUrl(string $provider, int $userId): array
    {
        $cfg = self::provider($provider);
        if (! self::configured($provider)) {
            throw ValidationException::withMessages(['provider' => ["{$cfg['label']} is not set up yet: open Set up in Settings → Social accounts and paste its app keys."]]);
        }

        $nonce = (string) Str::uuid();
        $verifier = ! empty($cfg['pkce']) ? Str::random(64) : null;
        Cache::put($this->key($nonce), ['provider' => $provider, 'user_id' => $userId, 'verifier' => $verifier], now()->addMinutes(self::STATE_MINUTES));
        $state = encrypt(['nonce' => $nonce, 'provider' => $provider]);

        $query = match ($provider) {
            'tiktok' => [
                'client_key' => $cfg['client_id'],
                'response_type' => 'code',
                'scope' => implode(',', $cfg['scopes']),
                'redirect_uri' => $cfg['redirect_uri'],
                'state' => $state,
            ],
            default => array_filter([
                'client_id' => $cfg['client_id'],
                'redirect_uri' => $cfg['redirect_uri'],
                'response_type' => 'code',
                'scope' => $provider === 'meta' && ! empty($cfg['config_id']) ? null : implode($provider === 'meta' ? ',' : ' ', $cfg['scopes']),
                'config_id' => $provider === 'meta' ? ($cfg['config_id'] ?: null) : null,
                'access_type' => $provider === 'google' ? 'offline' : null,
                'prompt' => $provider === 'google' ? 'consent' : null,
                'include_granted_scopes' => $provider === 'google' ? 'false' : null,
                'code_challenge' => $verifier ? rtrim(strtr(base64_encode(hash('sha256', $verifier, true)), '+/', '-_'), '=') : null,
                'code_challenge_method' => $verifier ? 'S256' : null,
                'state' => $state,
            ], fn ($v) => $v !== null && $v !== ''),
        };

        $base = str_replace('{version}', (string) ($cfg['graph_version'] ?? ''), (string) $cfg['authorize_url']);

        return [
            'authorization_url' => $base.'?'.http_build_query($query, '', '&', PHP_QUERY_RFC3986),
            'expires_in_seconds' => self::STATE_MINUTES * 60,
        ];
    }

    /**
     * One use only, for the provider it was issued for, within 10 minutes.
     *
     * @return array{provider: string, user_id: int, verifier: ?string}
     */
    public function consumeState(string $provider, string $state): array
    {
        try {
            $payload = decrypt($state);
        } catch (\Throwable) {
            throw ValidationException::withMessages(['state' => ['This connection link is invalid. Start again from Settings.']]);
        }

        $nonce = is_array($payload) ? (string) ($payload['nonce'] ?? '') : '';
        $cached = $nonce !== '' ? Cache::pull($this->key($nonce)) : null;
        if (! is_array($cached) || ($payload['provider'] ?? null) !== $provider || $cached['provider'] !== $provider) {
            throw ValidationException::withMessages(['state' => ['This connection link has expired or was already used. Start again from Settings.']]);
        }

        return ['provider' => $provider, 'user_id' => (int) $cached['user_id'], 'verifier' => $cached['verifier'] ?? null];
    }

    /**
     * @return array{access_token: string, refresh_token: ?string, expires_in: ?int, scopes: list<string>}
     */
    public function exchangeCode(string $provider, string $code, ?string $verifier = null): array
    {
        $cfg = self::provider($provider);

        if ($provider === 'meta') {
            $graph = 'https://graph.facebook.com/'.$cfg['graph_version'];
            $short = $this->json(Http::timeout(30)->get("{$graph}/oauth/access_token", [
                'client_id' => $cfg['client_id'], 'client_secret' => $cfg['client_secret'],
                'redirect_uri' => $cfg['redirect_uri'], 'code' => $code,
            ]), 'Meta');
            // Long-lived user token: Page tokens derived from it do not expire.
            $long = $this->json(Http::timeout(30)->get("{$graph}/oauth/access_token", [
                'grant_type' => 'fb_exchange_token', 'client_id' => $cfg['client_id'], 'client_secret' => $cfg['client_secret'],
                'fb_exchange_token' => $short['access_token'] ?? '',
            ]), 'Meta');

            return $this->tokens($long);
        }

        $form = match ($provider) {
            'tiktok' => ['client_key' => $cfg['client_id'], 'client_secret' => $cfg['client_secret'], 'code' => $code,
                'grant_type' => 'authorization_code', 'redirect_uri' => $cfg['redirect_uri']],
            'x' => ['code' => $code, 'grant_type' => 'authorization_code', 'client_id' => $cfg['client_id'],
                'redirect_uri' => $cfg['redirect_uri'], 'code_verifier' => (string) $verifier],
            default => ['code' => $code, 'grant_type' => 'authorization_code', 'client_id' => $cfg['client_id'],
                'client_secret' => $cfg['client_secret'], 'redirect_uri' => $cfg['redirect_uri']],
        };

        return $this->tokens($this->json($this->tokenRequest($provider)->post((string) $cfg['token_url'], $form), $cfg['label']));
    }

    /**
     * Refresh an account's access token when it has expired or is about to.
     * Accounts without a refresh token (Meta Pages never expire; LinkedIn without
     * refresh access) are left as they are.
     */
    public function refreshIfNeeded(SocialAccount $account): void
    {
        if ($account->provider === 'meta' || ! $account->token_expires_at || $account->token_expires_at->isAfter(now()->addMinutes(5))) {
            return;
        }
        if (! $account->refresh_token) {
            throw new SocialApiException('The access token has expired. Reconnect the account.', auth: true);
        }

        $cfg = self::provider($account->provider);
        $form = match ($account->provider) {
            'tiktok' => ['client_key' => $cfg['client_id'], 'client_secret' => $cfg['client_secret'], 'grant_type' => 'refresh_token', 'refresh_token' => $account->refresh_token],
            'x' => ['grant_type' => 'refresh_token', 'refresh_token' => $account->refresh_token, 'client_id' => $cfg['client_id']],
            default => ['grant_type' => 'refresh_token', 'refresh_token' => $account->refresh_token, 'client_id' => $cfg['client_id'], 'client_secret' => $cfg['client_secret']],
        };

        $response = $this->tokenRequest($account->provider)->post((string) $cfg['token_url'], $form);
        if ($response->status() === 400 || $response->status() === 401) {
            throw new SocialApiException('The account’s access was revoked or expired. Reconnect it.', auth: true);
        }
        $t = $this->tokens($this->json($response, $cfg['label']));

        // Every account sharing the old token (e.g. several YouTube channels) gets the new one.
        $old = $account->refresh_token;
        SocialAccount::where('provider', $account->provider)->get()
            ->filter(fn (SocialAccount $a) => $a->refresh_token === $old)
            ->each(fn (SocialAccount $a) => $a->forceFill([
                'access_token' => $t['access_token'],
                'refresh_token' => $t['refresh_token'] ?? $old,
                'token_expires_at' => $t['expires_in'] ? now()->addSeconds($t['expires_in']) : null,
            ])->save());
        $account->refresh();
    }

    private function tokenRequest(string $provider): PendingRequest
    {
        $request = Http::asForm()->acceptJson()->timeout(30);
        if ($provider === 'x') {
            $cfg = self::provider('x');
            $request = $request->withBasicAuth((string) $cfg['client_id'], (string) $cfg['client_secret']);
        }

        return $request;
    }

    /** @return array<string, mixed> */
    private function json(Response $response, string $label): array
    {
        $body = (array) $response->json();
        // TikTok wraps errors in a 200 response.
        if ($response->failed() || isset($body['error']) && ! empty($body['error']) && ! isset($body['access_token'])) {
            $error = $body['error_description'] ?? ($body['error']['message'] ?? (is_string($body['error'] ?? null) ? $body['error'] : 'HTTP '.$response->status()));
            throw ValidationException::withMessages(['provider' => ["{$label} did not accept the connection: {$error}"]]);
        }

        return $body;
    }

    /** @return array{access_token: string, refresh_token: ?string, expires_in: ?int, scopes: list<string>} */
    private function tokens(array $body): array
    {
        $access = trim((string) ($body['access_token'] ?? ''));
        if ($access === '') {
            throw ValidationException::withMessages(['provider' => ['The platform returned no access token.']]);
        }
        $scope = $body['scope'] ?? [];

        return [
            'access_token' => $access,
            'refresh_token' => ($body['refresh_token'] ?? null) ?: null,
            'expires_in' => isset($body['expires_in']) ? (int) $body['expires_in'] : null,
            'scopes' => is_array($scope) ? array_values($scope) : array_values(array_filter(preg_split('/[\s,]+/', (string) $scope))),
        ];
    }

    private function key(string $nonce): string
    {
        return 'social_accounts.oauth.'.$nonce;
    }
}
