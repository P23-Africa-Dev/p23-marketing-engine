<?php

namespace Tests\Feature\Customers;

use App\Legacy\Sync\LegacyUpserter;
use App\Models\Crm\CrmLead;
use App\Models\Customers\Customer;
use App\Models\Customers\CustomerActivity;
use App\Models\Customers\CustomerEngagement;
use App\Models\Customers\LegacyLink;
use App\Notifications\NewWebsiteLeadNotification;
use App\Support\Roles;
use Illuminate\Support\Facades\Notification;

class LegacyIntakeTest extends CustomersTestCase
{
    private function upsert(string $resource, array $row): void
    {
        app(LegacyUpserter::class)->upsert($resource, [array_merge([
            'created_at' => '2026-11-20 10:00:00',
            'updated_at' => '2026-11-20 10:00:00',
        ], $row)]);
    }

    private function contact(int $id, array $overrides = []): void
    {
        $this->upsert('contact_submissions', array_merge([
            'id' => $id,
            'name' => 'Ama Mensah',
            'company_name' => 'Savanna Agro',
            'email' => 'ama@savannaagro.com',
            'phone' => '24 123 4567',
            'country_code' => '+233',
            'services' => json_encode(['Market Entry & Expansion', 'Finding & Verifying Distributors']),
            'message' => 'We want to enter Nigeria with our cocoa products.',
            'budget_range' => 4000,
            'status' => 'submitted',
            'ip_address' => '1.2.3.4',
            'keystroke_count' => 812,
            'submitted_at' => '2026-11-20 10:00:00',
            'project_details' => json_encode([
                'role' => 'CEO', 'industry' => 'Agriculture', 'company_website' => 'https://savannaagro.com',
                'expansion_markets' => ['Nigeria', 'Ghana'], 'start_timeline' => 'Within the next month',
                'budget_currency' => 'GBP',
                'discovery_request' => ['preferred_date' => '2026-12-20', 'preferred_time' => '10:00', 'timezone' => 'WAT', 'status' => 'requested'],
            ]),
        ], $overrides));
    }

    public function test_submitted_contact_form_becomes_one_hot_crm_lead(): void
    {
        $this->contact(11);

        $lead = CrmLead::query()->sole();
        $this->assertSame('Ama Mensah', $lead->name);
        $this->assertSame('ama@savannaagro.com', $lead->email);
        $this->assertSame('+233 24 123 4567', $lead->phone);
        $this->assertSame('website', $lead->source);
        $this->assertSame('website_form', $lead->capture_method);
        $this->assertSame('b2b_market_entry', $lead->engine);
        $this->assertSame('high', $lead->priority);
        $this->assertTrue($lead->is_hot);
        $this->assertSame('GBP', $lead->budget_currency);
        $this->assertSame(['Nigeria', 'Ghana'], $lead->meta['expansion_markets']);
        $this->assertArrayNotHasKey('ip_address', $lead->meta);
        $this->assertSame(1, $lead->activities()->where('type', 'enquiry')->count());
        $this->assertNotNull($lead->activities()->where('type', 'follow_up')->value('due_at'));

        // Re-delivery of the same record changes nothing.
        $this->contact(11, ['updated_at' => '2026-11-21 10:00:00']);
        $this->assertSame(1, CrmLead::query()->count());
        $this->assertSame(2, $lead->activities()->count());
        $this->assertSame('created', LegacyLink::query()->sole()->outcome);
    }

    public function test_budget_routes_priority_and_drafts_are_ignored(): void
    {
        $this->contact(12, ['email' => 'low@one.com', 'phone' => '20 111 1111', 'budget_range' => 900, 'project_details' => null]);
        $this->contact(13, ['email' => 'mid@two.com', 'phone' => '20 222 2222', 'budget_range' => 2000, 'project_details' => null]);
        $this->contact(14, ['email' => 'draft@three.com', 'status' => 'draft']);

        $this->assertSame('low', CrmLead::query()->where('email', 'low@one.com')->value('priority'));
        $this->assertSame('medium', CrmLead::query()->where('email', 'mid@two.com')->value('priority'));
        $this->assertSame(0, CrmLead::query()->where('email', 'draft@three.com')->count());
        $this->assertSame('skipped', LegacyLink::query()->where('legacy_id', 14)->value('outcome'));
    }

