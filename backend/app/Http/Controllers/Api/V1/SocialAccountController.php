<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Jobs\SyncSocialAccountJob;
use App\Models\Settings\BusinessSettingChange;
use App\Models\Social\SocialAccount;
use App\Models\Social\SocialAppCredential;
use App\Models\Social\SocialSetupAssignee;
use App\Models\User;
use App\Notifications\SocialSetupAssignedNotification;
use App\Services\Analytics\SocialAccountStats;
use App\Services\SocialAccounts\SocialAccountService;
use App\Services\SocialAccounts\SocialAppCredentialService;
use App\Services\SocialAccounts\SocialOAuth;
use App\Support\Roles;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

/**
 * Settings → Connected social accounts: admins, and the team members an
 * admin assigned the setup to. App keys can be saved here instead of the env. The OAuth callback is public:
 * the one-time encrypted state identifies the admin who started it.
 */
class SocialAccountController extends Controller
{
    public function __construct(
        private readonly SocialOAuth $oauth,
        private readonly SocialAccountService $service,
        private readonly SocialAppCredentialService $credentials,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $saved = SocialAppCredential::query()->with('updatedBy:id,name')->get()->keyBy('provider');
        $providers = collect((array) config('social_accounts.providers'))->map(function (array $base, string $key) use ($saved) {
            $cfg = SocialOAuth::provider($key);
            /** @var SocialAppCredential|null $app */
            $app = $saved->get($key);

            return [
                'key' => $key,
                'label' => $cfg['label'],
                'platforms' => $cfg['platforms'],
                'configured' => SocialOAuth::configured($key),
                // settings: keys saved in Settings; server: from the env file; none: not set up.
                'source' => $cfg['source'],
                'clientId' => SocialAppCredentialService::mask((string) $cfg['client_id']),
                'hasSecret' => trim((string) $cfg['client_secret']) !== '',
                'options' => collect(SocialOAuth::OPTION_KEYS[$key] ?? [])->mapWithKeys(fn ($o) => [$o => $app?->options[$o] ?? null])->all(),
                'defaults' => collect(SocialOAuth::OPTION_KEYS[$key] ?? [])->mapWithKeys(fn ($o) => [$o => $base[$o] ?? null])->all(),
                'check' => $app ? ['status' => $app->check_status, 'message' => $app->check_message, 'at' => $app->checked_at?->toIso8601String()] : null,
                'updatedBy' => $app?->updatedBy?->name,
                'updatedAt' => $app?->updated_at?->toIso8601String(),
                'scopes' => $cfg['scopes'],
                'callbackUrl' => $cfg['redirect_uri'],
            ];
        })->values();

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
                'tracked' => (bool) $a->tracked,
                'activity' => SocialAccountStats::activity($a),
            ]);

        $user = $request->user();
        $assignment = SocialSetupAssignee::with('assignedBy:id,name')->where('user_id', $user->id)->first();

        return $this->success(message: 'Connected social accounts.', data: [
            'providers' => $providers,
            'accounts' => $accounts,
            'canAssign' => $user->hasRole(Roles::ADMIN),
            'assignedToMe' => $assignment ? [
                'by' => $assignment->assignedBy?->name,
                'note' => $assignment->note,
                'at' => $assignment->created_at?->toIso8601String(),
            ] : null,
        ]);
    }

    public function authorize(Request $request, string $provider): JsonResponse
    {
        return $this->success(message: 'Authorization URL created.', data: $this->oauth->authorizationUrl($provider, (int) $request->user()->id));
    }

    public function callback(Request $request, string $provider): RedirectResponse
    {
        try {
            // Standard OAuth errors (error / error_description) and Meta's own (error_code / error_message).
            if ($request->filled('error') || $request->filled('error_message') || $request->filled('error_code')) {
                $reason = (string) ($request->query('error_description') ?: $request->query('error_message') ?: $request->query('error') ?: 'error '.$request->query('error_code'));
                throw ValidationException::withMessages(['provider' => ['The platform stopped the connection: '.$reason.' Check the setup steps in Manage keys, then try again.']]);
            }
            if (! $request->filled('state')) {
                throw ValidationException::withMessages(['provider' => ['The platform didn\'t finish the sign-in. Check the setup steps in Manage keys (for Meta: App Domains and the callback URL), then try again.']]);
            }
            $state = $this->oauth->consumeState($provider, (string) $request->query('state'));
            $code = (string) $request->query('code');
            if ($code === '') {
                throw ValidationException::withMessages(['provider' => ['The platform returned no authorisation code.']]);
            }
            $tokens = $this->oauth->exchangeCode($provider, $code, $state['verifier']);
            $accounts = $this->service->connect($provider, $tokens, $state['user_id']);

            $toChoose = collect($accounts)->filter(fn (SocialAccount $a) => ! $a->tracked)->count();

            return $this->back(true, match (true) {
                count($accounts) === 1 => 'Connected '.($accounts[0]->name ?? 'the account').'. Its figures are being fetched.',
                $toChoose > 0 => 'Connected '.count($accounts).' accounts. Choose which ones belong to P23 so only they count in Analytics.',
                default => 'Connected '.count($accounts).' accounts. Their figures are being fetched.',
            });
        } catch (ValidationException $e) {
            return $this->back(false, (string) collect($e->errors())->flatten()->first());
        } catch (\Throwable $e) {
            Log::error('Social account OAuth callback failed', ['provider' => $provider, 'error' => $e->getMessage()]);

            return $this->back(false, 'The connection failed. Please try again.');
        }
    }

    /** Save (and check) a platform's app keys entered in Settings. */
    public function saveApp(Request $request, string $provider): JsonResponse
    {
        $versionRule = match ($provider) {
            'meta' => ['config_id' => ['nullable', 'string', 'max:64', 'regex:/^\d*$/'], 'graph_version' => ['nullable', 'string', 'regex:/^v\d{1,3}\.\d$/']],
            'linkedin' => ['api_version' => ['nullable', 'string', 'regex:/^20\d{4}$/']],
            default => [],
        };
        $data = $request->validate([
            // Blank keeps the saved ID (to change only the secret or an option).
            'client_id' => [SocialAppCredential::where('provider', $provider)->exists() ? 'nullable' : 'required', 'string', 'max:500', 'regex:/^\S+$/'],
            'client_secret' => ['nullable', 'string', 'max:1000', 'regex:/^\S+$/'],
            'options' => ['nullable', 'array'],
            ...collect($versionRule)->mapWithKeys(fn ($rules, $k) => ["options.{$k}" => $rules])->all(),
        ], [
            'client_id.regex' => 'The client ID has spaces in it. Copy it again without spaces.',
            'client_secret.regex' => 'The client secret has spaces in it. Copy it again without spaces.',
            'options.graph_version.regex' => 'Use the form v24.0.',
            'options.api_version.regex' => 'Use the form 202611 (year and month).',
            'options.config_id.regex' => 'The configuration ID is a number.',
        ]);

        $result = $this->credentials->save($provider, trim((string) ($data['client_id'] ?? '')), isset($data['client_secret']) ? trim($data['client_secret']) : null, (array) ($data['options'] ?? []), $request->user());
        $message = $result['check']['message'].($result['reconnect'] ? " {$result['reconnect']} connected account(s) need Reconnect to use the new app." : '');

        return $this->success(message: $message, data: ['provider' => $provider, 'check' => $result['check'], 'reconnect' => $result['reconnect']]);
    }

    public function removeApp(Request $request, string $provider): JsonResponse
    {
        $reconnect = $this->credentials->remove($provider, $request->user());
        $source = SocialOAuth::provider($provider)['source'];

        return $this->success(
            message: $source === 'server' ? 'Saved keys removed. The keys in the server settings apply again.' : 'Saved keys removed.',
            data: ['provider' => $provider, 'source' => $source, 'reconnect' => $reconnect],
        );
    }

    /** Team members an admin asked to do the social setup (admins only). */
    public function assignees(): JsonResponse
    {
        $assignees = SocialSetupAssignee::with(['user:id,name,email', 'assignedBy:id,name'])->latest()->get();
        $taken = $assignees->pluck('user_id')->all();

        return $this->success(message: 'Social setup assignees.', data: [
            'assignees' => $assignees->map(fn (SocialSetupAssignee $a) => [
                'userId' => $a->user_id,
                'name' => $a->user?->name,
                'email' => $a->user?->email,
                'note' => $a->note,
                'assignedBy' => $a->assignedBy?->name,
                'assignedAt' => $a->created_at?->toIso8601String(),
            ])->values(),
            // Active members who aren't admins (admins can already do the setup).
            'candidates' => User::query()->where('status', User::STATUS_ACTIVE)
                ->whereHas('roles', fn ($q) => $q->whereIn('name', [Roles::SUPERVISOR, Roles::STAFF]))
                ->whereDoesntHave('roles', fn ($q) => $q->where('name', Roles::ADMIN))
                ->whereNotIn('id', $taken)->orderBy('name')->get(['id', 'name', 'email'])
                ->map(fn (User $u) => ['userId' => $u->id, 'name' => $u->name, 'email' => $u->email])->values(),
        ]);
    }

    public function assign(Request $request): JsonResponse
    {
        $data = $request->validate([
            'user_id' => ['required', 'integer', 'exists:users,id'],
            'note' => ['nullable', 'string', 'max:1000'],
        ]);
        $member = User::findOrFail($data['user_id']);
        if (! $member->isActive() || ! $member->hasAnyRole(Roles::ALL)) {
            throw ValidationException::withMessages(['user_id' => ['Pick an active member of the team.']]);
        }
        if ($member->hasRole(Roles::ADMIN)) {
            throw ValidationException::withMessages(['user_id' => ["{$member->name} is an admin and can already set this up."]]);
        }

        $note = trim((string) ($data['note'] ?? '')) ?: null;
        $assignee = SocialSetupAssignee::updateOrCreate(['user_id' => $member->id], ['assigned_by' => $request->user()->id, 'note' => $note]);
        BusinessSettingChange::create([
            'group' => 'social_setup', 'key' => 'assignee', 'old_value' => null,
            'new_value' => ['change' => 'Assigned', 'user' => $member->name], 'user_id' => $request->user()->id, 'created_at' => now(),
        ]);
        $member->notify(new SocialSetupAssignedNotification((string) $request->user()->name, $note));

        return $this->success(message: "{$member->name} can now set up social media and has been emailed.", data: ['userId' => $assignee->user_id]);
    }

    public function unassign(Request $request, User $user): JsonResponse
    {
        $deleted = SocialSetupAssignee::where('user_id', $user->id)->delete();
        if ($deleted) {
            BusinessSettingChange::create([
                'group' => 'social_setup', 'key' => 'assignee', 'old_value' => ['user' => $user->name],
                'new_value' => ['change' => 'Removed', 'user' => $user->name], 'user_id' => $request->user()->id, 'created_at' => now(),
            ]);
        }

        return $this->success(message: "{$user->name} no longer has access to the social setup.", data: ['userId' => $user->id]);
    }

    public function sync(SocialAccount $account): JsonResponse
    {
        SyncSocialAccountJob::dispatch($account->id, (int) config('social_accounts.daily_days'));

        return $this->success(message: 'Sync queued. Figures update in a minute or two.', data: ['id' => $account->id]);
    }

    /** Count an account in Analytics, or leave it out (it keeps syncing). */
    public function update(Request $request, SocialAccount $account): JsonResponse
    {
        $data = $request->validate(['tracked' => ['required', 'boolean']]);
        $this->service->setTracked($account, (bool) $data['tracked']);

        return $this->success(
            message: $account->tracked ? ($account->name ?? 'The account').' now counts in Analytics.' : ($account->name ?? 'The account').' is left out of Analytics.',
            data: ['id' => $account->id, 'tracked' => (bool) $account->tracked],
        );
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
