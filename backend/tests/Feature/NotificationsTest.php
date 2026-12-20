<?php

namespace Tests\Feature;

use App\Models\AppNotification;
use App\Models\User;
use App\Notifications\Channels\InAppChannel;
use App\Notifications\SocialAccountAlertNotification;
use App\Services\Notification\NotificationService;
use App\Support\Roles;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * The bell: /api/v1/notifications and the events that fill it.
 */
class NotificationsTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
    }

    private function user(string $role = Roles::ADMIN, string $name = 'Ada'): User
    {
        $user = User::factory()->create(['name' => $name]);
        $user->assignRole($role);

        return $user;
    }

    private function notify(User $user, array $payload = []): AppNotification
    {
        return app(NotificationService::class)->store($user, array_merge([
            'type' => 'lead.assigned',
            'category' => 'lead',
            'title' => 'Lead assigned',
            'message' => 'Someone gave you a lead.',
            'action_url' => '/crm/leads?leadId=1',
        ], $payload));
    }

    public function test_requires_authentication(): void
    {
        $this->getJson('/api/v1/notifications')->assertUnauthorized();
    }

    public function test_lists_only_the_users_own_notifications_newest_first(): void
    {
        $me = $this->user();
        $other = $this->user(Roles::STAFF, 'Bola');
        $first = $this->notify($me, ['title' => 'First']);
        $second = $this->notify($me, ['title' => 'Second']);
        $this->notify($other, ['title' => 'Not mine']);

        Sanctum::actingAs($me);
        $this->getJson('/api/v1/notifications')
            ->assertOk()
            ->assertJsonPath('data.pagination.total', 2)
            ->assertJsonPath('data.items.0.id', $second->id)
            ->assertJsonPath('data.items.1.id', $first->id)
            ->assertJsonPath('data.items.0.is_read', false);

        $this->getJson('/api/v1/notifications/unread-count')->assertOk()->assertJsonPath('data.unread_count', 2);
    }

    public function test_mark_read_mark_all_and_delete_touch_only_own_rows(): void
    {
        $me = $this->user();
        $other = $this->user(Roles::STAFF, 'Bola');
        $a = $this->notify($me);
        $b = $this->notify($me);
        $theirs = $this->notify($other);

        Sanctum::actingAs($me);
        $this->patchJson('/api/v1/notifications/read', ['notification_ids' => [$a->id, $theirs->id]])
            ->assertOk()->assertJsonPath('data.updated', 1);
        $this->assertNull($theirs->fresh()->read_at);

        $this->getJson('/api/v1/notifications?is_read=0')->assertOk()->assertJsonPath('data.pagination.total', 1);

        $this->patchJson('/api/v1/notifications/read-all')->assertOk()->assertJsonPath('data.updated', 1);
        $this->assertNotNull($b->fresh()->read_at);

        $this->deleteJson("/api/v1/notifications/{$theirs->id}")->assertNotFound();
        $this->deleteJson("/api/v1/notifications/{$a->id}")->assertOk();
        $this->assertDatabaseMissing('app_notifications', ['id' => $a->id]);
    }

    public function test_only_same_site_paths_are_stored_as_links(): void
    {
        $me = $this->user();

        $this->assertNull($this->notify($me, ['action_url' => 'https://evil.example/x'])->action_url);
        $this->assertNull($this->notify($me, ['action_url' => '//evil.example'])->action_url);
        $this->assertSame('/settings/whatsapp', $this->notify($me, ['action_url' => '/settings/whatsapp'])->action_url);
    }

    public function test_role_notifications_reach_active_users_with_the_role(): void
    {
        $admin = $this->user(Roles::ADMIN, 'Admin');
        $supervisor = $this->user(Roles::SUPERVISOR, 'Sup');
        $staff = $this->user(Roles::STAFF, 'Staff');
        $suspended = $this->user(Roles::ADMIN, 'Gone');
        $suspended->forceFill(['status' => User::STATUS_SUSPENDED])->save();

        $sent = app(NotificationService::class)->notifyCompanyRoles(1, ['owner', 'supervisor'], ['title' => 'Hi', 'message' => 'x'], [$supervisor->id]);

        $this->assertSame(1, $sent);
        $this->assertDatabaseHas('app_notifications', ['user_id' => $admin->id]);
        $this->assertDatabaseMissing('app_notifications', ['user_id' => $supervisor->id]);
        $this->assertDatabaseMissing('app_notifications', ['user_id' => $staff->id]);
        $this->assertDatabaseMissing('app_notifications', ['user_id' => $suspended->id]);
    }

    public function test_assigning_a_lead_to_someone_else_notifies_them_once(): void
    {
        $admin = $this->user(Roles::ADMIN, 'Ada');
        $rep = $this->user(Roles::STAFF, 'Bola');

        Sanctum::actingAs($admin);
        $lead = $this->postJson('/api/v1/crm/leads', ['name' => 'Chidi', 'company_name' => 'Kano Foods', 'assigned_to_user_id' => $rep->id])
            ->assertCreated()->json('data.lead');

        $notification = AppNotification::query()->where('user_id', $rep->id)->sole();
        $this->assertSame('/crm/leads?leadId='.$lead['id'], $notification->action_url);
        $this->assertStringContainsString('Ada assigned Chidi (Kano Foods) to you.', $notification->message);

        // Editing other fields does not notify again; the admin's own leads never notify them.
        $this->patchJson("/api/v1/crm/leads/{$lead['id']}", ['company_name' => 'Kano Foods Ltd'])->assertOk();
        $this->patchJson("/api/v1/crm/leads/{$lead['id']}", ['assigned_to_user_id' => $admin->id])->assertOk();
        $this->assertSame(1, AppNotification::query()->where('user_id', $rep->id)->count());
        $this->assertSame(0, AppNotification::query()->where('user_id', $admin->id)->count());
    }

    public function test_email_alerts_also_land_in_the_bell(): void
    {
        $admin = $this->user();
        $alert = new SocialAccountAlertNotification('LinkedIn disconnected', 'Reconnect it to keep analytics current.', 'Reconnect', '/settings/social-accounts');

        $this->assertContains(InAppChannel::class, $alert->via($admin));
        app(InAppChannel::class)->send($admin, $alert);

        $this->assertDatabaseHas('app_notifications', [
            'user_id' => $admin->id,
            'type' => 'social.account_alert',
            'title' => 'LinkedIn disconnected',
            'action_url' => '/settings/social-accounts',
        ]);
    }
}