    public function test_duplicate_email_adds_an_activity_to_the_existing_lead(): void
    {
        $this->as($this->user());
        $existing = $this->createLead(['email' => 'ama@savannaagro.com', 'company_name' => 'Savanna Agro', 'website' => null]);
        $this->contact(15);

        $this->assertSame(1, CrmLead::query()->count());
        $lead = CrmLead::query()->find($existing['id']);
        $this->assertTrue($lead->is_hot);
        $this->assertStringStartsWith('New website enquiry', $lead->activities()->where('type', 'enquiry')->value('title'));
        $this->assertSame('merged', LegacyLink::query()->sole()->outcome);
    }

    public function test_enquiry_from_an_existing_customer_creates_an_expansion_lead(): void
    {
        $this->as($this->user());
        $lead = $this->createLead(['email' => 'cfo@savannaagro.com', 'company_name' => 'Savanna Agro', 'website' => 'savannaagro.com']);
        $this->winLead($lead['id']);
        $customer = Customer::query()->sole();

        $this->contact(16);
        $expansion = CrmLead::query()->where('email', 'ama@savannaagro.com')->sole();
        $this->assertSame($customer->id, $expansion->customer_id);
        $this->assertSame(1, CustomerActivity::query()->where('customer_id', $customer->id)->where('title', 'Customer submitted a new enquiry')->count());
    }

    public function test_paid_consultation_creates_a_customer_and_keeps_the_market_entry_lead_open(): void
    {
        $this->contact(20);
        $this->upsert('consultation_applications', [
            'id' => 5, 'name' => 'Ama Mensah', 'email' => 'ama@savannaagro.com', 'company' => 'Savanna Agro',
            'industry' => 'Agriculture', 'status' => 'paid', 'selected_goals' => json_encode(['Expand into new markets']),
            'desired_outcomes' => json_encode(['contact_submission_id' => 20]),
        ]);
        $this->upsert('consultation_payments', [
            'id' => 9, 'consultation_application_id' => 5, 'payment_method' => 'stripe', 'payment_reference' => 'pi_1',
            'amount' => '75.00', 'currency' => 'GBP', 'status' => 'successful', 'paid_at' => '2026-11-22 09:00:00',
        ]);

        $customer = Customer::query()->sole();
        $this->assertSame('Savanna Agro', $customer->name);
        $engagement = CustomerEngagement::query()->sole();
        $this->assertSame('legacy_consultation', $engagement->source);
        $this->assertSame('paid_programmes', $engagement->engine);
        $this->assertSame('GBP', $engagement->currency);
        $this->assertEquals(95.25, (float) $engagement->value_usd);
        $this->assertNull($engagement->crm_lead_id);

        $lead = CrmLead::query()->sole();
        $this->assertSame($customer->id, $lead->customer_id);
        $this->assertNull($lead->converted_at);
        $this->assertSame(1, $lead->activities()->where('title', 'Consultation paid')->count());

        // A scheduled session lands on the customer's timeline.
        $this->upsert('scheduled_sessions', [
            'id' => 3, 'consultation_application_id' => 5, 'session_date' => '2026-11-25', 'session_time' => '14:00',
            'timezone' => 'WAT', 'status' => 'scheduled',
        ]);
        $this->assertSame(1, $customer->activities()->where('type', 'meeting')->count());
    }

    public function test_approved_brn_becomes_a_membership_customer_and_closes_its_lead(): void
    {
        config(['customers.membership_tiers.gold' => 1500.0]);
        $this->upsert('brn_submissions', [
            'id' => 40, 'full_name' => 'Kofi Osei', 'email' => 'k.osei@baobabcapital.gh', 'company_name' => 'Baobab Capital',
            'country' => 'Ghana', 'position' => 'Managing Partner', 'status' => 'pending',
        ]);
        $lead = CrmLead::query()->sole();
        $this->assertSame('membership', $lead->engine);
        $this->assertSame('noel54', $lead->source);
        $this->assertSame(0, Customer::query()->count());

        $this->upsert('brn_submissions', [
            'id' => 40, 'full_name' => 'Kofi Osei', 'email' => 'k.osei@baobabcapital.gh', 'company_name' => 'Baobab Capital',
            'country' => 'Ghana', 'position' => 'Managing Partner', 'status' => 'approved', 'tier' => 'gold',
            'updated_at' => '2026-11-25 10:00:00',
        ]);

        $customer = Customer::query()->sole();
        $engagement = CustomerEngagement::query()->sole();
        $this->assertSame('membership', $engagement->engine);
        $this->assertSame('gold', $engagement->tier);
        $this->assertSame('term', $engagement->billing_type);
        $this->assertEquals(1500, (float) $engagement->value_usd);
        $this->assertSame($lead->id, $engagement->crm_lead_id);
        $this->assertNotNull($lead->fresh()->converted_at);
        $this->assertSame($customer->id, $lead->fresh()->customer_id);
        $this->assertSame(1, CustomerEngagement::query()->count());
    }

