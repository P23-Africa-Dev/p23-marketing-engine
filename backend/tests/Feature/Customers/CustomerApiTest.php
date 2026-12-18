<?php

namespace Tests\Feature\Customers;

use App\Models\Automation\AutomationEvent;
use App\Models\Crm\CrmLead;
use App\Models\Crm\CrmReminder;
use App\Models\Customers\Customer;
use App\Models\Customers\CustomerContact;
use App\Models\Customers\CustomerEngagement;
use App\Support\Roles;

class CustomerApiTest extends CustomersTestCase
{
    /**
     * @return array<string, mixed>
     */
    private function addCustomer(array $payload = []): array
    {
        return $this->postJson('/api/v1/customers', array_merge([
            'name' => 'Kora Systems',
            'industry' => 'SaaS',
            'city' => 'Nairobi',
            'country' => 'Kenya',
            'website' => 'korasystems.co.ke',
            'engine' => 'paid_programmes',
            'product_name' => 'Executive Leadership Cohort',
            'value' => 8200,
            'currency' => 'GBP',
            'contacts' => [['name' => 'Wanjiku Mwangi', 'email' => 'wanjiku@korasystems.co.ke', 'role' => 'VP Operations']],
        ], $payload))->assertCreated()->json('data.customer');
    }

    public function test_requires_authentication(): void
    {
        $this->getJson('/api/v1/customers')->assertUnauthorized();
    }

    public function test_add_customer_list_facets_and_detail(): void
    {
        $this->as($this->user());
        $kora = $this->addCustomer();
        $this->addCustomer(['name' => 'Baobab Capital', 'country' => 'Ghana', 'website' => 'baobab.gh', 'engine' => 'membership',
            'product_name' => 'Gold membership', 'tier' => 'gold', 'value' => 1200, 'contacts' => []]);

        $this->assertSame('Kora Systems', $kora['name']);
        $this->assertSame(['paid_programmes'], $kora['engines']);
        $this->assertEquals(8200, $kora['lifetime_value_gbp']);
        $this->assertEquals(8200, $kora['ltv_90d_gbp']);
        $this->assertSame('onboarding', $kora['status']);
        $this->assertSame(1, $kora['deals_won']);
        $this->assertCount(1, $kora['contacts']);
        $this->assertSame(5, count($kora['health_breakdown']['components']));

        $list = $this->getJson('/api/v1/customers')->assertOk()->assertJsonPath('success', true);
        $this->assertSame(2, $list->json('data.pagination.total'));
        $this->assertSame(2, $list->json('data.facets.engines.all'));
        $this->assertSame(1, $list->json('data.facets.engines.membership'));
        $this->assertSame(['Ghana', 'Kenya'], $list->json('data.facets.countries'));

        $this->getJson('/api/v1/customers?engine=membership')->assertOk()
            ->assertJsonCount(1, 'data.items')->assertJsonPath('data.items.0.name', 'Baobab Capital')
            // Facets ignore their own filter.
            ->assertJsonPath('data.facets.engines.all', 2);
        $this->getJson('/api/v1/customers?q=wanjiku')->assertOk()->assertJsonCount(1, 'data.items');
        $this->getJson('/api/v1/customers?country=Ghana')->assertOk()->assertJsonCount(1, 'data.items');

        $this->getJson("/api/v1/customers/{$kora['id']}")->assertOk()
            ->assertJsonPath('data.customer.engagements.0.product_name', 'Executive Leadership Cohort')
            ->assertJsonPath('data.customer.engagements.0.source_label', 'Added manually');
    }

    public function test_adding_a_known_company_merges_into_the_existing_customer(): void
    {
        $this->as($this->user());
        $this->addCustomer();
        $response = $this->postJson('/api/v1/customers', [
            'name' => 'Kora Systems Ltd', 'engine' => 'membership', 'product_name' => 'Silver membership', 'value' => 500,
        ])->assertOk()->assertJsonPath('data.merged', true);

        $this->assertSame(1, Customer::query()->count());
        $this->assertSame(['paid_programmes', 'membership'], $response->json('data.customer.engines'));
        $this->assertEquals(8700, $response->json('data.customer.lifetime_value_gbp'));
    }

