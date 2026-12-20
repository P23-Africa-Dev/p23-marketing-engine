<?php

namespace Tests\Feature\Dashboard;

use App\Legacy\Sync\LegacyUpserter;
use App\Models\Crm\CrmLead;
use App\Models\Crm\CrmLeadActivity;
use App\Models\Customers\Customer;
use App\Models\Customers\CustomerEngagement;
use App\Models\User;
use App\Services\Crm\CrmLeadService;
use App\Support\CustomerEngines;
use App\Support\OrgContext;
use App\Support\Reporting\ReportingPeriod;
use App\Support\Roles;
use Carbon\CarbonImmutable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\Feature\Customers\CustomersTestCase;

class ExecutiveDashboardTest extends CustomersTestCase
{
    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        config(['reporting.cache_seconds' => 0]);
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

    /** @param array<string, mixed> $attributes */
    private function lead(array $attributes = []): CrmLead
    {
        static $n = 0;
        $n++;
        $lead = new CrmLead;
        $lead->forceFill(array_merge([
            'organization_id' => OrgContext::workspace()->id,
            'name' => 'Lead '.$n,
            'email' => "lead{$n}@example.com",
            'source' => 'website',
            'capture_method' => 'website_form',
            'status' => 'new',
            'acquired_at' => now()->subDays(2),
            'created_by_user_id' => $this->admin->id,
        ], $attributes))->save();

        return $lead;
    }

    /** @param array<string, mixed> $attributes */
    private function engagement(float $gbp, string $startsAt, string $engine = 'paid_programmes', ?string $country = 'Nigeria', array $attributes = []): CustomerEngagement
    {
        static $n = 0;
        $n++;
        $customer = Customer::query()->forceCreate(['organization_id' => OrgContext::workspace()->id, 'name' => 'Customer '.$n, 'country' => $country]);

        return CustomerEngagement::query()->forceCreate(array_merge([
            'organization_id' => OrgContext::workspace()->id,
            'customer_id' => $customer->id,
            'engine' => $engine,
            'product_name' => 'Paid Strategy Consultation',
            'value' => $gbp,
            'currency' => 'GBP',
            'value_usd' => CustomerEngines::toUsd($gbp, 'GBP'),
            'starts_at' => $startsAt,
            'source' => 'test',
            'source_ref' => 'ref-'.$n,
        ], $attributes));
    }

    private function dashboard(string $query = 'range=30d&revPeriod=30D', ?User $user = null): array
    {
        $this->as($user ?? $this->admin);

        return $this->getJson('/api/v1/dashboard/executive?'.$query)->assertOk()->assertJsonPath('success', true)->json('data');
    }

    public function test_requires_authentication_and_valid_periods(): void
    {
        $this->getJson('/api/v1/dashboard/executive')->assertUnauthorized();

        $this->as($this->admin);
        $this->getJson('/api/v1/dashboard/executive?range=2w&revPeriod=30d')
            ->assertStatus(422)
            ->assertJsonPath('success', false)
            ->assertJsonPath('message', 'Invalid period')
            ->assertJsonPath('errors.range.0', 'Expected 7d, 30d, 90d or 1y')
            ->assertJsonPath('errors.revPeriod.0', 'Expected 7D, 30D, 90D or 1Y');
        $this->getJson('/api/v1/dashboard/executive/export?range=1d')->assertStatus(422);
    }

    public function test_forecast_neither_double_counts_won_deals_nor_counts_open_leads_as_losses(): void
    {
        $won = $this->lead(['status' => 'converted', 'qualified_at' => '2026-08-01', 'converted_at' => '2026-09-01', 'acquired_at' => '2026-07-01']);
        $this->lead(['status' => 'lost', 'qualified_at' => '2026-08-01', 'acquired_at' => '2026-07-01']);
        $this->lead(['qualified_at' => '2026-11-01', 'acquired_at' => '2026-10-01', 'budget_amount' => 2000, 'budget_currency' => 'GBP']);
        // Never qualified: not part of the pipeline, so not part of its win rate.
        $this->lead(['status' => 'lost', 'acquired_at' => '2026-10-01']);

        // £3,650 over 365 days with no lead behind it = £10 a day of baseline revenue.
        $this->engagement(3650, '2026-06-01 10:00:00');
        // The first deal won from a lead is new business the pipeline forecasts: left out of the baseline.
        // Converting the lead may already have opened its engagement; give it a value either way.
        $deal = CustomerEngagement::query()->where('crm_lead_id', $won->id)->first();
        $deal
            ? $deal->forceFill(['value' => 10000, 'currency' => 'GBP', 'starts_at' => '2026-09-01 10:00:00', 'cancelled_at' => null, 'status' => 'active'])->save()
            : $this->engagement(10000, '2026-09-01 10:00:00', attributes: ['crm_lead_id' => $won->id]);

        $forecast = $this->dashboard('range=30d&revPeriod=1Y')['forecastModal'];

        $this->assertEquals(50, $forecast['model']['winRatePercent']);
        $this->assertSame(2, $forecast['model']['closedLeads']);
        $this->assertEquals(10, $forecast['model']['runRateDailyGbp']);
        $this->assertEquals(10000, $forecast['model']['newBusinessExcludedGbp']);
        $this->assertEquals(2000, $forecast['model']['openQualifiedPipelineGbp']);
        // £10 × 90 + £2,000 × 50%.
        $this->assertSame(1900, $forecast['projectedNext90DaysGbp']);
    }

