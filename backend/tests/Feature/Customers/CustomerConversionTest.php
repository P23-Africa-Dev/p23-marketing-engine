<?php

namespace Tests\Feature\Customers;

use App\Models\Crm\CrmLead;
use App\Models\Customers\Customer;
use App\Models\Customers\CustomerContact;
use App\Models\Customers\CustomerEngagement;
use App\Services\Customers\CustomerMatcher;

class CustomerConversionTest extends CustomersTestCase
{
    public function test_winning_a_deal_creates_customer_engagement_and_contacts(): void
    {
        $owner = $this->user();
        $this->as($owner);
        $lead = $this->createLead(['contacts' => [
            ['name' => 'Folake Adeyemi', 'email' => 'f.adeyemi@techglobal.ng', 'position' => 'CFO'],
            ['name' => 'Kunle Ojo', 'email' => 'k.ojo@techglobal.ng', 'position' => 'Head of Growth'],
        ]]);

        $this->assertSame(0, Customer::query()->count());
        $this->winLead($lead['id']);

        $customer = Customer::query()->sole();
        $this->assertSame('TechGlobal Ltd', $customer->name);
        $this->assertSame('techglobal.ng', $customer->domain);
        $this->assertSame('Lagos', $customer->city);
        $this->assertSame('Nigeria', $customer->country);
        $this->assertSame($owner->id, $customer->owner_user_id);
        $this->assertSame('b2b_market_entry', $customer->primary_engine);
        $this->assertSame(18000.0, (float) $customer->lifetime_value_usd);
        $this->assertSame('onboarding', $customer->status);
        $this->assertGreaterThanOrEqual(65, $customer->health_score);
        $this->assertNotNull($customer->health_breakdown);

        $engagement = CustomerEngagement::query()->sole();
        $this->assertSame($lead['id'], $engagement->crm_lead_id);
        $this->assertSame('one_off', $engagement->billing_type);

        $this->assertSame(2, CustomerContact::query()->count());
        $this->assertTrue(CustomerContact::query()->where('email', 'f.adeyemi@techglobal.ng')->value('is_primary'));
        $this->assertSame($customer->id, CrmLead::query()->find($lead['id'])->customer_id);
        $this->assertSame(1, $customer->activities()->where('type', 'conversion')->count());
    }

    public function test_conversion_is_idempotent(): void
    {
        $this->as($this->user());
        $lead = $this->createLead();
        $this->winLead($lead['id']);
        $this->winLead($lead['id']);
        $this->patchJson("/api/v1/crm/leads/{$lead['id']}", ['summary' => 'Signed'])->assertOk();

        $this->assertSame(1, Customer::query()->count());
        $this->assertSame(1, CustomerEngagement::query()->count());
    }

    public function test_reopening_the_deal_cancels_the_engagement_but_keeps_the_customer(): void
    {
        $this->as($this->user());
        $lead = $this->createLead();
        $this->winLead($lead['id']);
        $this->patchJson("/api/v1/crm/leads/{$lead['id']}", ['status' => 'proposal_sent'])->assertOk();

        $customer = Customer::query()->sole();
        $this->assertSame('cancelled', CustomerEngagement::query()->sole()->status);
        $this->assertSame(0.0, (float) $customer->lifetime_value_usd);
        $this->assertSame('inactive', $customer->status);

        // Winning it again revives the same engagement.
        $this->winLead($lead['id']);
        $this->assertSame(1, CustomerEngagement::query()->count());
        $this->assertSame('onboarding', CustomerEngagement::query()->sole()->status);
        $this->assertSame(18000.0, (float) $customer->fresh()->lifetime_value_usd);
    }

    public function test_second_deal_for_the_same_company_lands_on_the_same_customer(): void
    {
        $this->as($this->user());
        $first = $this->createLead();
        $this->winLead($first['id']);

        $pipeline = $this->postJson('/api/v1/crm/pipelines', ['name' => 'Membership', 'engine' => 'membership'])
            ->assertCreated()->json('data.pipeline');
        $second = $this->createLead([
            'name' => 'Gold membership', 'email' => 'k.ojo@techglobal.ng', 'company_name' => 'TechGlobal Limited',
            'website' => null, 'pipeline_id' => $pipeline['id'], 'budget_amount' => 1000, 'budget_currency' => 'GBP',
        ]);
        $this->winLead($second['id']);

        $customer = Customer::query()->sole();
        $this->assertSame(2, $customer->engagements()->count());
        $membership = $customer->engagements()->where('engine', 'membership')->sole();
        $this->assertSame('term', $membership->billing_type);
        $this->assertNotNull($membership->ends_at);
        $this->assertSame(1270.0, (float) $membership->value_usd);
        $this->assertSame(19270.0, (float) $customer->lifetime_value_usd);
    }

    public function test_flagging_a_stage_as_won_converts_its_leads(): void
    {
        $this->as($this->user());
        $label = $this->postJson('/api/v1/crm/labels', ['name' => 'Signed'])->assertCreated()->json('data.label');
        $lead = $this->createLead(['status' => $label['slug']]);
        $this->assertSame(0, Customer::query()->count());

        $this->patchJson("/api/v1/crm/labels/{$label['id']}", ['is_won' => true])->assertOk();
        $this->assertSame(1, Customer::query()->count());
        $this->assertSame($lead['id'], CustomerEngagement::query()->sole()->crm_lead_id);
    }

    public function test_backfill_command_converts_existing_won_deals_without_events(): void
    {
        $this->as($this->user());
        $lead = $this->createLead();
        $this->winLead($lead['id']);
        Customer::query()->forceDelete();
        CrmLead::query()->update(['customer_id' => null]);

        $this->artisan('customers:backfill')->assertSuccessful();
        $this->assertSame(1, Customer::query()->count());
        $this->artisan('customers:backfill')->assertSuccessful();
        $this->assertSame(1, Customer::query()->count());
    }

    public function test_name_normalisation_and_domains(): void
    {
        $this->assertSame('techglobal', CustomerMatcher::normalizeName('TechGlobal Ltd.'));
        $this->assertSame('techglobal', CustomerMatcher::normalizeName('The TechGlobal Limited'));
        $this->assertSame('techglobal.ng', CustomerMatcher::domainFromUrl('www.techglobal.ng/about'));
        $this->assertNull(CustomerMatcher::domainFromUrl('https://linkedin.com/company/x'));
        $this->assertNull(CustomerMatcher::domainFromEmail('someone@gmail.com'));
        $this->assertSame('kora.co.ke', CustomerMatcher::domainFromEmail('w@kora.co.ke'));
    }
}
