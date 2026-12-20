<?php

namespace Tests\Feature\Campaigns;

use App\Models\Crm\CrmLead;
use App\Models\Customers\CustomerEngagement;
use App\Models\Marketing\Campaign;
use App\Models\User;
use App\Services\Analytics\LeadVisitMatcher;
use App\Services\Analytics\WebSessionBuilder;
use App\Services\Crm\CrmLeadService;
use App\Support\OrgContext;
use App\Support\Roles;
use Carbon\CarbonImmutable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\Feature\Customers\CustomersTestCase;

/** /api/v1/campaigns: the list, its figures, first/last touch credit, and the CSV. */
class CampaignsTest extends CustomersTestCase
{
    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-16 12:00:00');
        CarbonImmutable::setTestNow('2026-12-16 12:00:00');
        OrgContext::set(OrgContext::workspace());
        app(CrmLeadService::class)->ensureDefaults();
        $this->admin = $this->user();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        CarbonImmutable::setTestNow();
        parent::tearDown();
    }

    private function webSession(string $key, string $at, ?string $utm, string $visitor = 'v'): void
    {
        DB::table('web_sessions')->insert([
            'session_key' => $key, 'visitor_key' => $visitor, 'started_at' => $at, 'ended_at' => $at,
            'source' => $utm ? 'campaign' : 'direct', 'utm_campaign' => $utm, 'page_views' => 1, 'routes' => '["Home_Page"]',
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    /** @param array<string, mixed> $visit */
    private function lead(array $visit, array $attributes = []): CrmLead
    {
        static $n = 0;
        $n++;
        $lead = new CrmLead;
        $lead->forceFill(array_merge([
            'organization_id' => OrgContext::workspace()->id,
            'name' => 'Lead '.$n, 'email' => "lead{$n}@example.com",
            'source' => 'website', 'capture_method' => 'website_form', 'status' => 'new',
            'acquired_at' => now()->subDays(3), 'created_by_user_id' => $this->admin->id,
            'meta' => ['web_visit' => $visit + ['matched_by' => 'session']],
        ], $attributes))->save();

        return $lead;
    }

    private function campaign(array $attributes = []): Campaign
    {
        return Campaign::query()->create(array_merge([
            'organization_id' => OrgContext::workspace()->id, 'name' => 'Lagos Summit', 'utm_campaign' => 'lagos-summit',
            'budget_gbp' => 5000, 'spend_gbp' => 2000, 'starts_on' => '2026-12-01', 'ends_on' => '2026-12-31',
        ], $attributes));
    }

    public function test_figures_credit_leads_by_last_or_first_touch_and_compute_cost_and_return(): void
    {
        $c = $this->campaign();
        $this->webSession('s1', '2026-12-10 09:00:00', 'Lagos-Summit');
        $this->webSession('s2', '2026-12-11 09:00:00', 'lagos-summit');
        $this->webSession('s3', '2026-12-11 10:00:00', 'black-friday');

        $won = $this->lead(['utm_campaign' => 'LAGOS-SUMMIT'], ['status' => 'converted', 'qualified_at' => now()->subDay(), 'converted_at' => now()]);
        $this->lead(['utm_campaign' => 'lagos-summit'], ['qualified_at' => now()->subDay()]);
        // Last touch elsewhere, first touch on the campaign.
        $this->lead(['utm_campaign' => 'black-friday', 'first_touch' => ['utm_campaign' => 'lagos-summit']]);
        // Arrived before the period: left out of 30d.
        $this->lead(['utm_campaign' => 'lagos-summit'], ['acquired_at' => now()->subDays(60)]);

        $engagement = CustomerEngagement::query()->where('crm_lead_id', $won->id)->first();
        if ($engagement) {
            $engagement->update(['value' => 8000, 'currency' => 'GBP', 'status' => 'active']);
        } else {
            CustomerEngagement::query()->create(['organization_id' => OrgContext::workspace()->id, 'crm_lead_id' => $won->id,
                'engine' => 'b2b_market_entry', 'value' => 8000, 'currency' => 'GBP', 'status' => 'active', 'billing_type' => 'one_off']);
        }

        $this->as($this->admin);
        $last = $this->getJson('/api/v1/campaigns?range=30d')->assertOk()->json('data');
        $row = $last['campaigns'][0];
        $this->assertSame($c->id, $row['id']);
        $this->assertSame('live', $row['status']);
        $this->assertSame(2, $row['sessions']);
        $this->assertSame(2, $row['leads']);
        $this->assertSame(2, $row['qualified']);
        $this->assertSame(1, $row['won']);
        $this->assertEquals(8000, $row['revenueGbp']);
        $this->assertEquals(1000, $row['costPerLeadGbp']);
        $this->assertEquals(4, $row['roas']);
        $this->assertEquals(50, $row['conversionRate']);
        $this->assertSame([['utmCampaign' => 'black-friday', 'sessions' => 1, 'leads' => 1]], $last['untracked']);
        $this->assertArrayHasKey('campaign.roas', $last['definitions']);

        $first = $this->getJson('/api/v1/campaigns?range=30d&attribution=first')->assertOk()->json('data');
        $this->assertSame(3, $first['campaigns'][0]['leads']);

        // All time starts at the first recorded visit: a lead from before tracking began can't be credited.
        $this->webSession('s0', '2026-10-01 09:00:00', null);
        $this->getJson('/api/v1/campaigns?range=all')->assertOk()->assertJsonPath('data.campaigns.0.leads', 3);
        $this->getJson('/api/v1/campaigns?attribution=middle')->assertStatus(422);
    }

    public function test_the_matcher_records_the_visitors_earliest_session_as_first_touch(): void
    {
        $visit = function (int $id, string $at, string $url, array $extra = []) {
            DB::table('legacy_page_visits')->insert(array_merge([
                'legacy_id' => $id, 'route_name' => 'Home_Page', 'page_title' => 'Home', 'page_url' => $url,
                'device_type' => 'desktop', 'ip_address' => '10.0.0.1',
                'user_agent' => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
                'country' => 'Nigeria', 'legacy_created_at' => $at, 'created_at' => now(), 'updated_at' => now(),
            ], $extra));
        };
        $visit(1, '2026-12-01 09:00:00', 'https://p23africa.com/?utm_source=linkedin&utm_medium=paid_social&utm_campaign=lagos-summit', ['visitor_id' => 'vid-7', 'visit_session_id' => 'a']);
        $visit(2, '2026-12-10 09:00:00', 'https://p23africa.com/contact', ['visitor_id' => 'vid-7', 'visit_session_id' => 'b']);
        DB::table('legacy_contact_submissions')->insert(['legacy_id' => 77, 'name' => 'Ola', 'email' => 'ola@example.com', 'visitor_id' => 'vid-7',
            'visit_session_id' => 'b', 'submitted_at' => '2026-12-10 09:05:00', 'legacy_created_at' => '2026-12-10 09:05:00', 'created_at' => now(), 'updated_at' => now()]);
        $lead = $this->lead([], ['meta' => ['legacy' => ['resource' => 'contact_submissions', 'id' => 77]]]);

        app(WebSessionBuilder::class)->rebuild();
        app(LeadVisitMatcher::class)->run(all: true);

        $visitMeta = $lead->fresh()->meta['web_visit'];
        $this->assertSame('session', $visitMeta['matched_by']);
        $this->assertNull($visitMeta['utm_campaign']);
        $this->assertSame('lagos-summit', $visitMeta['first_touch']['utm_campaign']);
        $this->assertSame('s:a', $visitMeta['first_touch']['session_key']);
    }

    public function test_admins_manage_campaigns_with_validation_and_staff_are_refused(): void
    {
        $this->as($this->admin);
        $id = $this->postJson('/api/v1/campaigns', ['name' => 'Q1 webinar', 'utm_campaign' => ' Q1-Webinar ', 'channel' => 'events', 'budget_gbp' => 1500])
            ->assertCreated()->json('data.id');
        $this->assertSame('q1-webinar', Campaign::query()->find($id)->utm_campaign);
        $this->assertSame($this->admin->id, Campaign::query()->find($id)->owner_id);

        $this->postJson('/api/v1/campaigns', ['name' => 'Dupe', 'utm_campaign' => 'q1-webinar'])->assertStatus(422)->assertJsonValidationErrors('utm_campaign');
        $this->postJson('/api/v1/campaigns', ['name' => 'Bad', 'utm_campaign' => '=cmd()'])->assertStatus(422)->assertJsonValidationErrors('utm_campaign');
        $this->patchJson("/api/v1/campaigns/{$id}", ['starts_on' => '2027-01-10', 'ends_on' => '2027-01-01'])->assertStatus(422)->assertJsonValidationErrors('ends_on');

        $this->patchJson("/api/v1/campaigns/{$id}", ['spend_gbp' => 900, 'paused' => true])->assertOk();
        $this->getJson('/api/v1/campaigns')->assertOk()->assertJsonPath('data.campaigns.0.status', 'paused')->assertJsonPath('data.campaigns.0.spendGbp', 900);

        $csv = $this->get('/api/v1/campaigns/export?range=all')->assertOk()->streamedContent();
        $this->assertStringContainsString('"Q1 webinar","q1-webinar","paused"', $csv);

        $this->as($this->user(Roles::STAFF, 'Sam'));
        $this->getJson('/api/v1/campaigns')->assertForbidden();

        $this->as($this->admin);
        $this->deleteJson("/api/v1/campaigns/{$id}")->assertOk();
        $this->assertNull(Campaign::query()->find($id));
    }
}