    public function test_every_period_combination_returns_the_full_contract(): void
    {
        $this->engagement(120, '2026-12-15 09:00:00');
        $this->engagement(80, '2026-02-21 11:00:00');

        foreach (ReportingPeriod::RANGES as $range) {
            foreach (['7D', '30D', '90D', '1Y'] as $rev) {
                $data = $this->dashboard("range={$range}&revPeriod={$rev}");
                $this->assertSame($range, $data['range']);
                $this->assertSame($rev, $data['revPeriod']);
                foreach (['7D', '30D', '90D', '1Y'] as $p) {
                    $this->assertCount(7, $data['revenuePerformance']['barsByPeriod'][$p]);
                    $this->assertTrue(end($data['revenuePerformance']['barsByPeriod'][$p])['isHighlighted']);
                }
                $this->assertCount(3, $data['businessEngines']['items']);
                $this->assertCount(5, $data['leadSources']['segments']);
                $this->assertCount(4, $data['conversionFunnel']['stages']);
                $this->assertCount(3, $data['forecastModal']['quarters']);
                $this->assertArrayHasKey('kpi.totalRevenue', $data['definitions']);
            }
        }

        // The selected chart's bars add up to its headline; 7d = 1 bar per day.
        $data = $this->dashboard('range=1y&revPeriod=1Y');
        $this->assertSame('£200', $data['revenuePerformance']['headlineValue']);
        $this->assertEquals(200, array_sum(array_column($data['revenuePerformance']['barsByPeriod']['1Y'], 'value')));
        $this->assertEquals(120, array_sum(array_column($data['revenuePerformance']['barsByPeriod']['7D'], 'value')));
        $this->assertSame('Wed', $data['revenuePerformance']['barsByPeriod']['7D'][6]['axisLabel']);
    }

    public function test_revenue_reconciles_and_excludes_cancelled_and_out_of_range(): void
    {
        $this->engagement(1000, '2026-12-10 10:00:00', 'b2b_market_entry', 'Nigeria');
        $this->engagement(250, '2026-12-01 10:00:00', 'paid_programmes', 'United Kingdom');
        $this->engagement(50, '2026-11-25 10:00:00', 'paid_programmes', null);
        $this->engagement(999, '2026-12-12 10:00:00', 'paid_programmes', 'Kenya', ['status' => 'cancelled', 'cancelled_at' => '2026-12-13 10:00:00']);
        $this->engagement(400, '2026-11-10 10:00:00', 'paid_programmes', 'Ghana'); // previous 30 days
        $this->engagement(0, '2026-12-05 10:00:00', 'membership', 'Ghana');

        $data = $this->dashboard('range=30d&revPeriod=30D');
        $revenue = $data['kpis']['totalRevenue'];

        $this->assertEquals(1300, $revenue['valueGbp']);
        $this->assertSame('£1,300', $revenue['formatted']);
        $this->assertSame('+£900', $revenue['deltaAmountFormatted']);
        $this->assertEquals(225, $revenue['deltaPercent']);
        $this->assertEquals(1300, array_sum(array_column($data['revenuePerformance']['barsByPeriod']['30D'], 'value')));
        $this->assertEquals(1300, array_sum(array_column($data['businessEngines']['items'], 'revenueContributionGbp')));
        $this->assertEquals(1300, array_sum(array_column($data['breakdownModal']['regions'], 'revenueGbp')));
        $this->assertEquals(100, array_sum(array_column($data['breakdownModal']['regions'], 'sharePercent')));
        $this->assertEquals(2, $data['kpis']['programmes']['value']);

        $regions = collect($data['breakdownModal']['regions'])->keyBy('region');
        $this->assertSame('Nigeria', $regions['West Africa']['countries']);
        $this->assertSame('United Kingdom', $regions['Europe']['countries']);
        $this->assertEquals(50, $regions['Unknown']['revenueGbp']);

        $engines = collect($data['businessEngines']['items'])->keyBy('iconType');
        $this->assertEquals(76.92, $engines['b2b']['percentage']);
        $this->assertSame('up', $engines['b2b']['trend']);
        $this->assertSame('down', $engines['programmes']['trend']); // 300 now vs 400 before
        $this->assertEquals(0, $engines['membership']['percentage']);

        // A falling period shows a negative change without a plus sign.
        $data = $this->dashboard('range=7d&revPeriod=7D');
        $this->assertEquals(1000, $data['kpis']['totalRevenue']['valueGbp']);
        $this->engagement(5000, '2026-12-05 10:00:00');
        $data = $this->dashboard('range=7d&revPeriod=7D');
        $this->assertEquals(-80, $data['kpis']['totalRevenue']['deltaPercent']);
        $this->assertSame('-£4,000', $data['kpis']['totalRevenue']['deltaAmountFormatted']);
    }