    public function test_overview_sends_a_hint_for_every_figure_quoting_the_current_rules(): void
    {
        $this->as($this->user());
        config(['customers.health.at_risk_below' => 72]);

        $definitions = $this->getJson('/api/v1/customers/overview')->assertOk()->json('data.definitions');

        foreach ([
            'customers.total', 'customers.engines', 'customers.active', 'customers.avgLtv',
            'customers.atRisk', 'customers.renewalDue', 'customers.col.ltv', 'customers.col.health', 'customers.col.status',
            'customers.col.lastActivity', 'customers.accountLtv', 'customers.dealsWon', 'customers.openOpps', 'customers.health',
            'customers.activeEngines', 'customers.timeline', 'customers.contacts',
        ] as $key) {
            $this->assertNotEmpty($definitions[$key]['what'] ?? null, $key);
            $this->assertNotEmpty($definitions[$key]['how'] ?? null, $key);
        }
        $this->assertStringContainsString('below 72', $definitions['customers.atRisk']['how']);
        // Churn is not tracked: no churn figure or hint is sent.
        $this->assertArrayNotHasKey('customers.churn', $definitions);
        $this->assertStringNotContainsStringIgnoringCase('churn', json_encode($this->getJson('/api/v1/customers/overview')->json('data')));
    }

    public function test_overview_kpis(): void
    {
        $this->as($this->user());
        $this->addCustomer();
        $this->addCustomer(['name' => 'Alpha Retail', 'website' => 'alpharetail.ng', 'country' => 'Nigeria', 'value' => 1800, 'contacts' => []]);

        $this->getJson('/api/v1/customers/overview')->assertOk()
            ->assertJsonPath('data.total_customers.value', 2)
            ->assertJsonPath('data.total_customers.new_this_period', 2)
            ->assertJsonPath('data.active_accounts.value', 2)
            ->assertJsonPath('data.avg_lifetime_value.value_gbp', 5000)
            ->assertJsonPath('data.engine_counts.paid_programmes', 2)
            ->assertJsonCount(3, 'data.engines');
    }

    public function test_new_deal_creates_a_crm_lead_and_winning_it_grows_the_customer(): void
    {
        $this->as($this->user());
        $kora = $this->addCustomer();

        $res = $this->postJson("/api/v1/customers/{$kora['id']}/deals", [
            'title' => 'Kenya expansion retainer', 'value' => 18000, 'engine' => 'b2b_market_entry',
        ])->assertCreated();
        $leadId = $res->json('data.deal.id');
        $this->assertSame(1, $res->json('data.customer.open_opps'));

        $lead = CrmLead::query()->find($leadId);
        $this->assertSame($kora['id'], $lead->customer_id);
        $this->assertSame('b2b_market_entry', $lead->engine);
        $this->assertSame('wanjiku@korasystems.co.ke', $lead->email);
        $this->getJson('/api/v1/crm/leads/'.$leadId)->assertOk()->assertJsonPath('data.lead.customer.name', 'Kora Systems');

        $this->winLead($leadId);
        $customer = $this->getJson("/api/v1/customers/{$kora['id']}")->assertOk()->json('data.customer');
        $this->assertSame(1, Customer::query()->count());
        $this->assertSame(2, $customer['deals_won']);
        $this->assertSame(0, $customer['open_opps']);
        $this->assertEquals(26200, $customer['lifetime_value_gbp']);
        $this->assertSame('b2b_market_entry', $customer['primary_engine']);
    }

    public function test_log_activity_and_timeline(): void
    {
        $this->as($this->user());
        $kora = $this->addCustomer();
        $this->postJson("/api/v1/customers/{$kora['id']}/activities", [
            'type' => 'meeting', 'title' => 'Executive QBR call completed', 'body' => 'Reviewed Q4 roadmap with the CFO',
        ])->assertCreated();

        $items = $this->getJson("/api/v1/customers/{$kora['id']}/timeline")->assertOk()->json('data.items');
        $this->assertSame('Executive QBR call completed', $items[0]['title']);
        $this->assertSame('meeting', $items[0]['type']);
        $this->assertContains('Customer added: Executive Leadership Cohort', array_column($items, 'title'));
    }

    public function test_validation_uses_the_envelope(): void
    {
        $this->as($this->user());
        $this->postJson('/api/v1/customers', ['engine' => 'nope'])->assertStatus(422)
            ->assertJsonPath('success', false)->assertJsonStructure(['errors' => ['name', 'engine']]);
    }

