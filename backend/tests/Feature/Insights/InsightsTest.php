<?php

namespace Tests\Feature\Insights;

use App\Models\AppNotification;
use App\Models\Crm\CrmLead;
use App\Models\Crm\CrmLeadActivity;
use App\Models\Customers\Customer;
use App\Models\Customers\CustomerEngagement;
use App\Models\Insights\InsightAnomaly;
use App\Models\Marketing\Campaign;
use App\Models\Social\SocialPost;
use App\Models\User;
use App\Notifications\WeeklyDigestNotification;
use App\Services\Crm\CrmLeadService;
use App\Services\Insights\AnomalyDetector;
use App\Support\OrgContext;
use App\Support\Roles;
use Carbon\CarbonImmutable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Tests\Feature\Customers\CustomersTestCase;

/** /api/v1/insights, the anomaly and speed-to-lead alerts, and the weekly digest. */
class InsightsTest extends CustomersTestCase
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
        config(['insights.enabled' => true]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        CarbonImmutable::setTestNow();
        parent::tearDown();
    }

    private function sessions(string $day, int $count, array $attributes = []): void
    {
        $rows = [];
        for ($i = 0; $i < $count; $i++) {
            $key = $day.'-'.($attributes['country'] ?? 'x').'-'.($attributes['entry_route'] ?? 'r').'-'.$i;
            $rows[] = array_merge([
                'session_key' => $key, 'visitor_key' => 'v'.$key, 'started_at' => $day.' 10:00:00', 'ended_at' => $day.' 10:05:00',
                'source' => 'organic_search', 'page_views' => 2, 'routes' => '["Home_Page"]', 'entry_route' => 'Home_Page',
                'created_at' => now(), 'updated_at' => now(),
            ], $attributes);
        }
        DB::table('web_sessions')->insert($rows);
    }

    /** @param array<string, mixed> $attributes */
    private function lead(array $attributes = []): CrmLead
    {
        static $n = 0;
        $n++;
        $lead = new CrmLead;
        $lead->forceFill(array_merge([
            'organization_id' => OrgContext::workspace()->id,
            'name' => 'Lead '.$n, 'email' => "lead{$n}@example.com",
            'source' => 'website', 'capture_method' => 'website_form', 'status' => 'new',
            'acquired_at' => now()->subDays(5), 'created_at' => now()->subDays(5),
            'created_by_user_id' => $this->admin->id,
        ], $attributes))->save();

        return $lead;
    }

    private function logCall(CrmLead $lead, CarbonImmutable|Carbon $at, ?User $by = null): void
    {
        CrmLeadActivity::query()->create(['organization_id' => $lead->organization_id, 'crm_lead_id' => $lead->id,
            'created_by_user_id' => ($by ?? $this->admin)->id, 'type' => 'call', 'title' => 'Call', 'happened_at' => $at]);
    }

    public function test_a_day_is_flagged_only_when_it_is_far_from_normal_and_big_enough(): void
    {
        $steady = [20, 22, 19, 21, 20, 18, 23, 20, 21, 19, 22, 20, 20, 21];

        $this->assertNull(AnomalyDetector::judge(24, $steady, 3, 10), 'within normal swing');
        $spike = AnomalyDetector::judge(60, $steady, 3, 10);
        $this->assertSame('up', $spike['direction']);
        $this->assertEqualsWithDelta(20.0, $spike['baseline'], 0.01);
        $this->assertSame('down', AnomalyDetector::judge(2, $steady, 3, 10)['direction']);
        // 1 → 4 leads is a big relative jump but too small to alert on.
        $this->assertNull(AnomalyDetector::judge(4, [1, 0, 1, 1, 0, 1, 1], 3, 10));
    }

    public function test_the_morning_check_stores_anomalies_and_alerts_admins_and_supervisors_once(): void
    {
        $supervisor = $this->user(Roles::SUPERVISOR, 'Sam');
        $staff = $this->user(Roles::STAFF, 'Tim');
        for ($d = 28; $d >= 2; $d--) {
            $this->sessions(now()->subDays($d)->toDateString(), 20 + ($d % 3));
        }
        $this->sessions(now()->subDay()->toDateString(), 90);

        $this->artisan('insights:detect-anomalies')->assertSuccessful();

        $anomaly = InsightAnomaly::query()->where('metric', 'sessions')->firstOrFail();
        $this->assertSame('up', $anomaly->direction);
        $this->assertSame(90.0, $anomaly->value);
        $this->assertNotNull($anomaly->notified_at);
        $this->assertSame(1, AppNotification::query()->where('user_id', $this->admin->id)->where('type', 'insights.anomaly')->count());
        $this->assertSame(1, AppNotification::query()->where('user_id', $supervisor->id)->where('type', 'insights.anomaly')->count());
        $this->assertSame(0, AppNotification::query()->where('user_id', $staff->id)->count());

        $this->artisan('insights:detect-anomalies')->assertSuccessful();
        $this->assertSame(1, AppNotification::query()->where('user_id', $this->admin->id)->where('type', 'insights.anomaly')->count());

        $this->as($this->admin)->getJson('/api/v1/insights/anomalies')->assertOk()
            ->assertJsonPath('data.items.0.metric', 'sessions')
            ->assertJsonPath('data.items.0.direction', 'up');
    }

    public function test_the_page_measures_response_time_velocity_source_quality_demand_and_content(): void
    {
        $owner = $this->user(Roles::STAFF, 'Bayo');
        // Answered in 2 hours, qualified and won with £9,000 of revenue.
        $won = $this->lead(['assigned_to_user_id' => $owner->id, 'location' => 'Lagos, Nigeria',
            'engaged_at' => now()->subDays(4), 'qualified_at' => now()->subDays(3), 'converted_at' => now()->subDay(),
            'meta' => ['web_visit' => ['landing_route' => 'Market_Entry', 'source' => 'organic_search']]]);
        $this->logCall($won, now()->subDays(5)->addHours(2), $owner);
        // Winning the lead may already have made the customer and engagement.
        $engagement = CustomerEngagement::query()->where('crm_lead_id', $won->id)->first();
        $customer = $engagement?->customer ?? Customer::query()->create(['organization_id' => OrgContext::workspace()->id, 'name' => 'TechGlobal']);
        $customer->forceFill(['country' => 'Nigeria'])->save();
        ($engagement ?? new CustomerEngagement)->forceFill(['organization_id' => OrgContext::workspace()->id, 'crm_lead_id' => $won->id, 'customer_id' => $customer->id,
            'engine' => 'b2b_market_entry', 'product_name' => 'Market entry', 'value' => 9000, 'currency' => 'GBP', 'status' => 'active',
            'billing_type' => 'one_off', 'starts_at' => now()->subDay()])->save();
        // Answered in 10 hours (misses the 4-hour target).
        $slow = $this->lead(['assigned_to_user_id' => $owner->id, 'location' => 'Nairobi, Kenya',
            'meta' => ['web_visit' => ['landing_route' => 'Market_Entry', 'source' => 'social']]]);
        $this->logCall($slow, now()->subDays(5)->addHours(10), $owner);
        // Never answered, hot: overdue.
        $this->lead(['is_hot' => true, 'name' => 'Waiting Hot', 'source' => 'referral', 'capture_method' => 'manual']);
        // Arrived before the period: left out.
        $this->lead(['acquired_at' => now()->subDays(200), 'created_at' => now()->subDays(200)]);

        $this->sessions('2026-12-10', 30, ['country' => 'Nigeria', 'entry_route' => 'Market_Entry']);
        $this->sessions('2026-08-20', 10, ['country' => 'Nigeria']);
        $this->sessions('2026-12-11', 25, ['country' => 'Ghana', 'entry_route' => 'About_Us']);

        $staff = $this->user(Roles::STAFF, 'Tim');
        $this->as($staff)->getJson('/api/v1/insights')->assertForbidden();
        $this->as($this->admin)->getJson('/api/v1/insights?range=7d')->assertStatus(422);

        $data = $this->as($this->admin)->getJson('/api/v1/insights?range=90d')->assertOk()->json('data');

        $this->assertSame(3, $data['meta']['leads']);
        $s = $data['speedToLead'];
        $this->assertSame(4, $s['targetHours']);
        $this->assertSame(2, $s['responded']);
        $this->assertSame(1, $s['waiting']);
        $this->assertEquals(6.0, $s['medianHours']);
        $this->assertEquals(33.3, $s['withinTargetRate']);
        $this->assertSame('Waiting Hot', $s['overdue'][0]['name']);
        $this->assertTrue($s['overdue'][0]['hot']);
        $bayo = collect($s['byOwner'])->firstWhere('name', 'Bayo');
        $this->assertSame(2, $bayo['leads']);
        $this->assertEquals(50.0, $bayo['withinTargetRate']);

        $v = $data['velocity'];
        $this->assertSame(['leads' => 3, 'engaged' => 2, 'qualified' => 1, 'won' => 1], $v['stages']);
        $this->assertEquals(33.3, $v['stepRates']['overall']);
        $this->assertEquals(4.0, $v['medianDays']['leadToWon']);

        $website = collect($data['sourceQuality']['sources'])->firstWhere('key', 'website');
        $this->assertSame(2, $website['leads']);
        $this->assertEquals(50.0, $website['winRate']);
        $this->assertEquals(9000.0, $website['revenueGbp']);
        $this->assertEquals(4500.0, $website['revenuePerLeadGbp']);
        $this->assertSame(1, collect($data['sourceQuality']['websiteChannels'])->firstWhere('key', 'organic_search')['won']);

        $nigeria = collect($data['demand']['countries'])->firstWhere('country', 'Nigeria');
        $this->assertSame(30, $nigeria['sessions']);
        $this->assertSame(10, $nigeria['sessionsPrevious']);
        $this->assertSame('rising', $nigeria['signal']);
        $this->assertSame(1, $nigeria['leads']);
        $this->assertSame(1, collect($data['demand']['countries'])->firstWhere('country', 'Kenya')['leads']);
        $this->assertContains('Nigeria', $data['demand']['rising']);
        $this->assertEquals(9000.0, $nigeria['revenueGbp']);

        $page = collect($data['content']['pages'])->firstWhere('route', 'Market_Entry');
        $this->assertSame(30, $page['sessions']);
        $this->assertSame(2, $page['leads']);
        $this->assertEquals(9000.0, $page['revenueGbp']);
        $this->assertSame('About_Us', $data['content']['missedOpportunities'][0]['route']);
        $this->assertArrayHasKey('insights.speed_to_lead', $data['definitions']);
    }

    public function test_a_hot_lead_past_the_target_alerts_its_owner_once(): void
    {
        $owner = $this->user(Roles::STAFF, 'Bayo');
        $hot = $this->lead(['is_hot' => true, 'assigned_to_user_id' => $owner->id, 'acquired_at' => now()->subHours(6), 'created_at' => now()->subHours(6)]);
        $this->lead(['is_hot' => false, 'assigned_to_user_id' => $owner->id, 'acquired_at' => now()->subHours(6), 'created_at' => now()->subHours(6)]);
        $answered = $this->lead(['is_hot' => true, 'assigned_to_user_id' => $owner->id, 'acquired_at' => now()->subHours(6), 'created_at' => now()->subHours(6)]);
        $this->logCall($answered, now()->subHours(5), $owner);
        $this->lead(['is_hot' => true, 'assigned_to_user_id' => $owner->id, 'acquired_at' => now()->subHour(), 'created_at' => now()->subHour()]);

        $this->artisan('insights:speed-to-lead-alerts')->assertSuccessful();
        $this->artisan('insights:speed-to-lead-alerts')->assertSuccessful();

        $alerts = AppNotification::query()->where('user_id', $owner->id)->where('type', 'insights.speed_to_lead')->get();
        $this->assertCount(1, $alerts);
        $this->assertSame($hot->id, (int) $alerts->first()->reference_id);
    }

    public function test_the_weekly_digest_goes_to_admins_and_supervisors_on_its_day(): void
    {
        Notification::fake();
        $supervisor = $this->user(Roles::SUPERVISOR, 'Sam');
        $staff = $this->user(Roles::STAFF, 'Tim');
        $this->lead(['acquired_at' => now()->subDays(2), 'created_at' => now()->subDays(2)]);
        $this->sessions(now()->subDays(3)->toDateString(), 12);

        // 16 Dec 2026 is a Wednesday: not the digest day.
        $this->artisan('insights:weekly-digest')->assertSuccessful();
        Notification::assertNothingSent();

        $this->artisan('insights:weekly-digest --force')->assertSuccessful();
        Notification::assertSentTo([$this->admin, $supervisor], WeeklyDigestNotification::class, function (WeeklyDigestNotification $n) {
            $text = implode("\n", $n->toMail($this->admin)->introLines);

            return str_contains($text, '**New leads:** 1') && str_contains($text, '**Website visits:** 12');
        });
        Notification::assertNotSentTo($staff, WeeklyDigestNotification::class);
    }

    /** A website action (download, consultation, seat) linked to the lead it became. */
    private function legacy(string $resource, int $id, CrmLead $lead, string $at, array $columns = []): void
    {
        DB::table('legacy_'.$resource)->insert(array_merge(['legacy_id' => $id, 'legacy_created_at' => $at, 'created_at' => now(), 'updated_at' => now()], $columns));
        DB::table('legacy_links')->insert(['organization_id' => OrgContext::workspace()->id, 'legacy_resource' => $resource, 'legacy_id' => $id,
            'crm_lead_id' => $lead->id, 'outcome' => 'created', 'processed_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
    }

    public function test_the_morning_check_watches_unfinished_forms_social_engagement_and_late_answers(): void
    {
        // Forms: about 30% left unfinished each day, then 80% on the day judged
        // (the abandon delay is 24 hours, so forms are judged two days back).
        $judged = now()->subDays(2)->toDateString();
        $id = 0;
        for ($d = 30; $d >= 2; $d--) {
            $day = now()->subDays($d)->toDateString();
            $unfinished = $day === $judged ? 16 : 6;
            for ($i = 0; $i < 20; $i++) {
                DB::table('legacy_contact_drafts')->insert(['legacy_id' => ++$id, 'status' => $i < $unfinished ? 'in_progress' : 'submitted',
                    'legacy_created_at' => $day.' 09:00:00', 'created_at' => now(), 'updated_at' => now()]);
            }
        }
        // Social: a LinkedIn page with ~40 engagements a day drops to 3.
        $account = DB::table('social_accounts')->insertGetId(['provider' => 'linkedin', 'platform' => 'linkedin', 'external_id' => 'p23',
            'name' => 'P23 Africa', 'status' => 'connected', 'tracked' => true, 'created_at' => now(), 'updated_at' => now()]);
        for ($d = 28; $d >= 1; $d--) {
            DB::table('social_account_metrics')->insert(['social_account_id' => $account, 'date' => now()->subDays($d)->toDateString(),
                'metric' => 'engagements', 'value' => $d === 1 ? 3 : 40 + ($d % 4), 'created_at' => now(), 'updated_at' => now()]);
        }

        $this->artisan('insights:detect-anomalies')->assertSuccessful();

        $forms = InsightAnomaly::query()->where('metric', 'forms.unfinished_share')->firstOrFail();
        $this->assertSame($judged, $forms->day);
        $this->assertSame('up', $forms->direction);
        $this->assertSame(80.0, $forms->value);
        $this->assertNull($forms->toPayload()['changePercent']);
        $this->assertStringContainsString('80% of those started', $forms->summary());
        $this->assertStringContainsString('up 50 points', $forms->summary());
        // Judged for an earlier day, it still reaches the bell in the same morning's alert.
        $this->assertNotNull($forms->notified_at);
        $this->assertSame(1, AppNotification::query()->where('user_id', $this->admin->id)->where('type', 'insights.anomaly')->count());

        $social = InsightAnomaly::query()->where('metric', 'social.engagements.'.$account)->firstOrFail();
        $this->assertSame('down', $social->direction);
        $this->assertSame('Engagements on Linkedin (P23 Africa)', $social->label);
    }

    public function test_a_late_answer_counts_by_the_day_the_lead_arrived(): void
    {
        $judged = now()->subDays(2)->startOfDay();
        for ($d = 30; $d >= 2; $d--) {
            $day = now()->subDays($d)->startOfDay()->addHours(9);
            $late = $d === 2 ? 14 : 1;
            for ($i = 0; $i < 12; $i++) {
                $lead = $this->lead(['acquired_at' => $day, 'created_at' => $day]);
                $this->logCall($lead, $day->copy()->addHours($i < $late ? 9 : 1));
            }
        }

        $this->artisan('insights:detect-anomalies')->assertSuccessful();

        $late = InsightAnomaly::query()->where('metric', 'leads.answered_late')->firstOrFail();
        $this->assertSame($judged->toDateString(), $late->day);
        $this->assertSame(12.0, $late->value);
    }

    public function test_demand_and_content_count_downloads_consultations_events_and_social_posts(): void
    {
        $ng = $this->lead(['location' => 'Lagos, Nigeria', 'converted_at' => now()->subDay(),
            'meta' => ['web_visit' => ['landing_route' => 'Home_Page', 'source' => 'social', 'utm_campaign' => 'Q4-Launch', 'utm_content' => 'post-1']]]);
        $ke = $this->lead(['location' => 'Nairobi, Kenya']);
        $this->legacy('playbook_downloads', 1, $ng, now()->subDays(3)->toDateTimeString(), ['email' => 'a@x.com']);
        $this->legacy('playbook_downloads', 2, $ke, now()->subDays(3)->toDateTimeString(), ['email' => 'b@x.com']);
        DB::table('legacy_playbook_downloads')->insert(['legacy_id' => 3, 'legacy_created_at' => now()->subDays(2), 'created_at' => now(), 'updated_at' => now()]);
        $this->legacy('consultation_applications', 1, $ke, now()->subDays(4)->toDateTimeString(), ['submitted_at' => now()->subDays(4)]);
        DB::table('legacy_events')->insert(['legacy_id' => 7, 'title' => 'Lagos Founders Breakfast', 'created_at' => now(), 'updated_at' => now()]);
        $this->legacy('seats', 1, $ng, now()->subDays(6)->toDateTimeString(), ['event_id' => 7]);
        DB::table('legacy_seats')->insert(['legacy_id' => 2, 'event_id' => 7, 'legacy_created_at' => now()->subDays(6), 'created_at' => now(), 'updated_at' => now()]);

        $account = DB::table('social_accounts')->insertGetId(['provider' => 'linkedin', 'platform' => 'linkedin', 'external_id' => 'p23',
            'name' => 'P23 Africa', 'status' => 'connected', 'tracked' => true, 'created_at' => now(), 'updated_at' => now()]);
        SocialPost::query()->create(['social_account_id' => $account, 'external_id' => 'x1', 'title' => 'Launching our Q4 programme',
            'utm_campaign' => 'q4-launch', 'utm_content' => 'post-1', 'published_at' => now()->subDays(8)]);
        $this->sessions(now()->subDays(5)->toDateString(), 4, ['utm_campaign' => 'q4-launch', 'utm_content' => 'post-1', 'source' => 'social']);

        $data = $this->as($this->admin)->getJson('/api/v1/insights?range=30d')->assertOk()->json('data');

        $countries = collect($data['demand']['countries'])->keyBy('country');
        $this->assertSame(1, $countries['Nigeria']['guideDownloads']);
        $this->assertSame(1, $countries['Kenya']['guideDownloads']);
        $this->assertSame(1, $countries['Kenya']['consultations']);
        $this->assertSame(0, $countries['Nigeria']['consultations']);

        $playbook = collect($data['content']['guides'])->firstWhere('key', 'playbook_downloads');
        $this->assertSame('Founders Playbook', $playbook['title']);
        $this->assertSame(3, $playbook['downloads']);
        $this->assertSame(2, $playbook['leads']);
        $this->assertSame(1, $playbook['won']);

        $event = $data['content']['events'][0];
        $this->assertSame('Lagos Founders Breakfast', $event['title']);
        $this->assertSame(2, $event['seats']);
        $this->assertSame(1, $event['leads']);

        $post = $data['content']['socialPosts'][0];
        $this->assertSame('Launching our Q4 programme', $post['title']);
        $this->assertSame(4, $post['visits']);
        $this->assertSame(1, $post['leads']);
        $this->assertSame(1, $post['won']);
    }

    public function test_the_digest_lists_new_hot_leads_top_campaigns_and_content(): void
    {
        Notification::fake();
        Campaign::query()->create(['organization_id' => OrgContext::workspace()->id, 'name' => 'Q4 launch', 'utm_campaign' => 'q4-launch']);
        $this->lead(['is_hot' => true, 'name' => 'Ngozi', 'company_name' => 'Acme', 'acquired_at' => now()->subDays(2), 'created_at' => now()->subDays(2),
            'meta' => ['web_visit' => ['landing_route' => 'Market_Entry', 'utm_campaign' => 'Q4-Launch']]]);
        $this->sessions(now()->subDays(3)->toDateString(), 5, ['utm_campaign' => 'q4-launch']);
        DB::table('legacy_playbook_downloads')->insert(['legacy_id' => 1, 'legacy_created_at' => now()->subDays(2), 'created_at' => now(), 'updated_at' => now()]);

        $this->artisan('insights:weekly-digest --force')->assertSuccessful();

        Notification::assertSentTo($this->admin, WeeklyDigestNotification::class, function (WeeklyDigestNotification $n) {
            $text = implode("\n", $n->toMail($this->admin)->introLines);

            return str_contains($text, '**1 new hot lead:** Ngozi (Acme) · not assigned')
                && str_contains($text, '**Top campaigns:** Q4 launch: 1 lead from 5 visits')
                && str_contains($text, 'Market Entry: 1 lead')
                && str_contains($text, 'Founders Playbook: 1 download');
        });
    }

    public function test_while_insights_is_hidden_nobody_is_alerted_or_emailed_but_history_is_kept(): void
    {
        config(['insights.enabled' => false]);
        Notification::fake();
        $owner = $this->user(Roles::STAFF, 'Bayo');
        $this->lead(['is_hot' => true, 'assigned_to_user_id' => $owner->id, 'acquired_at' => now()->subHours(6), 'created_at' => now()->subHours(6)]);
        for ($d = 28; $d >= 2; $d--) {
            $this->sessions(now()->subDays($d)->toDateString(), 20 + ($d % 3));
        }
        $this->sessions(now()->subDay()->toDateString(), 90);

        $this->artisan('insights:detect-anomalies')->assertSuccessful();
        $this->artisan('insights:speed-to-lead-alerts')->assertSuccessful();
        // It is the digest's day and hour, so only the switch holds it back.
        $local = CarbonImmutable::now((string) config('reporting.schedule_timezone', 'UTC'));
        config(['insights.digest.day' => (string) $local->dayOfWeekIso, 'insights.digest.hour' => $local->hour]);
        $this->artisan('insights:weekly-digest')->assertSuccessful();

        $this->assertSame(1, InsightAnomaly::query()->where('metric', 'sessions')->count());
        $this->assertSame(0, AppNotification::query()->where('type', 'like', 'insights.%')->count());
        $this->assertSame(0, DB::table('insight_sla_alerts')->count());
        Notification::assertNothingSent();
    }
}