    public function test_funnel_conversion_and_sources_follow_the_documented_example(): void
    {
        for ($i = 0; $i < 100; $i++) {
            $this->lead([
                'engaged_at' => $i < 60 ? now()->subDay() : null,
                'qualified_at' => $i < 40 ? now()->subDay() : null,
                'converted_at' => $i < 10 ? now()->subHours(3) : null,
                'capture_method' => match (true) {
                    $i < 50 => 'website_form', $i < 70 => 'brn_form', $i < 80 => 'event_seat', default => 'whatsapp'
                },
                'source' => match (true) {
                    $i < 50 => 'website', $i < 70 => 'noel54', $i < 80 => 'event', default => 'whatsapp'
                },
                'meta' => $i < 5 ? ['referral_source' => 'Referrals'] : null,
            ]);
        }

        $data = $this->dashboard();
        $stages = collect($data['conversionFunnel']['stages'])->pluck('count', 'stage');
        $this->assertSame(['Leads' => 100, 'Engaged' => 60, 'Qualified' => 40, 'Converted' => 10], $stages->all());
        $this->assertEquals(10, $data['kpis']['conversionRate']['valuePercent']);
        $this->assertSame('10%', $data['kpis']['conversionRate']['formatted']);
        $this->assertSame(40, $data['kpis']['qualifiedLeads']['value']);
        $this->assertSame(30, $data['kpis']['activeOpps']['value']);

        $sources = collect($data['leadSources']['segments'])->pluck('count', 'name');
        $this->assertSame(['Website' => 45, 'Referrals' => 5, 'Events' => 10, 'Partnerships' => 20, 'Others' => 20], $sources->all());
        $this->assertSame(100, $data['leadSources']['totalLeads']);
        $this->assertEquals(100, array_sum(array_column($data['leadSources']['segments'], 'percentage')));
        $this->assertSame('Nov–Dec', $data['leadSources']['monthLabel']);
    }

    public function test_leads_are_dated_by_first_contact_not_import(): void
    {
        // Imported today, but first contacted P23 two years ago.
        $this->lead(['acquired_at' => now()->subYears(2)]);
        $this->lead(['acquired_at' => now()->subDays(40)]);
        $this->lead(['acquired_at' => now()->subDays(3)]);

        $this->assertSame(1, $this->dashboard()['leadSources']['totalLeads']);
        $this->assertSame(2, $this->dashboard('range=90d&revPeriod=30D')['leadSources']['totalLeads']);
    }

    public function test_staff_only_count_their_own_leads(): void
    {
        $staff = $this->user(Roles::STAFF, 'Sam');
        $this->lead(['assigned_to_user_id' => $staff->id]);
        $this->lead(['assigned_to_user_id' => $staff->id, 'is_hot' => true]);
        $this->lead(['is_hot' => true]);

        $this->assertSame(3, $this->dashboard()['leadSources']['totalLeads']);
        $mine = $this->dashboard('range=30d&revPeriod=30D', $staff);
        $this->assertSame(2, $mine['leadSources']['totalLeads']);
        $this->assertSame(1, $mine['hotLeads']['totalCount']);
    }

