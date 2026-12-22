<?php

namespace App\Services\SocialAccounts;

use App\Models\Settings\BusinessSettingChange;
use App\Models\Social\SocialAccount;
use App\Models\Social\SocialAppCredential;
use App\Models\User;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

/**
 * Saves, checks and removes the developer-app keys entered in Settings →
 * Social accounts. Secrets are stored encrypted and never returned or logged.
 */
class SocialAppCredentialService
{
    public const AUDIT_GROUP = 'social_apps';

    /**
     * Ask the platform whether the ID and secret belong together.
     *
     * @return array{status: 'ok'|'warning'|'invalid', message: string}
     */
    public function check(string $provider, string $clientId, string $clientSecret, array $options = []): array
    {
        $cfg = SocialOAuth::provider($provider);
        $label = (string) $cfg['label'];

        try {
            $response = match ($provider) {
                'meta' => Http::timeout(15)->acceptJson()->get('https://graph.facebook.com/'.($options['graph_version'] ?? null ?: $cfg['graph_version']).'/oauth/access_token', [
                    'client_id' => $clientId, 'client_secret' => $clientSecret, 'grant_type' => 'client_credentials',
                ]),
                'tiktok' => Http::asForm()->acceptJson()->timeout(15)->post((string) $cfg['token_url'], [
                    'client_key' => $clientId, 'client_secret' => $clientSecret, 'grant_type' => 'client_credentials',
                ]),
                // LinkedIn checks a dummy code before the client (401 for any keys), so ask
                // for an app token instead: unknown app → invalid_client_id, wrong secret →
                // invalid_client, known keys → a token or a refusal (most apps may not have one).
                'linkedin' => Http::asForm()->acceptJson()->timeout(15)->post((string) $cfg['token_url'], [
                    'grant_type' => 'client_credentials', 'client_id' => $clientId, 'client_secret' => $clientSecret,
                ]),
                'x' => Http::asForm()->acceptJson()->timeout(15)->withBasicAuth($clientId, $clientSecret)->post((string) $cfg['token_url'], [
                    'code' => 'p23-key-check', 'grant_type' => 'authorization_code', 'client_id' => $clientId,
                    'redirect_uri' => $cfg['redirect_uri'], 'code_verifier' => str_repeat('a', 43),
                ]),
                default => Http::asForm()->acceptJson()->timeout(15)->post((string) $cfg['token_url'], [
                    'code' => 'p23-key-check', 'grant_type' => 'authorization_code', 'client_id' => $clientId,
                    'client_secret' => $clientSecret, 'redirect_uri' => $cfg['redirect_uri'],
                ]),
            };
        } catch (\Throwable $e) {
            Log::warning('Social app key check could not reach the platform', ['provider' => $provider, 'error' => $e->getMessage()]);

            return ['status' => 'warning', 'message' => "Saved, but {$label} could not be reached to check the keys. If Connect fails, check them again."];
        }

        return $this->verdict($provider, $label, $response);
    }

    /** @return array{status: 'ok'|'warning'|'invalid', message: string} */
    private function verdict(string $provider, string $label, Response $response): array
    {
        $body = (array) $response->json();
        $error = is_string($body['error'] ?? null) ? $body['error'] : (string) ($body['error']['code'] ?? '');
        $description = strtolower((string) ($body['error_description'] ?? ($body['error']['message'] ?? '')));
        $wrong = ['status' => 'invalid', 'message' => "{$label} did not recognise these keys. Check the client ID and secret were copied in full, from the same app."];
        $ok = ['status' => 'ok', 'message' => "{$label} accepted the keys."];

        if ($provider === 'linkedin') {
            if (in_array($error, ['invalid_client_id', 'invalid_client'], true) || str_contains($description, 'client authentication failed')) {
                return $wrong;
            }
            if (($response->successful() && ! empty($body['access_token']))
                || in_array($error, ['access_denied', 'unauthorized_client'], true) || str_contains($description, 'not allowed')) {
                return $ok;
            }
        } elseif ($provider === 'meta' || $provider === 'tiktok') {
            if ($response->successful() && ! empty($body['access_token'])) {
                return $ok;
            }
            // Meta: OAuthException codes 1/101 = bad app id or secret. TikTok: invalid_client.
            if (in_array((int) ($body['error']['code'] ?? 0), [1, 101], true) || str_contains($description, 'client secret')
                || str_contains($description, 'application') || in_array($error, ['invalid_client', 'unauthorized_client'], true)) {
                return $wrong;
            }
        } else {
            // A dummy code: a known app gets "bad code", an unknown one "bad client".
            if (in_array($error, ['invalid_client', 'unauthorized_client'], true) || $response->status() === 401) {
                return $wrong;
            }
            if (in_array($error, ['invalid_grant', 'invalid_request', 'redirect_uri_mismatch'], true)) {
                return $ok;
            }
        }

        return ['status' => 'warning', 'message' => "Saved, but {$label}'s answer did not confirm the keys (HTTP {$response->status()}). If Connect fails, check them again."];
    }

