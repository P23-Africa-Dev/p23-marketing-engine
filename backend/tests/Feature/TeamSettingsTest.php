<?php

namespace Tests\Feature;

use App\Models\TeamInvitation;
use App\Models\User;
use App\Notifications\TeamInvitationNotification;
use App\Support\Roles;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Settings › Organisation and Team against the Marketing Engine API.
 */
class TeamSettingsTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
        Notification::fake();
    }

    private function makeUser(string $role, string $email, array $attributes = []): User
    {
        $user = User::factory()->create(array_merge(['email' => $email], $attributes));
        $user->assignRole($role);

        return $user;
    }

    /** Invite as $actor and return the plain token from the emailed link. */
    private function inviteAndCaptureToken(User $actor, string $email, string $role = 'member'): string
    {
        Sanctum::actingAs($actor);
        $this->postJson('/api/v1/organizations/current/invitations', ['email' => $email, 'role' => $role])->assertCreated();

        $token = null;
        Notification::assertSentOnDemand(TeamInvitationNotification::class, function ($notification, $channels, $notifiable) use ($email, &$token) {
            if ($notifiable->routes['mail'] !== strtolower($email)) {
                return false;
            }
            $token = $notification->token;

            return true;
        });

        return $token;
    }

    // ---- Organisation ---------------------------------------------------------

    public function test_owner_and_admin_can_rename_the_workspace_and_me_reflects_it(): void
    {
        $owner = $this->makeUser(Roles::ADMIN, 'owner@p23africa.com');
        Sanctum::actingAs($owner);

        $this->patchJson('/api/v1/organizations/current', ['name' => '  P23 Africa Ltd  '])
            ->assertOk()
            ->assertJsonPath('data.name', 'P23 Africa Ltd')
            ->assertJsonPath('data.role', 'owner');

        $this->getJson('/api/v1/auth/me')
            ->assertOk()
            ->assertJsonPath('current_organization.name', 'P23 Africa Ltd')
            ->assertJsonPath('organizations.0.name', 'P23 Africa Ltd');

        Sanctum::actingAs($this->makeUser(Roles::SUPERVISOR, 'sup@p23africa.com'));
        $this->patchJson('/api/v1/organizations/current', ['name' => 'P23'])->assertOk();
    }

    public function test_members_cannot_rename_the_workspace_and_names_are_validated(): void
    {
        Sanctum::actingAs($this->makeUser(Roles::STAFF, 'staff@p23africa.com'));
        $this->patchJson('/api/v1/organizations/current', ['name' => 'Nope'])->assertForbidden();

        Sanctum::actingAs($this->makeUser(Roles::ADMIN, 'owner@p23africa.com'));
        $this->patchJson('/api/v1/organizations/current', ['name' => 'A'])->assertUnprocessable()->assertJsonValidationErrors('name');
        $this->patchJson('/api/v1/organizations/current', [])->assertUnprocessable()->assertJsonValidationErrors('name');
    }

    // ---- Members --------------------------------------------------------------

    public function test_everyone_can_list_members_with_owners_first_and_organization_roles(): void
    {
        $this->makeUser(Roles::STAFF, 'zed@p23africa.com', ['name' => 'Zed']);
        $this->makeUser(Roles::SUPERVISOR, 'amy@p23africa.com', ['name' => 'Amy']);
        $owner = $this->makeUser(Roles::ADMIN, 'owner@p23africa.com', ['name' => 'Olu']);
        User::factory()->create(['email' => 'norole@p23africa.com']); // no role: not in the team

        Sanctum::actingAs($this->makeUser(Roles::STAFF, 'bea@p23africa.com', ['name' => 'Bea']));

        $response = $this->getJson('/api/v1/organizations/current/members')->assertOk();

        $this->assertSame(['Olu', 'Amy', 'Bea', 'Zed'], array_column($response->json('data'), 'name'));
        $this->assertSame(['owner', 'admin', 'member', 'member'], array_column($response->json('data'), 'role'));
        $response->assertJsonPath('data.0.id', $owner->id)
            ->assertJsonStructure(['data' => [['id', 'name', 'email', 'avatar_url', 'role', 'status', 'joined_at']]]);
    }

    public function test_admin_can_promote_and_demote_a_member(): void
    {
        $staff = $this->makeUser(Roles::STAFF, 'staff@p23africa.com');
        Sanctum::actingAs($this->makeUser(Roles::SUPERVISOR, 'sup@p23africa.com'));

        $this->patchJson("/api/v1/organizations/current/members/{$staff->id}", ['role' => 'admin'])
            ->assertOk()->assertJsonPath('data.role', 'admin');
        $this->assertTrue($staff->fresh()->hasRole(Roles::SUPERVISOR));
        $this->assertFalse($staff->fresh()->hasRole(Roles::STAFF));

        $this->patchJson("/api/v1/organizations/current/members/{$staff->id}", ['role' => 'member'])
            ->assertOk()->assertJsonPath('data.role', 'member');
        $this->assertSame([Roles::STAFF], $staff->fresh()->getRoleNames()->all());

        $this->patchJson("/api/v1/organizations/current/members/{$staff->id}", ['role' => 'owner'])
            ->assertUnprocessable()->assertJsonValidationErrors('role');
    }

    public function test_owners_and_yourself_cannot_be_changed_or_removed_and_members_cannot_manage(): void
    {
        $owner = $this->makeUser(Roles::ADMIN, 'owner@p23africa.com');
        $sup = $this->makeUser(Roles::SUPERVISOR, 'sup@p23africa.com');
        $staff = $this->makeUser(Roles::STAFF, 'staff@p23africa.com');

        Sanctum::actingAs($sup);
        $this->patchJson("/api/v1/organizations/current/members/{$owner->id}", ['role' => 'member'])->assertForbidden();
        $this->deleteJson("/api/v1/organizations/current/members/{$owner->id}")->assertForbidden();
        $this->patchJson("/api/v1/organizations/current/members/{$sup->id}", ['role' => 'member'])->assertUnprocessable();
        $this->deleteJson("/api/v1/organizations/current/members/{$sup->id}")->assertUnprocessable();

        Sanctum::actingAs($staff);
        $this->patchJson("/api/v1/organizations/current/members/{$sup->id}", ['role' => 'member'])->assertForbidden();
        $this->deleteJson("/api/v1/organizations/current/members/{$sup->id}")->assertForbidden();

        $this->assertTrue($owner->fresh()->hasRole(Roles::ADMIN));
        $this->assertTrue($sup->fresh()->hasRole(Roles::SUPERVISOR));
    }

    public function test_removing_a_member_signs_them_out_blocks_sign_in_and_hides_them(): void
    {
        $owner = $this->makeUser(Roles::ADMIN, 'owner@p23africa.com');
        $staff = $this->makeUser(Roles::STAFF, 'staff@p23africa.com');
        $staff->createToken('device');

        Sanctum::actingAs($owner);
        $this->deleteJson("/api/v1/organizations/current/members/{$staff->id}")->assertOk();

        $staff->refresh();
        $this->assertSame(User::STATUS_SUSPENDED, $staff->status);
        $this->assertCount(0, $staff->getRoleNames());
        $this->assertSame(0, $staff->tokens()->count());
        $this->assertNotContains('staff@p23africa.com', array_column($this->getJson('/api/v1/organizations/current/members')->json('data'), 'email'));

        $this->postJson('/api/v1/auth/login', ['email' => 'staff@p23africa.com', 'password' => 'password'])->assertForbidden();
    }

    // ---- Invitations ----------------------------------------------------------

    public function test_admin_invites_and_the_email_link_previews_and_accepts_into_a_signed_in_session(): void
    {
        $sup = $this->makeUser(Roles::SUPERVISOR, 'sup@p23africa.com', ['name' => 'Sam']);
        $token = $this->inviteAndCaptureToken($sup, 'New.Person@Example.com', 'admin');

        $invitation = TeamInvitation::query()->sole();
        $this->assertSame('new.person@example.com', $invitation->email);
        $this->assertSame(Roles::SUPERVISOR, $invitation->role);
        $this->assertNotSame($token, $invitation->token_hash);

        $this->getJson('/api/v1/organizations/current/invitations')
            ->assertOk()
            ->assertJsonPath('data.0.email', 'new.person@example.com')
            ->assertJsonPath('data.0.role', 'admin')
            ->assertJsonPath('data.0.status', 'pending');

        $mail = (new TeamInvitationNotification($invitation, $token, 'P23 Africa', 'Sam'))->toMail(new \stdClass);
        $this->assertStringContainsString('/onboarding/internal?token='.$token, $mail->actionUrl);

        $this->postJson('/api/v1/invitations/preview', ['token' => $token])
            ->assertOk()
            ->assertJsonPath('data.email', 'new.person@example.com')
            ->assertJsonPath('data.role', 'admin')
            ->assertJsonPath('data.organization.name', 'P23 Africa');

        $this->postJson('/api/v1/invitations/accept', [
            'token' => $token, 'name' => 'New Person', 'password' => 'secret123', 'password_confirmation' => 'secret123',
        ])
            ->assertCreated()
            ->assertJsonStructure(['token', 'token_type', 'user' => ['id', 'email', 'organization_role'], 'organization' => ['id', 'name']])
            ->assertJsonPath('user.email', 'new.person@example.com')
            ->assertJsonPath('user.organization_role', 'admin');

        $user = User::query()->where('email', 'new.person@example.com')->sole();
        $this->assertTrue($user->hasRole(Roles::SUPERVISOR));
        $this->assertNotNull($invitation->fresh()->accepted_at);
        $this->getJson('/api/v1/organizations/current/invitations')->assertOk()->assertJsonCount(0, 'data');

        // The link works once; the new password signs in.
        $this->postJson('/api/v1/invitations/preview', ['token' => $token])->assertNotFound();
        $this->postJson('/api/v1/auth/login', ['email' => 'new.person@example.com', 'password' => 'secret123'])->assertOk();
    }

    public function test_inviting_validates_and_refuses_existing_members(): void
    {
        $owner = $this->makeUser(Roles::ADMIN, 'owner@p23africa.com');
        $this->makeUser(Roles::STAFF, 'staff@p23africa.com');
        Sanctum::actingAs($owner);

        $this->postJson('/api/v1/organizations/current/invitations', ['email' => 'Staff@p23africa.com', 'role' => 'member'])
            ->assertUnprocessable()->assertJsonValidationErrors('email');
        $this->postJson('/api/v1/organizations/current/invitations', ['email' => 'not-an-email', 'role' => 'member'])
            ->assertUnprocessable()->assertJsonValidationErrors('email');
        $this->postJson('/api/v1/organizations/current/invitations', ['email' => 'x@example.com', 'role' => 'owner'])
            ->assertUnprocessable()->assertJsonValidationErrors('role');

        Sanctum::actingAs($this->makeUser(Roles::STAFF, 'other@p23africa.com'));
        $this->postJson('/api/v1/organizations/current/invitations', ['email' => 'x@example.com', 'role' => 'member'])->assertForbidden();
        $this->getJson('/api/v1/organizations/current/invitations')->assertOk();

        Notification::assertNothingSent();
    }

    public function test_inviting_the_same_email_again_reuses_the_invitation_and_old_links_stop_working(): void
    {
        $owner = $this->makeUser(Roles::ADMIN, 'owner@p23africa.com');
        Sanctum::actingAs($owner);

        $this->postJson('/api/v1/organizations/current/invitations', ['email' => 'x@example.com', 'role' => 'member'])->assertCreated();
        $first = TeamInvitation::query()->sole()->token_hash;
        $this->postJson('/api/v1/organizations/current/invitations', ['email' => 'x@example.com', 'role' => 'admin'])->assertCreated();

        $invitation = TeamInvitation::query()->sole();
        $this->assertSame(Roles::SUPERVISOR, $invitation->role);
        $this->assertNotSame($first, $invitation->token_hash);
    }

    public function test_resend_issues_a_new_link_and_revoke_invalidates_it(): void
    {
        $owner = $this->makeUser(Roles::ADMIN, 'owner@p23africa.com');
        $oldToken = $this->inviteAndCaptureToken($owner, 'x@example.com');
        $invitation = TeamInvitation::query()->sole();

        $this->postJson("/api/v1/organizations/current/invitations/{$invitation->id}/resend")->assertOk();
        Notification::assertSentOnDemandTimes(TeamInvitationNotification::class, 2);
        $this->postJson('/api/v1/invitations/preview', ['token' => $oldToken])->assertNotFound();

        $this->deleteJson("/api/v1/organizations/current/invitations/{$invitation->id}")->assertOk();
        $this->assertNotNull($invitation->fresh()->revoked_at);
        $this->getJson('/api/v1/organizations/current/invitations')->assertJsonCount(0, 'data');
        $this->postJson("/api/v1/organizations/current/invitations/{$invitation->id}/resend")->assertUnprocessable();
    }

    public function test_expired_revoked_and_unknown_links_are_rejected(): void
    {
        $owner = $this->makeUser(Roles::ADMIN, 'owner@p23africa.com');
        $token = $this->inviteAndCaptureToken($owner, 'x@example.com');

        $this->travel(TeamInvitation::TTL_DAYS + 1)->days();

        $accept = ['token' => $token, 'name' => 'X Person', 'password' => 'secret123', 'password_confirmation' => 'secret123'];
        $this->postJson('/api/v1/invitations/preview', ['token' => $token])->assertNotFound();
        $this->postJson('/api/v1/invitations/accept', $accept)->assertUnprocessable()->assertJsonValidationErrors('token');
        $this->postJson('/api/v1/invitations/preview', ['token' => 'nope'])->assertNotFound();
        $this->assertNull(User::query()->where('email', 'x@example.com')->first());
    }

    public function test_accept_validates_name_and_password(): void
    {
        $owner = $this->makeUser(Roles::ADMIN, 'owner@p23africa.com');
        $token = $this->inviteAndCaptureToken($owner, 'x@example.com');

        $this->postJson('/api/v1/invitations/accept', ['token' => $token, 'name' => 'X', 'password' => 'short', 'password_confirmation' => 'other'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['name', 'password']);
        $this->postJson('/api/v1/invitations/accept', ['token' => $token, 'name' => 'X Person', 'password' => 'lettersonly', 'password_confirmation' => 'lettersonly'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('password');

        $this->assertNull(TeamInvitation::query()->sole()->accepted_at);
    }

    public function test_a_removed_member_can_be_invited_back(): void
    {
        $owner = $this->makeUser(Roles::ADMIN, 'owner@p23africa.com');
        $staff = $this->makeUser(Roles::STAFF, 'staff@p23africa.com');
        Sanctum::actingAs($owner);
        $this->deleteJson("/api/v1/organizations/current/members/{$staff->id}")->assertOk();

        $token = $this->inviteAndCaptureToken($owner, 'staff@p23africa.com');
        $this->postJson('/api/v1/invitations/accept', [
            'token' => $token, 'name' => 'Back Again', 'password' => 'secret123', 'password_confirmation' => 'secret123',
        ])->assertCreated()->assertJsonPath('user.id', $staff->id);

        $staff->refresh();
        $this->assertTrue($staff->isActive());
        $this->assertTrue($staff->hasRole(Roles::STAFF));
        $this->assertSame('Back Again', $staff->name);
    }

    public function test_team_endpoints_require_sign_in(): void
    {
        $this->getJson('/api/v1/organizations/current/members')->assertUnauthorized();
        $this->getJson('/api/v1/organizations/current/invitations')->assertUnauthorized();
        $this->patchJson('/api/v1/organizations/current', ['name' => 'X'])->assertUnauthorized();
    }
}
