<?php

namespace Tests\Feature\Crm;

use App\Models\Crm\CrmLead;
use App\Models\User;
use App\Services\Crm\CrmLeadService;
use App\Support\Crm\LeadOrigin;
use App\Support\OrgContext;
use App\Support\Roles;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * The pipeline board must count every lead that matches the filters, not just
 * the newest page, and the stats must follow the same filters.
 */
class CrmBoardTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private User $staff;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-16 12:00:00');
        $this->seed(RoleSeeder::class);
        $this->admin = User::factory()->create(['name' => 'Ada Admin']);
        $this->admin->assignRole(Roles::ADMIN);
        $this->staff = User::factory()->create(['name' => 'Sam Staff']);
        $this->staff->assignRole(Roles::STAFF);
        OrgContext::set(OrgContext::workspace());
        app(CrmLeadService::class)->ensureDefaults();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function lead(array $attrs): CrmLead
    {
        static $n = 0;
        $n++;

        $attrs = array_merge([
            'organization_id' => OrgContext::workspace()->id,
            'name' => "Lead $n", 'email' => "lead$n@example.com", 'status' => 'new',
            'source' => 'website', 'capture_method' => 'website_form', 'priority' => 'medium',
        ], $attrs);
        // Events are off here, so set the origin the model would work out on save.
        $attrs['origin'] ??= LeadOrigin::resolve($attrs['source'] ?? null, $attrs['capture_method'] ?? null);

        return CrmLead::withoutEvents(fn () => CrmLead::query()->forceCreate($attrs));
    }

    private function board(array $query = []): array
    {
        Sanctum::actingAs($this->admin);

        return $this->getJson('/api/v1/crm/leads/board?'.http_build_query($query))->assertOk()->json('data');
    }

    private function stage(array $board, string $status): array
    {
        return collect($board['stages'])->firstWhere('status', $status);
    }

    public function test_counts_every_lead_while_sending_only_the_first_page_per_stage(): void
    {
        // 30 recent "new" leads, then 4 older converted ones (the old board's 200-lead cut hid these).
        for ($i = 0; $i < 30; $i++) {
            $this->lead(['status' => 'new', 'source' => 'noel54', 'capture_method' => 'brn_form', 'updated_at' => now()->subMinutes($i)]);
        }
        for ($i = 0; $i < 4; $i++) {
            $this->lead(['status' => 'converted', 'budget_amount' => 1000, 'budget_currency' => 'GBP', 'updated_at' => now()->subYear()]);
        }
        $this->lead(['status' => 'converted', 'budget_amount' => 1270, 'budget_currency' => 'USD', 'updated_at' => now()->subYear()]);

        $board = $this->board(['per_stage' => 10]);

        $this->assertSame(35, $board['total']);
        $this->assertSame(30, $this->stage($board, 'new')['count']);
        $this->assertCount(10, $this->stage($board, 'new')['items']);
        $this->assertSame(5, $this->stage($board, 'converted')['count']);
        $this->assertCount(5, $this->stage($board, 'converted')['items']);
        // Stage value is in pounds: GBP budgets as they are, others converted.
        $usdInGbp = 1270 / (float) config('customers.fx_to_usd.GBP');
        $this->assertEqualsWithDelta(4000 + $usdInGbp, $this->stage($board, 'converted')['value_gbp'], 0.01);

        // The next page of a stage comes from the list endpoint, in the same order, without overlap.
        $first = collect($this->stage($board, 'new')['items'])->pluck('id');
        $next = collect($this->getJson('/api/v1/crm/leads?status=new&per_page=10&page=2')->assertOk()->json('data.items'))->pluck('id');
        $this->assertCount(10, $next);
        $this->assertEmpty($first->intersect($next));
    }

    public function test_filters_apply_to_the_board_and_the_stats_alike(): void
    {
        $this->lead(['status' => 'new', 'source' => 'noel54', 'capture_method' => 'brn_form', 'engine' => 'membership']);
        $this->lead(['status' => 'new', 'source' => 'event', 'capture_method' => 'event_seat']);
        $this->lead(['status' => 'converted', 'source' => 'website', 'capture_method' => 'consultation_form', 'engine' => 'paid_programmes', 'assigned_to_user_id' => $this->staff->id]);
        $this->lead(['status' => 'contacted', 'source' => 'website', 'capture_method' => 'website_form', 'is_hot' => true]);

        $cases = [
            [['source' => 'website'], 2],
            [['source' => 'contact_form'], 1],
            [['source' => 'consultation'], 1],
            [['source' => 'noel54'], 1],
            [['source' => 'event'], 1],
            [['engine' => 'membership'], 1],
            [['hot' => 1], 1],
            [['assigned_to_user_id' => $this->staff->id], 1],
            [['assigned_to_user_id' => 'none'], 3],
        ];

        foreach ($cases as [$filter, $expected]) {
            $this->assertSame($expected, $this->board($filter)['total'], json_encode($filter));
            $stats = $this->getJson('/api/v1/crm/leads/analytics?'.http_build_query($filter))->assertOk()->json('data');
            $this->assertSame($expected, $stats['total_leads'], 'analytics '.json_encode($filter));
        }
    }

    public function test_analytics_send_hints_and_hot_follows_the_settings_threshold(): void
    {
        config(['reporting.hot_leads.flag_score' => 70]);
        $lead = $this->lead(['score' => 75]);
        $lead->forceFill(['is_hot' => false])->save();

        Sanctum::actingAs($this->admin);
        $definitions = $this->getJson('/api/v1/crm/leads/analytics')->assertOk()->json('data.definitions');
        foreach (['crm.totalLeads', 'crm.weekGrowth', 'crm.trend', 'crm.team', 'crm.stage'] as $key) {
            $this->assertNotEmpty($definitions[$key]['how'] ?? null, $key);
        }
        $this->assertStringContainsString('fit score of 70 or more', $definitions['crm.stage']['note']);
        $this->assertStringContainsString('more than 7 days', $definitions['crm.stage']['note']);

        $this->getJson('/api/v1/crm/leads/'.$lead->id)->assertOk()->assertJsonPath('data.lead.is_hot', true);
        config(['reporting.hot_leads.flag_score' => 90]);
        $this->getJson('/api/v1/crm/leads/'.$lead->id)->assertOk()->assertJsonPath('data.lead.is_hot', false);
    }

    public function test_stats_use_the_real_arrival_date_not_the_import_date(): void
    {
        // Imported today, but the website record is from last year.
        $this->lead(['acquired_at' => '2025-03-01 10:00:00']);
        // Genuinely new this week (Monday 14 Dec).
        $this->lead(['acquired_at' => '2026-12-14 09:00:00']);

        Sanctum::actingAs($this->admin);
        $stats = $this->getJson('/api/v1/crm/leads/analytics')->assertOk()->json('data');

        $this->assertSame(2, $stats['total_leads']);
        $this->assertSame(1, $stats['month_new_leads']);
        $this->getJson('/api/v1/crm/leads/trend?period=month&date=2025-03-15')->assertOk()
            ->assertJsonPath('data.total', 1)->assertJsonPath('data.points.0.value', 1);
        $this->getJson('/api/v1/crm/leads/trend')->assertOk()->assertJsonPath('data.total', 1);
        $this->assertSame(1, collect($stats['daily_trend'])->firstWhere('day', 'Mon')['value']);

        $this->assertSame(1, $this->board(['acquired_from' => '2026-12-01'])['total']);
    }

    public function test_staff_board_only_counts_their_own_leads(): void
    {
        $this->lead(['assigned_to_user_id' => $this->staff->id]);
        $this->lead([]);

        Sanctum::actingAs($this->staff);
        $board = $this->getJson('/api/v1/crm/leads/board')->assertOk()->json('data');

        $this->assertSame(1, $board['total']);
    }

    public function test_label_filter_team_summary_and_calendar_follow_the_same_scope(): void
    {
        $this->lead(['status' => 'contacted', 'created_by_user_id' => $this->staff->id]);
        $this->lead(['status' => 'new', 'created_by_user_id' => $this->admin->id]);
        $board = $this->board(['status' => 'contacted']);
        $this->assertSame(1, $board['total']);
        $this->assertSame(['contacted'], array_column($board['stages'], 'status'));
        $this->getJson('/api/v1/crm/leads/analytics?status=contacted')->assertOk()
            ->assertJsonPath('data.team_total', 1)->assertJsonPath('data.top_creator.id', $this->staff->id);
        $url = '/api/v1/crm/leads/trend?status=contacted';
        $this->getJson($url)->assertOk()->assertJsonCount(7, 'data.points')
            ->assertJsonPath('data.total', 1)->assertJsonPath('data.points.2.value', 1);
        $this->getJson($url.'&period=month&date=2024-02-01')->assertOk()
            ->assertJsonCount(29, 'data.points')->assertJsonPath('data.total', 0);
        $this->getJson($url.'&period=year')->assertUnprocessable();
    }
}