    public function test_funding_directory_buyer_is_a_lead_unless_already_a_customer(): void
    {
        $this->upsert('ultimate_funding_downloads', [
            'id' => 70, 'name' => 'Zainab Bello', 'email' => 'zainab@gmail.com', 'country' => 'Nigeria',
            'payment_completed' => 1, 'amount_paid' => '50.00', 'payment_status' => 'successful', 'payment_date' => '2026-11-20 08:00:00',
        ]);
        $this->assertSame(0, Customer::query()->count());
        $this->assertSame('funding_directory', CrmLead::query()->sole()->source);
    }

    public function test_seats_and_feedback_from_customer_contacts_become_signals(): void
    {
        $this->as($this->user());
        $lead = $this->createLead();
        $this->winLead($lead['id']);
        $customer = Customer::query()->sole();

        $this->upsert('events', ['id' => 2, 'title' => 'CFO Roundtable', 'event_date' => '2026-11-28']);
        $this->upsert('seats', ['id' => 300, 'event_id' => 2, 'name' => 'Folake Adeyemi', 'email' => 'f.adeyemi@techglobal.ng']);
        $this->upsert('seats', ['id' => 301, 'event_id' => 2, 'name' => 'Stranger', 'email' => 'someone@else.com']);
        $this->upsert('event_feedback', ['id' => 500, 'event_id' => 2, 'email' => 'f.adeyemi@techglobal.ng', 'rating' => '2', 'comments' => 'Too long']);

        $this->assertSame(1, $customer->activities()->where('type', 'event')->count());
        $this->assertSame('Booked a seat: CFO Roundtable', $customer->activities()->where('type', 'event')->value('title'));
        $this->assertSame(1, $customer->activities()->where('type', 'feedback')->count());
        // A booking from someone unknown becomes a new lead from Events.
        $this->assertSame(2, CrmLead::query()->count());
        $this->assertSame('event_seat', CrmLead::query()->where('email', 'someone@else.com')->value('capture_method'));
        $this->assertSame('sentiment', $customer->fresh()->health_breakdown['penalties'][0]['key']);
    }

    public function test_dry_run_writes_nothing_and_page_visits_are_never_imported(): void
    {
        config(['customers.intake.enabled' => false]);
        $this->contact(80);
        $this->assertSame(0, CrmLead::query()->count());
        config(['customers.intake.enabled' => true]);

        $this->artisan('legacy:intake', ['--dry-run' => true])->assertSuccessful();
        $this->assertSame(0, CrmLead::query()->count());
        $this->assertSame(0, LegacyLink::query()->count());

        $this->artisan('legacy:intake', ['resource' => ['contact_submissions']])->assertSuccessful();
        $this->assertSame(1, CrmLead::query()->count());
        $this->artisan('legacy:intake', ['resource' => ['page_visits']])->assertFailed();
    }

    public function test_legacy_links_endpoint_reports_where_records_went(): void
    {
        $this->contact(90);
        $this->as($this->user());
        $this->getJson('/api/v1/customers/legacy-links?resource=contact_submissions&ids=90,91')->assertOk()
            ->assertJsonPath('data.items.90.outcome', 'created')
            ->assertJsonPath('data.items.90.crm_lead.name', 'Ama Mensah');
    }

    public function test_website_leads_rotate_between_staff_and_the_rep_is_emailed(): void
    {
        Notification::fake();
        $this->user(Roles::ADMIN, 'Admin');
        $tunde = $this->user(Roles::STAFF, 'Tunde');
        $chidi = $this->user(Roles::STAFF, 'Chidi');
        $now = now()->toDateTimeString();

        $this->contact(101, ['email' => 'a@one.com', 'phone' => '20 100 0001', 'submitted_at' => $now]);
        $this->contact(102, ['email' => 'b@two.com', 'phone' => '20 100 0002', 'submitted_at' => $now]);
        $this->contact(103, ['email' => 'c@three.com', 'phone' => '20 100 0003', 'submitted_at' => $now]);

        $owners = CrmLead::query()->orderBy('id')->pluck('assigned_to_user_id')->all();
        $this->assertSame([$tunde->id, $chidi->id, $tunde->id], $owners);

        Notification::assertSentTo($tunde, NewWebsiteLeadNotification::class, 2);
        Notification::assertSentTo($chidi, NewWebsiteLeadNotification::class, function (NewWebsiteLeadNotification $n) {
            $mail = $n->toMail($n->lead->assignee);

            return $n->origin === 'website enquiry'
                && str_starts_with($mail->subject, '🔥 Hot website enquiry')
                && str_ends_with((string) $mail->actionUrl, '/crm/leads/'.$n->lead->id);
        });

        // Staff can now see the website lead they own.
        $this->as($chidi);
        $this->getJson('/api/v1/crm/leads')->assertOk()->assertJsonPath('data.pagination.total', 1);
    }

