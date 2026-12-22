<?php

namespace Tests\Feature\SocialAccounts;

use App\Models\Settings\BusinessSettingChange;
use App\Models\Social\SocialAccount;
use App\Models\Social\SocialAppCredential;
use App\Models\User;
use App\Notifications\SocialSetupAssignedNotification;
use App\Services\SocialAccounts\SocialOAuth;
use App\Support\OrgContext;
use App\Support\Roles;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Tests\Feature\Customers\CustomersTestCase;

/** Settings → Social accounts: app keys entered in the app, and assigning the setup to a team member. */
class SocialAppSetupTest extends CustomersTestCase
{
    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        foreach (['meta', 'google', 'linkedin', 'x', 'tiktok'] as $p) {
            config(["social_accounts.providers.{$p}.client_id" => '', "social_accounts.providers.{$p}.client_secret" => '']);
        }
        config(['marketing.frontend_url' => 'https://app.test']);
        OrgContext::set(OrgContext::workspace());
        $this->admin = $this->user();
        $this->as($this->admin);
    }

    private function fakeAccepted(): void
    {
        Http::fake([
            'graph.facebook.com/*' => Http::response(['access_token' => 'app|token', 'token_type' => 'bearer']),
            'open.tiktokapis.com/*' => Http::response(['access_token' => 'clt.x', 'expires_in' => 7200]),
            'oauth2.googleapis.com/*' => Http::response(['error' => 'invalid_grant', 'error_description' => 'Malformed auth code.'], 400),
            // A real app LinkedIn won't give an app token to: it knows the keys.
            'www.linkedin.com/*' => Http::response(['error' => 'access_denied', 'error_description' => 'This application is not allowed to create application tokens'], 401),
            'api.x.com/*' => Http::response(['error' => 'invalid_request', 'error_description' => 'Value passed for the authorization code was invalid.'], 400),
        ]);
    }

    public function test_linkedin_keys_are_checked_with_an_app_token_request(): void
    {
        Http::fake(['www.linkedin.com/*' => Http::sequence()
            ->push(['error' => 'invalid_client_id', 'error_description' => 'The passed in client_id is invalid'], 400)
            ->push(['error' => 'invalid_client', 'error_description' => 'Client authentication failed'], 401)
            ->push(['error' => 'access_denied', 'error_description' => 'This application is not allowed to create application tokens'], 401)]);

        // Unknown app.
        $this->putJson('/api/v1/social-accounts/apps/linkedin', ['client_id' => '86unknown', 'client_secret' => 'WPL_AP1.secret'])
            ->assertStatus(422)->assertJsonValidationErrors(['client_id']);
        // Known app, wrong secret.
        $this->putJson('/api/v1/social-accounts/apps/linkedin', ['client_id' => '86known', 'client_secret' => 'WPL_AP1.wrong'])
            ->assertStatus(422)->assertJsonValidationErrors(['client_id']);
        // Right keys: LinkedIn refuses an app token but recognised the app.
        $this->putJson('/api/v1/social-accounts/apps/linkedin', ['client_id' => '86known', 'client_secret' => 'WPL_AP1.right'])
            ->assertOk()->assertJsonPath('data.check.status', 'ok');
        Http::assertSent(fn ($r) => $r['grant_type'] === 'client_credentials');
    }

    public function test_saved_keys_set_the_provider_up_and_are_used_to_connect(): void
    {
        $this->fakeAccepted();
        $google = collect($this->getJson('/api/v1/social-accounts')->assertOk()->json('data.providers'))->firstWhere('key', 'google');
        $this->assertFalse($google['configured']);
        $this->assertSame('none', $google['source']);

        $this->putJson('/api/v1/social-accounts/apps/google', ['client_id' => '1234567890-abc.apps.googleusercontent.com', 'client_secret' => 'GOCSPX-secret-value'])
            ->assertOk()->assertJsonPath('data.check.status', 'ok');

        $google = collect($this->getJson('/api/v1/social-accounts')->json('data.providers'))->firstWhere('key', 'google');
        $this->assertTrue($google['configured']);
        $this->assertSame('settings', $google['source']);
        $this->assertSame('1234….com', $google['clientId']);
        $this->assertTrue($google['hasSecret']);
        $this->assertSame('Ada', $google['updatedBy']);

        $url = $this->getJson('/api/v1/social-accounts/oauth/google/authorize')->assertOk()->json('data.authorization_url');
        $this->assertStringContainsString('client_id=1234567890-abc.apps.googleusercontent.com', $url);
        $this->assertSame('GOCSPX-secret-value', SocialOAuth::provider('google')['client_secret']);
    }

    public function test_the_secret_is_encrypted_and_never_returned(): void
    {
        $this->fakeAccepted();
        $res = $this->putJson('/api/v1/social-accounts/apps/meta', ['client_id' => '987654321012', 'client_secret' => 'super-secret-value-1']);
        $this->assertStringNotContainsString('super-secret-value-1', $res->getContent());
        $this->assertStringNotContainsString('super-secret-value-1', $this->getJson('/api/v1/social-accounts')->getContent());
        $this->assertStringNotContainsString('super-secret-value-1', (string) DB::table('social_app_credentials')->value('client_secret'));
        $this->assertStringNotContainsString('super-secret-value-1', json_encode(BusinessSettingChange::all()->toArray()));
    }

    public function test_wrong_keys_are_refused_with_a_plain_message(): void
    {
        Http::fake(['oauth2.googleapis.com/*' => Http::response(['error' => 'invalid_client', 'error_description' => 'The OAuth client was not found.'], 401)]);
        $this->putJson('/api/v1/social-accounts/apps/google', ['client_id' => 'wrong-id', 'client_secret' => 'wrong'])
            ->assertStatus(422)->assertJsonPath('errors.client_id.0', 'YouTube did not recognise these keys. Check the client ID and secret were copied in full, from the same app.');
        $this->assertSame(0, SocialAppCredential::count());

        Http::fake(['graph.facebook.com/*' => Http::response(['error' => ['message' => 'Error validating client secret.', 'type' => 'OAuthException', 'code' => 1]], 400)]);
        $this->putJson('/api/v1/social-accounts/apps/meta', ['client_id' => '123', 'client_secret' => 'bad'])->assertStatus(422);
    }

    public function test_an_unclear_answer_saves_with_a_warning(): void
    {
        Http::fake(['www.linkedin.com/*' => Http::response('Service unavailable', 503)]);
        $this->putJson('/api/v1/social-accounts/apps/linkedin', ['client_id' => '86abcdefgh', 'client_secret' => 'WPL_AP1.secret', 'options' => ['api_version' => '202612']])
            ->assertOk()->assertJsonPath('data.check.status', 'warning');
        $this->assertSame('202612', SocialOAuth::provider('linkedin')['api_version']);
    }

    public function test_options_and_spaces_are_validated(): void
    {
        $this->fakeAccepted();
        $this->putJson('/api/v1/social-accounts/apps/meta', ['client_id' => '123 456', 'client_secret' => 's', 'options' => ['graph_version' => '24']])
            ->assertStatus(422)->assertJsonValidationErrors(['client_id', 'options.graph_version']);
        $this->putJson('/api/v1/social-accounts/apps/x', ['client_id' => 'abc'])->assertStatus(422)->assertJsonValidationErrors(['client_secret']);
    }

    public function test_a_blank_secret_keeps_the_saved_one_and_a_new_app_asks_accounts_to_reconnect(): void
    {
        $this->fakeAccepted();
        $this->putJson('/api/v1/social-accounts/apps/x', ['client_id' => 'x-app-one', 'client_secret' => 'x-secret'])->assertOk();
        $account = SocialAccount::create(['provider' => 'x', 'platform' => 'x', 'external_id' => '1', 'name' => 'P23', 'access_token' => 't', 'status' => 'connected']);

        // Same app, secret left blank: kept, nothing to reconnect.
        $this->putJson('/api/v1/social-accounts/apps/x', ['client_id' => 'x-app-one'])->assertOk()->assertJsonPath('data.reconnect', 0);
        $this->assertSame('x-secret', SocialOAuth::provider('x')['client_secret']);
        $this->assertSame('connected', $account->fresh()->status);

        // Blank ID keeps the saved app; only the secret changes.
        $this->putJson('/api/v1/social-accounts/apps/x', ['client_secret' => 'x-secret-new'])->assertOk()->assertJsonPath('data.reconnect', 0);
        $this->assertSame(['x-app-one', 'x-secret-new'], [SocialOAuth::provider('x')['client_id'], SocialOAuth::provider('x')['client_secret']]);

        $this->putJson('/api/v1/social-accounts/apps/x', ['client_id' => 'x-app-two', 'client_secret' => 'x-secret-2'])->assertOk()->assertJsonPath('data.reconnect', 1);
        $this->assertSame('reconnect', $account->fresh()->status);
        $this->assertStringContainsString('app keys were changed', (string) $account->fresh()->last_error);
    }

    public function test_removing_saved_keys_falls_back_to_the_server_keys(): void
    {
        $this->fakeAccepted();
        config(['social_accounts.providers.tiktok.client_id' => 'env-key', 'social_accounts.providers.tiktok.client_secret' => 'env-secret']);
        $this->assertSame('server', SocialOAuth::provider('tiktok')['source']);
        $this->putJson('/api/v1/social-accounts/apps/tiktok', ['client_id' => 'settings-key', 'client_secret' => 'settings-secret'])->assertOk();
        $this->assertSame('settings-key', SocialOAuth::provider('tiktok')['client_id']);

        $this->deleteJson('/api/v1/social-accounts/apps/tiktok')->assertOk()->assertJsonPath('data.source', 'server');
        $this->assertSame('env-key', SocialOAuth::provider('tiktok')['client_id']);
        $this->assertSame(['Keys saved', 'Keys removed'], BusinessSettingChange::where('group', 'social_apps')->orderBy('id')->get()->pluck('new_value.change')->all());
        // Not mixed into the Business rules change list.
        $this->assertSame([], $this->getJson('/api/v1/settings/rules/changes')->json('data'));
    }

    public function test_admins_assign_a_member_who_is_emailed_and_can_then_set_up(): void
    {
        $this->fakeAccepted();
        Notification::fake();
        $staff = $this->user(Roles::STAFF, 'Sam');

        $this->as($staff);
        $this->getJson('/api/v1/social-accounts')->assertForbidden();
        $this->putJson('/api/v1/social-accounts/apps/x', ['client_id' => 'a', 'client_secret' => 'b'])->assertForbidden();
        $this->getJson('/api/v1/auth/me')->assertJsonPath('user.can_manage_social', false);

        $this->as($this->admin);
        $this->assertSame('Sam', $this->getJson('/api/v1/social-accounts/assignees')->json('data.candidates.0.name'));
        $this->postJson('/api/v1/social-accounts/assignees', ['user_id' => $staff->id, 'note' => 'Please connect our pages this week.'])->assertOk();
        Notification::assertSentTo($staff, SocialSetupAssignedNotification::class, function (SocialSetupAssignedNotification $n) use ($staff) {
            $mail = $n->toMail($staff);

            return $n->setupUrl() === 'https://app.test/settings/social-accounts'
                && str_contains($mail->subject, 'Ada asked you to set up')
                && in_array('Their note: “Please connect our pages this week.”', $mail->introLines, true);
        });
        $this->assertSame('Sam', $this->getJson('/api/v1/social-accounts/assignees')->json('data.assignees.0.name'));
        $this->assertSame([], $this->getJson('/api/v1/social-accounts/assignees')->json('data.candidates'));

        $this->as($staff);
        $this->getJson('/api/v1/auth/me')->assertJsonPath('user.can_manage_social', true);
        $data = $this->getJson('/api/v1/social-accounts')->assertOk()->json('data');
        $this->assertFalse($data['canAssign']);
        $this->assertSame('Ada', $data['assignedToMe']['by']);
        $this->putJson('/api/v1/social-accounts/apps/x', ['client_id' => 'x-app', 'client_secret' => 'x-secret'])->assertOk();
        $this->getJson('/api/v1/social-accounts/oauth/x/authorize')->assertOk();
        // Only admins assign.
        $this->postJson('/api/v1/social-accounts/assignees', ['user_id' => $staff->id])->assertForbidden();
        $this->getJson('/api/v1/social-accounts/assignees')->assertForbidden();

        $this->as($this->admin);
        $this->deleteJson("/api/v1/social-accounts/assignees/{$staff->id}")->assertOk();
        $this->as($staff);
        $this->getJson('/api/v1/social-accounts')->assertForbidden();
        $this->assertSame(['Assigned', 'Removed'], BusinessSettingChange::where('group', 'social_setup')->orderBy('id')->get()->pluck('new_value.change')->all());
    }

    public function test_only_active_non_admin_members_can_be_assigned(): void
    {
        Notification::fake();
        $other = $this->user(Roles::ADMIN, 'Bea');
        $this->postJson('/api/v1/social-accounts/assignees', ['user_id' => $other->id])->assertStatus(422);
        $outsider = User::factory()->create();
        $this->postJson('/api/v1/social-accounts/assignees', ['user_id' => $outsider->id])->assertStatus(422);
        $suspended = $this->user(Roles::STAFF, 'Sid');
        $suspended->forceFill(['status' => 'suspended'])->save();
        $this->postJson('/api/v1/social-accounts/assignees', ['user_id' => $suspended->id])->assertStatus(422);
        Notification::assertNothingSent();
    }
}