    public function test_staff_see_only_their_own_customers_and_cannot_pin_or_delete(): void
    {
        $admin = $this->user();
        $staff = $this->user(Roles::STAFF, 'Tunde');
        $this->as($admin);
        $adminOwned = $this->addCustomer();

        $this->as($staff);
        $mine = $this->addCustomer(['name' => 'Ife Foods', 'website' => 'ifefoods.ng', 'owner_user_id' => $admin->id, 'contacts' => []]);
        $this->assertSame($staff->id, $mine['owner']['id']);

        $this->getJson('/api/v1/customers')->assertOk()->assertJsonCount(1, 'data.items');
        $this->getJson("/api/v1/customers/{$adminOwned['id']}")->assertNotFound();
        $this->patchJson("/api/v1/customers/{$mine['id']}", ['pinned_status' => 'active'])->assertForbidden();
        $this->deleteJson("/api/v1/customers/{$mine['id']}")->assertForbidden();
        $this->postJson("/api/v1/customers/{$mine['id']}/activities", ['title' => 'Call'])->assertCreated();
    }

    public function test_manager_can_pin_a_status(): void
    {
        $this->as($this->user());
        $kora = $this->addCustomer();
        $this->patchJson("/api/v1/customers/{$kora['id']}", ['pinned_status' => 'at_risk', 'pinned_status_reason' => 'CFO resigned'])
            ->assertOk()->assertJsonPath('data.customer.status', 'at_risk')->assertJsonPath('data.customer.pinned_status_reason', 'CFO resigned');
        $this->patchJson("/api/v1/customers/{$kora['id']}", ['pinned_status' => null])
            ->assertOk()->assertJsonPath('data.customer.status', 'onboarding');
    }

    public function test_contacts_crud_and_primary_switch(): void
    {
        $this->as($this->user());
        $kora = $this->addCustomer();
        $new = $this->postJson("/api/v1/customers/{$kora['id']}/contacts", [
            'name' => 'Otieno Kamau', 'email' => 'otieno@korasystems.co.ke', 'is_primary' => true,
        ])->assertCreated()->json('data.contact');
        $this->assertTrue($new['is_primary']);
        $this->assertSame(1, CustomerContact::query()->where('is_primary', true)->count());

        $this->postJson("/api/v1/customers/{$kora['id']}/contacts", ['name' => 'Dup', 'email' => 'otieno@korasystems.co.ke'])->assertStatus(422);
        $this->patchJson("/api/v1/customers/{$kora['id']}/contacts/{$new['id']}", ['email_opt_out' => true])->assertOk()
            ->assertJsonPath('data.contact.email_opt_out', true);
        $this->deleteJson("/api/v1/customers/{$kora['id']}/contacts/{$new['id']}")->assertOk();
        $this->assertTrue(CustomerContact::query()->sole()->is_primary);
    }

    public function test_renewal_and_onboarding_steps(): void
    {
        $this->as($this->user());
        $baobab = $this->addCustomer(['name' => 'Baobab Capital', 'website' => 'baobab.gh', 'engine' => 'membership',
            'product_name' => 'Gold membership', 'tier' => 'gold', 'value' => 1200, 'currency' => 'USD', 'starts_at' => now()->subMonths(11)->toDateString()]);
        $engagement = CustomerEngagement::query()->sole();
        $this->assertSame('renewal_due', Customer::query()->sole()->status);

        $this->postJson("/api/v1/customers/{$baobab['id']}/engagements", ['renew_from_id' => $engagement->id])->assertCreated();
        $customer = Customer::query()->sole();
        $this->assertNotSame('renewal_due', $customer->status);
        $this->assertSame(2, CustomerEngagement::query()->count());
        $this->assertSame('completed', $engagement->fresh()->status);
        $this->assertSame(2400.0, (float) $customer->lifetime_value_usd);

        $renewal = CustomerEngagement::query()->where('renewed_from_id', $engagement->id)->sole();
        $this->patchJson("/api/v1/customers/{$baobab['id']}/engagements/{$renewal->id}", ['status' => 'cancelled'])->assertOk();
        $this->assertSame(1200.0, (float) Customer::query()->sole()->lifetime_value_usd);
    }