    /**
     * Check and save. A blank secret keeps the saved one. Changing the app
     * (client ID) asks the connected accounts to reconnect, since their
     * tokens belong to the old app.
     *
     * @param  array<string, mixed>  $options
     * @return array{credential: SocialAppCredential, check: array{status: string, message: string}, reconnect: int}
     */
    public function save(string $provider, string $clientId, ?string $clientSecret, array $options, User $user): array
    {
        $existing = SocialAppCredential::where('provider', $provider)->first();
        $before = SocialOAuth::provider($provider);
        $clientId = $clientId !== '' ? $clientId : (string) $existing?->client_id;
        $secret = $clientSecret !== null && $clientSecret !== '' ? $clientSecret : ($existing?->client_secret ?? '');
        if ($secret === '') {
            throw ValidationException::withMessages(['client_secret' => ['Paste the client secret.']]);
        }

        $check = $this->check($provider, $clientId, $secret, $options);
        if ($check['status'] === 'invalid') {
            throw ValidationException::withMessages(['client_id' => [$check['message']]]);
        }

        $allowed = SocialOAuth::OPTION_KEYS[$provider] ?? [];
        $options = array_filter(array_intersect_key($options, array_flip($allowed)), fn ($v) => trim((string) $v) !== '');

        return DB::transaction(function () use ($provider, $clientId, $secret, $options, $user, $check, $before, $existing) {
            $credential = SocialAppCredential::updateOrCreate(['provider' => $provider], [
                'client_id' => $clientId,
                'client_secret' => $secret,
                'options' => $options ?: null,
                'check_status' => $check['status'],
                'check_message' => $check['message'],
                'checked_at' => now(),
                'updated_by' => $user->id,
            ]);
            $reconnect = $this->askToReconnectIfAppChanged($provider, (string) $before['client_id'], $clientId);
            $this->audit($provider, $user, $existing ? 'Keys changed' : 'Keys saved', $before, $clientId, $reconnect);

            return ['credential' => $credential, 'check' => $check, 'reconnect' => $reconnect];
        });
    }

    /** Remove the saved keys: the env file's keys, if any, apply again. */
    public function remove(string $provider, User $user): int
    {
        return DB::transaction(function () use ($provider, $user) {
            $before = SocialOAuth::provider($provider);
            SocialAppCredential::where('provider', $provider)->delete();
            $after = SocialOAuth::provider($provider);
            $reconnect = $this->askToReconnectIfAppChanged($provider, (string) $before['client_id'], (string) $after['client_id']);
            $this->audit($provider, $user, 'Keys removed', $before, $after['source'] === 'server' ? (string) $after['client_id'] : null, $reconnect);

            return $reconnect;
        });
    }

    public static function mask(?string $value): ?string
    {
        $value = trim((string) $value);
        if ($value === '') {
            return null;
        }

        return mb_strlen($value) > 10 ? mb_substr($value, 0, 4).'…'.mb_substr($value, -4) : '••••'.mb_substr($value, -2);
    }

    private function askToReconnectIfAppChanged(string $provider, string $oldClientId, string $newClientId): int
    {
        if ($oldClientId === '' || $oldClientId === $newClientId) {
            return 0;
        }

        return SocialAccount::where('provider', $provider)->update([
            'status' => 'reconnect',
            'last_error' => 'The app keys were changed in Settings. Reconnect to sign in with the new app; the figures already fetched are kept.',
        ]);
    }

    /** @param  array<string, mixed>  $before */
    private function audit(string $provider, User $user, string $what, array $before, ?string $newClientId, int $reconnect): void
    {
        BusinessSettingChange::create([
            'group' => self::AUDIT_GROUP,
            'key' => $provider,
            'old_value' => ['source' => $before['source'], 'client_id' => self::mask((string) $before['client_id'])],
            'new_value' => ['change' => $what, 'client_id' => self::mask($newClientId), 'accounts_to_reconnect' => $reconnect],
            'user_id' => $user->id,
            'created_at' => now(),
        ]);
    }
}
