<?php

namespace Tests\Feature\Notifications;

use App\Models\AppNotification;
use App\Models\Crm\CrmLead;
use App\Models\EmailAccount;
use App\Models\User;
use App\Services\Crm\CrmLeadService;
use App\Services\Notification\OperationalAlerts;
use App\Support\OrgContext;
use App\Support\Roles;
use Tests\Feature\Customers\CustomersTestCase;

/** Bell alerts for a lead turning hot, new possible duplicates and a broken mailbox. */
class OperationalAlertsTest extends CustomersTestCase
{
    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        OrgContext::set(OrgContext::workspace());
        app(CrmLeadService::class)->ensureDefaults();
        $this->admin = $this->user();
    }

    /** @param array<string, mixed> $attributes */
    private function lead(array $attributes = []): CrmLead
    {
        static $n = 0;
        $n++;
        $lead = new CrmLead;
        $lead->forceFill(array_merge([
            'organization_id' => OrgContext::workspace()->id,
            'name' => 'Lead '.$n, 'email' => "alert{$n}@example.com",
            'source' => 'website', 'capture_method' => 'website_form', 'status' => 'new',
            'created_by_user_id' => $this->admin->id,
        ], $attributes))->save();

        return $lead;
    }

    private function alerts(User $user, string $type): int
    {
        return AppNotification::query()->where('user_id', $user->id)->where('type', $type)->count();
    }

    public function test_the_owner_hears_when_their_lead_turns_hot_and_admins_hear_when_nobody_owns_it(): void
    {
        $owner = $this->user(Roles::STAFF, 'Bayo');
        $supervisor = $this->user(Roles::SUPERVISOR, 'Sam');
        // Reloaded, as a later request would see them.
        $owned = $this->lead(['assigned_to_user_id' => $owner->id])->fresh();
        $unowned = $this->lead()->fresh();

        $owned->forceFill(['is_hot' => true, 'hot_trigger_reason' => 'Booked a meeting'])->save();
        $unowned->forceFill(['is_hot' => true])->save();
        // Saving a lead that is already hot is not news.
        $owned->forceFill(['summary' => 'Still hot'])->save();

        $this->assertSame(1, $this->alerts($owner, 'lead.turned_hot'));
        $this->assertStringContainsString('Booked a meeting', AppNotification::query()->where('user_id', $owner->id)->value('message'));
        $this->assertSame(1, $this->alerts($this->admin, 'lead.turned_hot'));
        $this->assertSame(1, $this->alerts($supervisor, 'lead.turned_hot'));
    }

    public function test_a_lead_created_hot_alerts_only_when_nobody_owns_it_and_backfills_stay_quiet(): void
    {
        $owner = $this->user(Roles::STAFF, 'Bayo');
        $this->lead(['is_hot' => true, 'assigned_to_user_id' => $owner->id]);
        $this->assertSame(0, $this->alerts($owner, 'lead.turned_hot'));

        $this->lead(['is_hot' => true]);
        $this->assertSame(1, $this->alerts($this->admin, 'lead.turned_hot'));

        OperationalAlerts::muted(fn () => $this->lead(['is_hot' => true]));
        $this->assertSame(1, $this->alerts($this->admin, 'lead.turned_hot'));
    }

    public function test_the_hourly_check_reports_new_possible_duplicates_once(): void
    {
        $supervisor = $this->user(Roles::SUPERVISOR, 'Sam');
        $staff = $this->user(Roles::STAFF, 'Tim');
        $this->lead(['email' => 'same@example.com']);
        $this->lead(['email' => 'Same@Example.com']);

        $this->artisan('crm:detect-duplicates')->assertSuccessful();
        $this->artisan('crm:detect-duplicates')->assertSuccessful();

        $this->assertSame(1, $this->alerts($this->admin, 'crm.duplicates_found'));
        $this->assertSame(1, $this->alerts($supervisor, 'crm.duplicates_found'));
        $this->assertSame(0, $this->alerts($staff, 'crm.duplicates_found'));
    }

    public function test_the_mailbox_owner_hears_once_when_it_breaks(): void
    {
        $rep = $this->user(Roles::STAFF, 'Bayo');
        $account = EmailAccount::query()->create([
            'company_id' => OrgContext::workspace()->id, 'user_id' => $rep->id,
            'provider' => 'microsoft', 'email' => 'bayo@p23.example', 'status' => 'active',
        ]);

        $account->update(['status' => 'expired', 'last_error_message' => 'Refresh token missing']);
        $account->update(['status' => 'error']);
        $this->assertSame(1, $this->alerts($rep, 'email.account_expired'));
        $this->assertSame(0, $this->alerts($rep, 'email.account_error'));

        $account->update(['status' => 'active']);
        $account->update(['status' => 'error', 'last_error_message' => 'IMAP login failed']);
        $this->assertSame(1, $this->alerts($rep, 'email.account_error'));
        $this->assertSame('/settings?section=email-accounts', AppNotification::query()->where('type', 'email.account_error')->value('action_url'));
    }
}
