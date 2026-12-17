<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Jobs\SyncSocialAccountJob;
use App\Models\Social\SocialAccount;
use App\Services\SocialAccounts\SocialAccountService;
use App\Services\SocialAccounts\SocialOAuth;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

/**
 * Settings → Connected social accounts (admins). The OAuth callback is public:
 * the one-time encrypted state identifies the admin who started it.
 */
class SocialAccountController extends Controller
{
    public function __construct(
        private readonly SocialOAuth $oauth,
        private readonly SocialAccountService $service,
    ) {}

    public function index(): JsonResponse
    {
        $providers = collect((array) config('social_accounts.providers'))->map(fn (array $cfg, string $key) => [
            'key' => $key,
            'label' => $cfg['label'],
            'platforms' => $cfg['platforms'],
            'configured' => SocialOAuth::configured($key),
            'callbackUrl' => $cfg['redirect_uri'],
        ])->values();

        $accounts = SocialAccount::query()->with('connectedBy:id,name')->orderBy('platform')->orderBy('name')->get()
            ->map(fn (SocialAccount $a) => [
                'id' => $a->id,
                'provider' => $a->provider,
                'platform' => $a->platform,
                'name' => $a->name,
                'handle' => $a->handle,
                'url' => $a->url,
                'status' => $a->status,
                'lastSyncedAt' => $a->last_synced_at?->toIso8601String(),
                'lastError' => $a->last_error,
                'tokenExpiresAt' => $a->token_expires_at?->toIso8601String(),
                'connectedBy' => $a->connectedBy?->name,
                'connectedAt' => $a->created_at?->toIso8601String(),
            ]);

        return $this->success(message: 'Connected social accounts.', data: ['providers' => $providers, 'accounts' => $accounts]);
    }

    public function authorize(Request $request, string $provider): JsonResponse
    {
        return $this->success(message: 'Authorization URL created.', data: $this->oauth->authorizationUrl($provider, (int) $request->user()->id));
    }

    public function callback(Request $request, string $provider): RedirectResponse
    {
        try {
            if ($error = $request->query('error')) {
                throw ValidationException::withMessages(['provider' => [(string) ($request->query('error_description') ?: $error)]]);
            }
            $state = $this->oauth->consumeState($provider, (string) $request->query('state'));
            $code = (string) $request->query('code');
            if ($code === '') {
                throw ValidationException::withMessages(['provider' => ['The platform returned no authorisation code.']]);
            }
            $tokens = $this->oauth->exchangeCode($provider, $code, $state['verifier']);
            $accounts = $this->service->connect($provider, $tokens, $state['user_id']);

            return $this->back(true, count($accounts) === 1
                ? 'Connected '.($accounts[0]->name ?? 'the account').'. Its figures are being fetched.'
                : 'Connected '.count($accounts).' accounts. Their figures are being fetched.');
        } catch (ValidationException $e) {
            return $this->back(false, (string) collect($e->errors())->flatten()->first());
        } catch (\Throwable $e) {
            Log::error('Social account OAuth callback failed', ['provider' => $provider, 'error' => $e->getMessage()]);

            return $this->back(false, 'The connection failed. Please try again.');
        }
    }

    public function sync(SocialAccount $account): JsonResponse
    {
        SyncSocialAccountJob::dispatch($account->id, (int) config('social_accounts.daily_days'));

        return $this->success(message: 'Sync queued. Figures update in a minute or two.', data: ['id' => $account->id]);
    }

    public function destroy(SocialAccount $account): JsonResponse
    {
        $this->service->disconnect($account);

        return $this->success(message: 'Account disconnected and its figures removed.', data: ['id' => $account->id]);
    }

    private function back(bool $ok, string $message): RedirectResponse
    {
        return redirect()->away(rtrim((string) config('app.frontend_url'), '/').'/settings/social-accounts?'.http_build_query([
            'social_oauth' => $ok ? 'success' : 'error',
            'message' => mb_substr($message, 0, 300),
        ]));
    }
}