    public function test_falls_back_to_supervisors_and_old_records_are_assigned_silently(): void
    {
        Notification::fake();
        $supervisor = $this->user(Roles::SUPERVISOR, 'Sade');

        $this->contact(110, ['submitted_at' => now()->subMonths(2)->toDateTimeString()]);

        $this->assertSame($supervisor->id, CrmLead::query()->sole()->assigned_to_user_id);
        Notification::assertNothingSent();
    }

    public function test_backfill_command_assigns_owners_without_emailing(): void
    {
        Notification::fake();
        config(['customers.intake.enabled' => false]);
        $this->contact(120, ['submitted_at' => now()->toDateTimeString()]);
        config(['customers.intake.enabled' => true]);
        $staff = $this->user(Roles::STAFF, 'Tunde');

        $this->artisan('legacy:intake', ['resource' => ['contact_submissions']])->assertSuccessful();

        $this->assertSame($staff->id, CrmLead::query()->sole()->assigned_to_user_id);
        Notification::assertNothingSent();
    }

    public function test_leads_imported_before_assignment_get_an_owner_on_the_next_run(): void
    {
        Notification::fake();
        $this->contact(125);
        $this->assertNull(CrmLead::query()->sole()->assigned_to_user_id);

        $staff = $this->user(Roles::STAFF, 'Tunde');
        $this->artisan('legacy:intake', ['resource' => ['contact_submissions']])->assertSuccessful();

        $this->assertSame($staff->id, CrmLead::query()->sole()->assigned_to_user_id);
        Notification::assertNothingSent();
    }

    public function test_an_existing_customers_enquiry_goes_to_the_account_owner(): void
    {
        Notification::fake();
        $owner = $this->user(Roles::SUPERVISOR, 'Owner');
        $this->user(Roles::STAFF, 'Rotation');
        $this->as($owner);
        $won = $this->createLead(['email' => 'cfo@savannaagro.com', 'company_name' => 'Savanna Agro', 'website' => 'savannaagro.com']);
        $this->winLead($won['id']);

        $this->contact(130, ['submitted_at' => now()->toDateTimeString()]);

        $expansion = CrmLead::query()->where('email', 'ama@savannaagro.com')->sole();
        $this->assertSame($owner->id, $expansion->assigned_to_user_id);
        Notification::assertSentTo($owner, NewWebsiteLeadNotification::class);
    }

    public function test_a_bigger_budget_on_a_repeat_enquiry_raises_priority_but_never_lowers_it(): void
    {
        $this->contact(140, ['email' => 'grow@agro.com', 'phone' => '20 140 0000', 'budget_range' => 900, 'project_details' => null]);
        $lead = CrmLead::query()->sole();
        $this->assertSame('low', $lead->priority);

        // A second form from the same person with a discovery-call budget.
        $this->contact(141, ['email' => 'grow@agro.com', 'phone' => '20 140 0000', 'budget_range' => 6000, 'project_details' => null]);
        $lead->refresh();
        $this->assertSame(1, CrmLead::query()->count());
        $this->assertSame('high', $lead->priority);
        $this->assertTrue($lead->is_hot);
        $this->assertEquals(6000, (float) $lead->budget_amount);

        // The rep lowers it by hand; a smaller later enquiry changes neither priority nor budget.
        $lead->forceFill(['priority' => 'medium'])->saveQuietly();
        $this->contact(142, ['email' => 'grow@agro.com', 'phone' => '20 140 0000', 'budget_range' => 500, 'project_details' => null]);
        $this->assertSame('medium', $lead->fresh()->priority);
        $this->assertEquals(6000, (float) $lead->fresh()->budget_amount);
    }
}