    public function test_hot_leads_are_ranked_with_documented_scores(): void
    {
        $fit = $this->lead(['name' => 'Kora', 'company_name' => 'Kora Systems', 'score' => 92]);
        $flagged = $this->lead(['name' => 'Ama', 'is_hot' => true, 'hot_trigger_reason' => 'Discovery-call budget', 'budget_amount' => 4000, 'priority' => 'high', 'last_activity_at' => now()->subDay()]);
        $this->lead(['name' => 'Quiet', 'priority' => 'low']);
        $this->lead(['name' => 'Won', 'score' => 99, 'status' => 'converted', 'converted_at' => now()]);

        $hot = $this->dashboard()['hotLeads'];
        $this->assertSame(2, $hot['totalCount']);
        $this->assertSame((string) $fit->id, $hot['items'][0]['leadId']);
        $this->assertSame('Hot', $hot['items'][0]['temperature']);
        $this->assertSame('KS', $hot['items'][0]['initials']);
        // flagged 40 + budget 15 + high 10 + recent 10 = 75
        $this->assertSame(75, $hot['items'][1]['matchScore']);
        $this->assertSame('Warm', $hot['items'][1]['temperature']);
        $this->assertSame((string) $flagged->id, $hot['items'][1]['leadId']);
        $this->assertStringStartsWith('Discovery-call budget', $hot['items'][1]['intentLabel']);
    }

    public function test_stage_moves_and_logged_contact_stamp_funnel_milestones(): void
    {
        $this->as($this->admin);
        $id = $this->createLead()['id'];
        $lead = CrmLead::query()->find($id);
        $this->assertNotNull($lead->acquired_at);
        $this->assertNull($lead->engaged_at);

        $this->postJson("/api/v1/crm/leads/{$id}/activities", ['type' => 'call', 'title' => 'Intro call'])->assertSuccessful();
        $this->assertNotNull($lead->fresh()->engaged_at);
        $this->assertNull($lead->fresh()->qualified_at);

        $this->patchJson("/api/v1/crm/leads/{$id}", ['status' => 'qualified'])->assertOk();
        $qualifiedAt = $lead->fresh()->qualified_at;
        $this->assertNotNull($qualifiedAt);

        // Moving back keeps the milestone.
        $this->patchJson("/api/v1/crm/leads/{$id}", ['status' => 'new'])->assertOk();
        $this->assertEquals($qualifiedAt, $lead->fresh()->qualified_at);
    }

    public function test_backfill_fills_milestones_from_history(): void
    {
        $lead = $this->lead(['status' => 'qualified', 'created_at' => now(), 'acquired_at' => null]);
        DB::table('crm_leads')->where('id', $lead->id)->update(['acquired_at' => null, 'engaged_at' => null, 'qualified_at' => null, 'stage_entered_at' => now()->subDays(5)]);
        CrmLeadActivity::query()->create(['organization_id' => $lead->organization_id, 'crm_lead_id' => $lead->id, 'type' => 'enquiry', 'title' => 'Website enquiry', 'happened_at' => now()->subMonths(3)]);
        CrmLeadActivity::query()->create(['organization_id' => $lead->organization_id, 'crm_lead_id' => $lead->id, 'type' => 'stage_change', 'title' => 'Stage changed', 'happened_at' => now()->subDays(20), 'meta' => ['from' => 'new', 'to' => 'contacted']]);

        $this->artisan('reporting:backfill-lead-milestones')->assertSuccessful();
        $fresh = $lead->fresh();
        $this->assertSame(now()->subMonths(3)->toDateTimeString(), $fresh->acquired_at->toDateTimeString());
        $this->assertSame(now()->subDays(20)->toDateTimeString(), $fresh->engaged_at->toDateTimeString());
        $this->assertSame(now()->subDays(5)->toDateTimeString(), $fresh->qualified_at->toDateTimeString());

        // Idempotent.
        $this->artisan('reporting:backfill-lead-milestones')->assertSuccessful();
        $this->assertEquals($fresh->qualified_at, $lead->fresh()->qualified_at);
    }

    public function test_event_seat_bookings_become_events_leads_once(): void
    {
        $upsert = fn (string $resource, array $row) => app(LegacyUpserter::class)->upsert($resource, [array_merge(['created_at' => '2026-12-01 09:00:00', 'updated_at' => '2026-12-01 09:00:00'], $row)]);
        $upsert('events', ['id' => 7, 'title' => 'Lagos Founders Breakfast', 'event_date' => '2026-12-12']);
        $upsert('seats', ['id' => 1, 'event_id' => 7, 'name' => 'Tobi Ade', 'email' => 'Tobi@Example.com', 'organization' => 'Ade Foods', 'job_title' => 'COO']);
        $upsert('seats', ['id' => 2, 'event_id' => 7, 'name' => 'Tobi Ade', 'email' => 'tobi@example.com']);
        $upsert('seats', ['id' => 3, 'event_id' => 7, 'name' => 'No Email', 'email' => null]);

        $lead = CrmLead::query()->sole();
        $this->assertSame('event', $lead->source);
        $this->assertSame('event_seat', $lead->capture_method);
        $this->assertSame('Ade Foods', $lead->company_name);
        $this->assertSame('2026-12-01 09:00:00', $lead->acquired_at->toDateTimeString());
        $this->assertSame('Lagos Founders Breakfast', $lead->meta['event']['title']);
        $this->assertSame(2, $lead->activities()->where('type', 'enquiry')->count());

        $this->artisan('legacy:intake', ['resource' => ['seats']])->assertSuccessful();
        $this->assertSame(1, CrmLead::query()->count());
        $this->assertSame(2, $lead->activities()->count());

        $sources = collect($this->dashboard()['leadSources']['segments'])->pluck('count', 'name');
        $this->assertSame(1, $sources['Events']);
    }