    public function test_export_streams_csv(): void
    {
        $this->as($this->user());
        $this->addCustomer();
        $csv = $this->get('/api/v1/customers/export')->assertOk()->streamedContent();
        $this->assertStringContainsString('Customer,Industry,"Primary Engine"', $csv);
        $this->assertStringContainsString('Kora Systems', $csv);
    }

    public function test_status_drop_writes_one_automation_event_and_an_owner_reminder(): void
    {
        $this->as($this->user());
        $lead = $this->createLead();
        $this->winLead($lead['id']);
        $customer = Customer::query()->sole();

        // Seventy days of silence later the account is at risk.
        $this->travel(70)->days();
        $this->artisan('customers:recompute-health')->assertSuccessful();
        $customer->refresh();
        $this->assertSame('at_risk', $customer->status);

        $this->assertSame(1, AutomationEvent::query()->where('type', 'customer.status_changed')->count());
        $this->assertSame(1, AutomationEvent::query()->where('type', 'customer.health_dropped')->count());
        $this->assertSame(1, AutomationEvent::query()->where('type', 'customer.inactive')->count());
        $this->assertGreaterThanOrEqual(1, CrmReminder::query()->where('crm_lead_id', $lead['id'])->count());
        $reminders = CrmReminder::query()->count();

        // Running the nightly job again changes nothing.
        $this->artisan('customers:recompute-health')->assertSuccessful();
        $this->assertSame(3, AutomationEvent::query()->whereIn('type', ['customer.status_changed', 'customer.health_dropped', 'customer.inactive'])->count());
        $this->assertSame($reminders, CrmReminder::query()->count());
        $this->assertSame(1, $customer->activities()->where('type', 'status_change')->count());
    }

    public function test_renewal_window_events_fire_once_per_window(): void
    {
        $this->as($this->user());
        $this->addCustomer(['name' => 'Baobab Capital', 'website' => 'baobab.gh', 'engine' => 'membership',
            'product_name' => 'Gold membership', 'tier' => 'gold', 'value' => 1200, 'starts_at' => now()->subMonths(11)->subDays(10)->toDateString()]);

        $this->artisan('customers:recompute-health')->assertSuccessful();
        $this->artisan('customers:recompute-health')->assertSuccessful();
        $events = AutomationEvent::query()->where('type', 'engagement.renewal_window')->get();
        $this->assertCount(1, $events);
        $this->assertSame(30, $events->first()->payload['days_before']);

        $this->travel(17)->days();
        $this->artisan('customers:recompute-health')->assertSuccessful();
        $this->assertSame(2, AutomationEvent::query()->where('type', 'engagement.renewal_window')->count());
    }

    public function test_audience_preview_excludes_opted_out_contacts(): void
    {
        $this->as($this->user());
        $kora = $this->addCustomer(['contacts' => [
            ['name' => 'Wanjiku Mwangi', 'email' => 'wanjiku@korasystems.co.ke', 'role' => 'VP Operations'],
            ['name' => 'Otieno Kamau', 'email' => 'otieno@korasystems.co.ke'],
        ]]);
        CustomerContact::query()->where('email', 'otieno@korasystems.co.ke')->update(['email_opt_out' => true]);

        $this->getJson('/api/v1/customers/audience/preview?engine=paid_programmes')->assertOk()
            ->assertJsonPath('data.customers', 1)
            ->assertJsonPath('data.recipients', 1)
            ->assertJsonPath('data.excluded_opted_out', 1)
            ->assertJsonPath('data.sample.0.variables.first_name', 'Wanjiku')
            ->assertJsonPath('data.sample.0.variables.company_name', 'Kora Systems')
            ->assertJsonPath('data.sample.0.variables.primary_engine', 'Paid Programmes')
            ->assertJsonPath('data.sample.0.variables.corridor_market', 'Kenya');
        $this->getJson('/api/v1/customers/audience/preview?status=at_risk')->assertOk()->assertJsonPath('data.recipients', 0);
        $this->getJson('/api/v1/customers/audience/segments')->assertOk()->assertJsonPath('data.items.0.key', 'at_risk');
        $this->assertNotNull($kora);
    }

    public function test_snapshot_command_stores_kpis(): void
    {
        $this->as($this->user());
        $this->addCustomer();
        $this->artisan('customers:snapshot-metrics')->assertSuccessful();
        $this->assertDatabaseHas('customer_metrics_daily', ['total' => 1, 'onboarding' => 1]);
    }
}