    public function test_activity_feed_merges_sources_with_paging_and_filters(): void
    {
        $this->lead(['name' => 'Fresh Lead', 'acquired_at' => now()->subMinutes(8)]);
        $this->engagement(300, '2026-12-14 10:00:00', 'b2b_market_entry');
        $this->engagement(100, '2026-12-13 10:00:00', 'paid_programmes');
        $this->lead(['name' => 'Old', 'acquired_at' => now()->subMonths(6)]);

        $items = $this->dashboard()['realtimeActivity']['items'];
        $this->assertCount(3, $items);
        $this->assertSame('New lead: Fresh Lead', $items[0]['title']);
        $this->assertSame('8 min ago', $items[0]['relativeTime']);
        $this->assertSame('Website', $items[0]['actor']);
        $this->assertSame('Deal', $items[1]['category']);
        $this->assertSame('Programme', $items[2]['category']);

        $this->getJson('/api/v1/dashboard/activity?range=30d&category=Deal')->assertOk()
            ->assertJsonPath('data.pagination.total', 1)
            ->assertJsonPath('data.items.0.category', 'Deal');
        $this->getJson('/api/v1/dashboard/activity?range=1y&per_page=5&page=1')->assertOk()
            ->assertJsonPath('data.pagination.total', 4);
        $this->getJson('/api/v1/dashboard/activity?category=Nope')->assertStatus(422);
    }

    public function test_empty_workspace_returns_zeros_not_samples(): void
    {
        $data = $this->dashboard('range=7d&revPeriod=1Y');
        $this->assertEquals(0, $data['kpis']['totalRevenue']['valueGbp']);
        $this->assertEquals(0, $data['kpis']['totalRevenue']['deltaPercent']);
        $this->assertSame([0, 0, 0, 0, 0, 0, 0], $data['kpis']['qualifiedLeads']['sparkline']);
        $this->assertSame([], $data['hotLeads']['items']);
        $this->assertSame([], $data['realtimeActivity']['items']);
        $this->assertSame([], $data['breakdownModal']['regions']);
        $this->assertSame(0, $data['forecastModal']['projectedNext90DaysGbp']);
        $this->assertEquals(0, array_sum(array_column($data['leadSources']['segments'], 'percentage')));
    }

    public function test_export_is_an_excel_ready_csv_with_every_section(): void
    {
        $this->engagement(12450, '2026-12-10 10:00:00', 'b2b_market_entry');
        $this->lead(['name' => '=HYPERLINK("http://evil")', 'is_hot' => true, 'score' => 90]);

        $this->as($this->admin);
        $response = $this->get('/api/v1/dashboard/executive/export?range=30d&revPeriod=7D')->assertOk();
        $this->assertStringContainsString('text/csv', $response->headers->get('Content-Type'));
        $this->assertStringContainsString('p23-executive-growth-report-30d-2026-12-16.csv', $response->headers->get('Content-Disposition'));

        $csv = $response->streamedContent();
        $this->assertStringStartsWith("\u{FEFF}\"P23 Africa · Executive Growth Report\"", $csv);
        foreach (['KEY FIGURES', 'REVENUE FLOW', 'BUSINESS ENGINES', 'REVENUE BY REGION', 'LEAD SOURCES', 'CONVERSION FUNNEL', 'HOT LEADS', 'RECENT ACTIVITY', 'REVENUE FORECAST', 'DEFINITIONS'] as $section) {
            $this->assertStringContainsString($section, $csv);
        }
        $this->assertStringContainsString('"Total Revenue","£12,450","+100% (+£12,450)"', $csv);
        $this->assertStringContainsString('"Currency","British pounds (£, other currencies converted)"', $csv);
        $this->assertStringContainsString('"\'=HYPERLINK(""http://evil"")"', $csv);
        $this->assertStringNotContainsString('"=HYPERLINK', $csv);
    }
}
