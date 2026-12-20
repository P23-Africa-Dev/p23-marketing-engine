<?php

namespace Tests\Feature\Analytics;

use App\Jobs\RebuildWebSessionsJob;
use App\Legacy\LegacyResources;
use App\Legacy\Sync\LegacyUpserter;
use App\Models\Crm\CrmLead;
use App\Models\User;
use App\Services\Analytics\LeadVisitMatcher;
use App\Services\Analytics\TrafficSourceClassifier;
use App\Services\Analytics\WebSessionBuilder;
use App\Services\Crm\CrmLeadService;
use App\Services\Dashboard\ExecutiveDashboardService;
use App\Support\CustomerEngines;
use App\Support\OrgContext;
use App\Support\Roles;
use Carbon\CarbonImmutable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Testing\TestResponse;
use Tests\Feature\Customers\CustomersTestCase;

class WebsiteAnalyticsTest extends CustomersTestCase
{
    private const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

    private User $admin;

    private int $visitId = 0;

    protected function setUp(): void
    {
        parent::setUp();
        config(['analytics.cache_seconds' => 0]);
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
    private function visit(string $at, string $route = 'Home_Page', array $attributes = []): int
    {
        $id = ++$this->visitId;
        DB::table('legacy_page_visits')->insert(array_merge([
            'legacy_id' => $id,
            'route_name' => $route,
            'page_title' => str_replace('_', ' ', $route),
            'page_url' => 'https://p23africa.com/'.strtolower($route),
            'device_type' => 'desktop',
            'ip_address' => '10.0.0.1',
            'user_agent' => self::UA,
            'referrer' => null,
            'country' => 'Nigeria',
            'time_on_page' => null,
            'legacy_created_at' => $at,
            'created_at' => now(), 'updated_at' => now(),
        ], $attributes));

        return $id;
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

    private function contact(int $legacyId, string $ip, string $submittedAt, array $attributes = []): void
    {
        DB::table('legacy_contact_submissions')->insert(array_merge([
            'legacy_id' => $legacyId, 'name' => 'Ola', 'email' => "c{$legacyId}@example.com", 'ip_address' => $ip,
            'submitted_at' => $submittedAt, 'legacy_created_at' => $submittedAt, 'created_at' => now(), 'updated_at' => now(),
        ], $attributes));
    }

    private function build(): void
    {
        app(WebSessionBuilder::class)->rebuild();
        app(LeadVisitMatcher::class)->run(all: true);
    }

    private function data(string $path, ?User $user = null): array
    {
        $this->as($user ?? $this->admin);

        return $this->getJson('/api/v1/analytics/'.$path)->assertOk()->assertJsonPath('success', true)->json('data');
    }

    // ---- source rules ---------------------------------------------------------

    public function test_traffic_sources_follow_the_documented_rules(): void
    {
        $c = app(TrafficSourceClassifier::class);
        $cases = [
            // [landing URL, referrer, source, platform]
            ['https://p23africa.com/?utm_source=ig&utm_medium=social&utm_content=link_in_bio', 'https://l.instagram.com/', 'social', 'instagram'],
            ['https://p23africa.com/', 'https://l.instagram.com/', 'social', 'instagram'],
            ['https://p23africa.com/?utm_source=linkedin.company&utm_medium=social', null, 'social', 'linkedin'],
            ['https://p23africa.com/', 'android-app://com.linkedin.android/', 'social', 'linkedin'],
            ['https://p23africa.com/?fbclid=IwAR123', null, 'social', 'facebook'],
            // Ad click ids mark a paid click even with a search or social referrer, or no referrer at all.
            ['https://p23africa.com/?gclid=Cj0KCQ', 'https://www.google.com/', 'paid', null],
            ['https://p23africa.com/?gbraid=0AAAA', null, 'paid', null],
            ['https://p23africa.com/?wbraid=Cj0', null, 'paid', null],
            ['https://p23africa.com/?msclkid=abc123', 'https://www.bing.com/', 'paid', null],
            ['https://p23africa.com/?li_fat_id=9f1c', 'https://www.linkedin.com/', 'paid', 'linkedin'],
            ['https://p23africa.com/?ttclid=E.C.P', null, 'paid', 'tiktok'],
            ['https://p23africa.com/?gclid=Cj0&utm_source=newsletter&utm_medium=email', null, 'paid', null],
            ['https://p23africa.com/?gclid=', 'https://www.google.com/', 'organic_search', null],
            ['https://p23africa.com/', 'https://m.facebook.com/', 'social', 'facebook'],
            ['https://p23africa.com/', 'https://t.co/abc', 'social', 'x'],
            ['https://p23africa.com/', 'https://www.tiktok.com/', 'social', 'tiktok'],
            ['https://p23africa.com/', 'https://www.youtube.com/', 'social', 'youtube'],
            ['https://p23africa.com/', 'https://www.threads.net/', 'social', 'threads'],
            ['https://p23africa.com/', 'https://www.google.com/', 'organic_search', null],
            ['https://p23africa.com/', 'https://www.google.co.uk/', 'organic_search', null],
            ['https://p23africa.com/', 'android-app://com.google.android.googlequicksearchbox/', 'organic_search', null],
            ['https://p23africa.com/', 'https://www.bing.com/', 'organic_search', null],
            ['https://p23africa.com/', 'android-app://com.google.android.gm/', 'email', null],
            ['https://p23africa.com/?utm_source=newsletter&utm_medium=email', null, 'email', null],
            ['https://p23africa.com/?utm_source=chatgpt.com', null, 'ai', null],
            ['https://p23africa.com/', 'https://chatgpt.com/', 'ai', null],
            ['https://p23africa.com/?utm_source=facebook&utm_medium=cpc', 'https://www.google.com/', 'paid', 'facebook'],
            ['https://p23africa.com/about', 'https://p23africa.com/', 'direct', null],
            ['https://p23africa.com/about', 'https://P23AFRICA.COM./', 'direct', null],
            ['https://p23africa.com/about', 'https://www.p23africa.com/services', 'direct', null],
            ['https://p23africa.com/', null, 'direct', null],
            ['https://p23africa.com/', 'https://dnurudeen.github.io/', 'referral', null],
            ['https://p23africa.com/?utm_source=idealist&utm_medium=referral', null, 'referral', null],
        ];
        foreach ($cases as [$url, $referrer, $source, $platform]) {
            $r = $c->classify($url, $referrer);
            $this->assertSame([$source, $platform], [$r['source'], $r['platform']], "{$url} from ".($referrer ?? 'no referrer'));
        }
        $this->assertNull($c->classify('https://p23africa.com/?utm_source=ig', null)['utm_campaign']);
    }

    // ---- sessions -------------------------------------------------------------

    public function test_visits_become_sessions_with_a_30_minute_gap_and_bots_left_out(): void
    {
        // Person A: three pages within 30 minutes, then back 2 hours later.
        $this->visit('2026-12-10 09:00:00', 'Home_Page', ['referrer' => 'https://www.google.com/']);
        $this->visit('2026-12-10 09:10:00', 'Service_Page', ['referrer' => 'https://p23africa.com/']);
        $this->visit('2026-12-10 09:35:00', 'Contact_Page', ['time_on_page' => 40]);
        $this->visit('2026-12-10 11:40:00', 'Home_Page');
        // Person B (other device): one page.
        $this->visit('2026-12-10 09:05:00', 'About_Page', ['ip_address' => '10.0.0.2']);
        // Bots: flagged by the website, a crawler UA, and a non-browser UA.
        $this->visit('2026-12-10 09:06:00', 'Home_Page', ['ip_address' => '10.0.0.3', 'is_bot' => true]);
        $this->visit('2026-12-10 09:07:00', 'Home_Page', ['ip_address' => '10.0.0.4', 'user_agent' => 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)']);
        $this->visit('2026-12-10 09:08:00', 'Home_Page', ['ip_address' => '10.0.0.5', 'user_agent' => 'python-requests/2.31']);

        app(WebSessionBuilder::class)->rebuild();
        $sessions = DB::table('web_sessions')->orderBy('started_at')->get();

        $this->assertCount(3, $sessions);
        [$a1, $b, $a2] = [$sessions[0], $sessions[1], $sessions[2]];
        $this->assertSame([3, 'organic_search', 'Home_Page'], [(int) $a1->page_views, $a1->source, $a1->entry_route]);
        $this->assertSame(40, (int) $a1->measured_seconds);
        $this->assertTrue((bool) $a1->engaged);
        $this->assertTrue((bool) $a1->high_intent);
        $this->assertSame(['Home_Page', 'Service_Page', 'Contact_Page'], json_decode($a1->routes, true));
        $this->assertSame([1, 'direct'], [(int) $b->page_views, $b->source]);
        $this->assertFalse((bool) $b->engaged);
        $this->assertSame($a1->visitor_key, $a2->visitor_key);
        $this->assertSame('2026-12-10 11:40:00', CarbonImmutable::parse($a2->started_at)->format('Y-m-d H:i:s'));
    }

    public function test_website_session_ids_group_visits_and_incremental_rebuilds_match_a_full_build(): void
    {
        // Same website session id across a 50-minute gap stays one session.
        $this->visit('2026-12-12 10:00:00', 'Home_Page', ['visit_session_id' => 'sid-1', 'visitor_id' => 'vid-1']);
        $this->visit('2026-12-12 10:50:00', 'NOEL_Form_Page', ['visit_session_id' => 'sid-1', 'visitor_id' => 'vid-1']);
        foreach (range(0, 20) as $i) {
            $this->visit(CarbonImmutable::parse('2026-12-11 08:00:00')->addMinutes($i * 17)->format('Y-m-d H:i:s'), $i % 2 ? 'About_Page' : 'Home_Page', ['ip_address' => '10.1.0.'.($i % 3)]);
        }

        app(WebSessionBuilder::class)->rebuild();
        $full = DB::table('web_sessions')->orderBy('session_key')->get(['session_key', 'page_views', 'started_at', 'ended_at'])->toArray();
        $this->assertSame(2, (int) DB::table('web_sessions')->where('session_key', 's:sid-1')->value('page_views'));
        $this->assertSame('vid-1', DB::table('web_sessions')->where('session_key', 's:sid-1')->value('visitor_key'));

        // A later visit arrives; rebuilding from it gives the same result as rebuilding everything.
        $this->visit('2026-12-11 13:50:00', 'Contact_Page', ['ip_address' => '10.1.0.2']);
        app(WebSessionBuilder::class)->rebuild(CarbonImmutable::parse('2026-12-11 13:50:00'));
        $incremental = DB::table('web_sessions')->orderBy('session_key')->get(['session_key', 'page_views', 'started_at', 'ended_at'])->toArray();
        app(WebSessionBuilder::class)->rebuild();
        $again = DB::table('web_sessions')->orderBy('session_key')->get(['session_key', 'page_views', 'started_at', 'ended_at'])->toArray();

        $this->assertEquals($again, $incremental);
        $this->assertNotEquals($full, $again);
    }

    public function test_page_visit_sync_queues_a_session_rebuild(): void
    {
        Queue::fake();
        app(LegacyUpserter::class)->upsert('page_visits', [[
            'id' => 501, 'route_name' => 'Home_Page', 'page_url' => 'https://p23africa.com/', 'user_agent' => self::UA,
            'ip_address' => '10.0.0.9', 'is_bot' => false, 'visitor_id' => 'v9', 'visit_session_id' => 's9',
            'created_at' => '2026-12-16T10:00:00Z', 'updated_at' => '2026-12-16T10:00:00Z',
        ]]);

        Queue::assertPushed(RebuildWebSessionsJob::class, fn ($job) => str_starts_with($job->from, '2026-12-16 10:00'));
        $this->assertSame([0, 'v9', 's9'], array_values((array) DB::table('legacy_page_visits')->where('legacy_id', 501)->first(['is_bot', 'visitor_id', 'visit_session_id'])));
    }

    public function test_tracked_events_sync_only_once_switched_on(): void
    {
        config(['legacy.optional_resources.tracked_events' => false]);
        $this->assertNotContains('tracked_events', LegacyResources::keys());
        config(['legacy.optional_resources.tracked_events' => true]);
        $this->assertContains('tracked_events', LegacyResources::keys());
        $this->assertContains('page_visits', LegacyResources::keys());
    }

    // ---- lead ↔ visit ---------------------------------------------------------

    public function test_leads_are_matched_to_their_visit_by_session_id_or_ip_within_24_hours(): void
    {
        $this->visit('2026-12-14 08:00:00', 'Market_Entry_Page', ['ip_address' => '41.0.0.1', 'page_url' => 'https://p23africa.com/market-entry?utm_source=linkedin&utm_medium=social&utm_campaign=dec-launch']);
        $this->visit('2026-12-14 09:00:00', 'NOEL_Page', ['ip_address' => '41.0.0.2', 'visit_session_id' => 'sid-9', 'referrer' => 'https://l.instagram.com/']);
        $this->visit('2026-12-10 09:00:00', 'Home_Page', ['ip_address' => '41.0.0.3']);

        $this->contact(1, '41.0.0.1', '2026-12-14 08:20:00');
        $this->contact(2, '41.0.0.9', '2026-12-14 09:30:00', ['visit_session_id' => 'sid-9']);
        $this->contact(3, '41.0.0.3', '2026-12-14 10:00:00'); // visit was 4 days earlier → no match
        $byIp = $this->lead(['meta' => ['legacy' => ['resource' => 'contact_submissions', 'id' => 1]], 'budget_amount' => 5000, 'budget_currency' => 'GBP']);
        $byId = $this->lead(['meta' => ['legacy' => ['resource' => 'contact_submissions', 'id' => 2]]]);
        $none = $this->lead(['meta' => ['legacy' => ['resource' => 'contact_submissions', 'id' => 3]]]);
        $updatedAt = $byIp->fresh()->updated_at;

        $this->build();

        $this->assertSame(['social', 'linkedin', 'Market_Entry_Page', 'dec-launch', 'ip_24h'], array_values(array_intersect_key(
            $byIp->fresh()->meta['web_visit'], array_flip(['source', 'platform', 'landing_route', 'utm_campaign', 'matched_by']))));
        $this->assertSame(['instagram', 'session'], [$byId->fresh()->meta['web_visit']['platform'], $byId->fresh()->meta['web_visit']['matched_by']]);
        $this->assertSame(['unknown', 'none'], [$none->fresh()->meta['web_visit']['source'], $none->fresh()->meta['web_visit']['matched_by']]);
        $this->assertEquals($updatedAt, $byIp->fresh()->updated_at);
    }

    // ---- API ------------------------------------------------------------------

    public function test_access_and_validation(): void
    {
        $this->getJson('/api/v1/analytics/website')->assertUnauthorized();
        $this->as($this->user(Roles::STAFF, 'Sam'));
        $this->getJson('/api/v1/analytics/website')->assertForbidden();
        $this->getJson('/api/v1/analytics/social/linkedin')->assertForbidden();

        $this->as($this->user(Roles::SUPERVISOR, 'Sue'));
        $this->getJson('/api/v1/analytics/website')->assertOk();
        $this->getJson('/api/v1/analytics/website?range=2y')->assertStatus(422)->assertJsonPath('errors.range.0', 'Expected 7d, 30d, 90d, 1y or all');
        // The last 12 months is the default and a valid choice.
        $this->getJson('/api/v1/analytics/website?range=1y')->assertOk();
        $this->getJson('/api/v1/analytics/social/export?range=2w')->assertStatus(422);
        $this->getJson('/api/v1/analytics/social/myspace')->assertNotFound()->assertJsonPath('success', false);
    }

    public function test_website_tab_is_built_from_sessions_and_adds_up(): void
    {
        // This period: 4 sessions (google ×2, instagram, direct); 1 bounce on About.
        $this->visit('2026-12-14 08:00:00', 'Market_Entry_Page', ['ip_address' => '41.0.0.1', 'referrer' => 'https://www.google.com/', 'time_on_page' => 90]);
        $this->visit('2026-12-14 08:05:00', 'Contact_Page', ['ip_address' => '41.0.0.1', 'time_on_page' => 30]);
        $this->visit('2026-12-13 08:00:00', 'Market_Entry_Page', ['ip_address' => '41.0.0.4', 'referrer' => 'https://www.google.com/']);
        $this->visit('2026-12-13 08:02:00', 'Service_Page', ['ip_address' => '41.0.0.4']);
        $this->visit('2026-12-12 08:00:00', 'NOEL_Page', ['ip_address' => '41.0.0.2', 'referrer' => 'https://l.instagram.com/']);
        $this->visit('2026-12-12 08:03:00', 'NOEL_Form_Page', ['ip_address' => '41.0.0.2']);
        $this->visit('2026-12-11 08:00:00', 'About_Page', ['ip_address' => '41.0.0.3']);
        // Previous period: 1 session. Bots: ignored.
        $this->visit('2026-11-01 08:00:00', 'Home_Page', ['ip_address' => '41.0.0.8']);
        $this->visit('2026-12-14 08:00:00', 'Home_Page', ['ip_address' => '66.0.0.1', 'user_agent' => 'curl/8.0']);

        $this->contact(1, '41.0.0.1', '2026-12-14 08:10:00');
        $this->lead(['meta' => ['legacy' => ['resource' => 'contact_submissions', 'id' => 1]], 'budget_amount' => 2500, 'budget_currency' => 'GBP', 'acquired_at' => '2026-12-14 08:10:00']);
        $this->lead(['capture_method' => 'brn_form', 'budget_amount' => 100, 'budget_currency' => 'USD', 'acquired_at' => '2026-12-12 09:00:00']);
        $this->lead(['capture_method' => 'manual', 'source' => 'manual', 'budget_amount' => 9999, 'acquired_at' => '2026-12-12 09:00:00']); // not a website lead
        $this->build();

        $d = $this->data('website?range=30d');

        $this->assertSame(4, $d['hero']['primaryValue']);
        $this->assertSame('4 visitors', $d['hero']['secondaryBadge']);
        $this->assertEquals(300, $d['hero']['deltaPct']); // 4 vs 1
        $this->assertStringContainsString('Bounce rate 25%', $d['hero']['subtext']);
        $this->assertStringContainsString('Avg. time on page 1m 00s (2 measured views)', $d['hero']['subtext']);
        $this->assertSame('Refresh data', $d['hero']['simulateLabel']);
        $this->assertSame(1, $d['meta']['botViewsExcluded']);

        $usd = CustomerEngines::toGbp(100, 'USD');
        $this->assertSame(ExecutiveDashboardService::gbp(2500 + $usd), $d['bar1']['valueFormatted']);
        $this->assertStringContainsString('from 2 website leads (1 matched to their visit)', $d['bar1']['subtext']);
        $this->assertSame('50%', $d['bar2Left']['valueFormatted']); // 2 leads ÷ 4 sessions
        $this->assertSame('3', $d['bar2Right']['valueFormatted']);

        // Donut and table add up to the hero.
        $this->assertSame(4, array_sum(array_column($d['donut']['segments'], 'count')));
        $this->assertEquals(100, round(array_sum(array_column($d['donut']['segments'], 'percentage')), 2));
        $this->assertSame(2, collect($d['donut']['segments'])->firstWhere('name', 'Organic Search')['count']);
        $this->assertSame('50% CVR', collect($d['donut']['segments'])->firstWhere('name', 'Organic Search')['highlightMetric']);
        $this->assertSame(4, array_sum(array_column($d['reportTable']['rows'], 'volume')));

        $market = collect($d['reportTable']['rows'])->firstWhere('name', 'Market Entry Page');
        $this->assertSame(['B2B Market Entry', 'Organic Search', 2, '1m 30s', '0%', 1, 50.0, '£2,500'],
            [$market['group'], $market['tag'], $market['volume'], $market['metricA'], $market['metricB'], $market['leads'], (float) $market['ratePct'], $market['revenueFormatted']]);
        $about = collect($d['reportTable']['rows'])->firstWhere('name', 'About Page');
        $this->assertSame(['General', '—', '100%'], [$about['group'], $about['metricA'], $about['metricB']]);

        // Funnel stages narrow and start at all sessions.
        $counts = array_column($d['funnel']['stages'], 'count');
        $this->assertSame([4, 3, 3], array_slice($counts, 0, 3));
        $this->assertSame(2, $counts[4]);
        $this->assertSame('Forms Started or Sent', $d['funnel']['stages'][3]['stage']);

        // Without CTA events, completed actions are listed (1 contact form).
        $this->assertSame('Completed Website Actions', $d['trackedAssets']['title']);
        $this->assertSame(1, collect($d['trackedAssets']['items'])->firstWhere('id', 'act-contact')['clicks']);
        $this->assertFalse($d['meta']['ctaTracking']);

        foreach (['website.hero', 'website.pipeline', 'website.cvr', 'website.engaged', 'website.landingPages', 'website.sources', 'website.funnel', 'website.ctas', 'website.table'] as $key) {
            $this->assertNotEmpty($d['definitions'][$key]['how'], $key);
        }
    }

    public function test_cta_events_replace_completed_actions_once_they_arrive(): void
    {
        $this->visit('2026-12-14 08:00:00', 'Founders_Playbook_Page', ['ip_address' => '41.0.0.1']);
        $this->visit('2026-12-14 09:00:00', 'Founders_Playbook_Page', ['ip_address' => '41.0.0.2']);
        foreach ([[1, 'v1'], [2, 'v1'], [3, 'v2']] as [$id, $visitor]) {
            DB::table('legacy_tracked_events')->insert(['legacy_id' => $id, 'event_key' => 'download_founders_playbook', 'route_name' => 'Founders_Playbook_Page',
                'visitor_id' => $visitor, 'legacy_created_at' => '2026-12-14 09:00:00', 'created_at' => now(), 'updated_at' => now()]);
        }
        $this->build();

        $d = $this->data('website?range=7d');
        $item = $d['trackedAssets']['items'][0];
        $this->assertSame(["Download Founders' Playbook", 'Founders Playbook Page', 'Paid Programmes', 3, 2, 150.0], [$item['label'], $item['target'], $item['tag'], $item['clicks'], $item['secondaryCount'], (float) $item['ctrPct']]);
        $this->assertSame(3, collect($d['reportTable']['rows'])->firstWhere('name', 'Founders Playbook Page')['clicks']);
        $this->assertSame('CTA CLICKS', $d['reportTable']['columns'][6]);
        $this->assertTrue($d['meta']['ctaTracking']);
    }

    public function test_every_range_returns_the_contract_and_all_time_has_no_change(): void
    {
        $this->visit('2026-06-01 08:00:00', 'Home_Page');
        $this->visit('2026-12-15 08:00:00', 'Home_Page', ['ip_address' => '10.0.0.2']);
        $this->build();

        foreach (['7d', '30d', '90d', 'all'] as $range) {
            $d = $this->data("website?range={$range}");
            $this->assertSame($range, $d['range']);
            foreach (['hero', 'bar1', 'bar2Left', 'bar2Right', 'barChart', 'donut', 'funnel', 'trackedAssets', 'reportTable', 'meta', 'definitions'] as $key) {
                $this->assertArrayHasKey($key, $d, "{$range}.{$key}");
            }
            $this->assertCount(10, $d['reportTable']['columns']);
            $this->assertSame(['LEADS', 'CVR', 'STATED BUDGET'], array_slice($d['reportTable']['columns'], 7));
        }
        $all = $this->data('website?range=all');
        $this->assertSame(2, $all['hero']['primaryValue']);
        $this->assertNull($all['hero']['deltaPct']);
        $this->assertSame('All time (1 Jun – 16 Dec 2026)', $all['meta']['period']['label']);
    }

    // ---- social -----------------------------------------------------------------

    public function test_social_tab_counts_measured_visits_and_leads_only(): void
    {
        $this->visit('2026-12-14 08:00:00', 'Home_Page', ['ip_address' => '41.0.0.1', 'page_url' => 'https://p23africa.com/?utm_source=ig&utm_medium=social&utm_content=link_in_bio']);
        $this->visit('2026-12-14 08:05:00', 'NOEL_Form_Page', ['ip_address' => '41.0.0.1']);
        $this->visit('2026-12-13 08:00:00', 'Home_Page', ['ip_address' => '41.0.0.2', 'referrer' => 'https://l.instagram.com/']);
        $this->visit('2026-12-13 09:00:00', 'Service_Page', ['ip_address' => '41.0.0.3', 'page_url' => 'https://p23africa.com/services?utm_source=linkedin&utm_medium=social&utm_campaign=dec-launch']);
        $this->visit('2026-12-13 10:00:00', 'Home_Page', ['ip_address' => '41.0.0.4', 'referrer' => 'https://www.google.com/']);

        $this->contact(1, '41.0.0.1', '2026-12-14 08:10:00');
        $this->lead(['meta' => ['legacy' => ['resource' => 'contact_submissions', 'id' => 1]], 'budget_amount' => 1000, 'acquired_at' => '2026-12-14 08:10:00']);
        $this->lead(['capture_method' => 'event_seat', 'meta' => ['referral_source' => 'LinkedIn'], 'budget_amount' => 200]);
        $this->lead(['capture_method' => 'social_listening', 'source' => 'social_media', 'channel' => 'tiktok']);
        $this->lead(['capture_method' => 'event_seat', 'meta' => ['referral_source' => 'Google']]);
        $this->build();

        $d = $this->data('social?range=30d');
        $this->assertSame(3, $d['hero']['primaryValue']);
        $this->assertStringStartsWith('75% of all website sessions', $d['hero']['subtext']);
        $this->assertSame('£1,200', $d['bar1']['valueFormatted']);
        $this->assertStringContainsString('3 leads · 1 via a visit, 1 self-reported, 1 Social Listening', $d['bar1']['subtext']);
        $this->assertSame('—', $d['bar2Left']['valueFormatted']);
        $this->assertNull($d['bar2Left']['deltaPct']);

        $bars = collect($d['barChart']['items'])->keyBy('id');
        $this->assertCount(6, $bars);
        $this->assertSame([2, 1, 50.0], [$bars['pl-instagram']['primaryValue'], $bars['pl-instagram']['conversions'], (float) $bars['pl-instagram']['secondaryRate']]);
        $this->assertSame(1, $bars['pl-linkedin']['primaryValue']);
        $this->assertSame(0, $bars['pl-tiktok']['primaryValue']);
        $this->assertSame(3, array_sum(array_column($d['donut']['segments'], 'count')));
        $this->assertSame(['dec-launch', 'ig'], collect($d['trackedAssets']['items'])->pluck('label')->sort()->values()->all());
        $this->assertSame(3, array_sum(array_column($d['reportTable']['rows'], 'volume')));

        $li = $this->data('social/linkedin?range=30d');
        $this->assertSame(['LinkedIn', 1, '—', '—'], [$li['platformName'], $li['hero']['primaryValue'], $li['bar2Left']['valueFormatted'], $li['bar2Right']['valueFormatted']]);
        $this->assertStringContainsString('1 lead', $li['bar1']['subtext']);
        $this->assertSame('£200', $li['bar1']['valueFormatted']);
        $this->assertCount(7, $li['barChart']['items']);
        $this->assertSame(1, array_sum(array_column($li['barChart']['items'], 'primaryValue')));
        $this->assertSame('dec-launch', $li['table']['rows'][0]['title']);
        $this->assertStringContainsString('not connected', $li['apiSource']);

        $tt = $this->data('social/tiktok?range=30d');
        $this->assertSame(0, $tt['hero']['primaryValue']);
        $this->assertSame([], $tt['table']['rows']);
    }

    // ---- row details ------------------------------------------------------------

    /** Two Instagram visits tagged "ig" that each became a lead (one lost), one untagged Instagram visit, one LinkedIn campaign visit. */
    private function socialScenario(): void
    {
        $this->visit('2026-12-14 08:00:00', 'Home_Page', ['ip_address' => '41.0.0.1', 'page_url' => 'https://p23africa.com/?utm_source=ig&utm_medium=social']);
        $this->visit('2026-12-14 08:05:00', 'Service_Page', ['ip_address' => '41.0.0.1']);
        $this->visit('2026-12-12 08:00:00', 'Founders_Playbook_Page', ['ip_address' => '41.0.0.9', 'page_url' => 'https://p23africa.com/playbook?utm_source=ig&utm_medium=social']);
        $this->visit('2026-12-13 08:00:00', 'Home_Page', ['ip_address' => '41.0.0.2', 'referrer' => 'https://l.instagram.com/']);
        $this->visit('2026-12-13 09:00:00', 'Service_Page', ['ip_address' => '41.0.0.3', 'page_url' => 'https://p23africa.com/services?utm_source=linkedin&utm_medium=social&utm_campaign=dec-launch']);

        $this->contact(1, '41.0.0.1', '2026-12-14 08:10:00');
        $this->contact(2, '41.0.0.9', '2026-12-12 08:10:00');
        $this->lead(['name' => 'Ada Ventures', 'meta' => ['legacy' => ['resource' => 'contact_submissions', 'id' => 1]], 'budget_amount' => 1000, 'acquired_at' => '2026-12-14 08:10:00']);
        $this->lead(['name' => 'Lost Co', 'status' => 'lost', 'meta' => ['legacy' => ['resource' => 'contact_submissions', 'id' => 2]], 'budget_amount' => 5000, 'acquired_at' => '2026-12-12 08:10:00']);
        $this->build();
    }

    private function details(string $kind, string $key, string $range = '30d'): TestResponse
    {
        $this->as($this->admin);

        return $this->getJson('/api/v1/analytics/details?'.http_build_query(['kind' => $kind, 'key' => $key, 'range' => $range]));
    }

    public function test_details_show_the_leads_and_formulas_behind_a_social_row(): void
    {
        $this->socialScenario();
        $d = $this->data('social?range=30d');
        $row = collect($d['reportTable']['rows'])->firstWhere('name', 'ig');
        $this->assertSame(['kind' => 'campaign', 'key' => 'instagram:ig'], $row['detail']);
        $this->assertSame([2, 2, '£1,000'], [$row['volume'], $row['leads'], $row['revenueFormatted']]);
        $this->assertSame('Stated Budget from Social Leads', $d['bar1']['label']);
        $this->assertSame(['LEADS', 'CVR', 'STATED BUDGET'], array_slice($d['reportTable']['columns'], 7));

        $details = $this->details('campaign', 'instagram:ig')->assertOk()->json('data');
        $figures = collect($details['figures'])->keyBy('key');
        $this->assertSame(['2', '2', '100%', '£1,000'], [$figures['visits']['value'], $figures['leads']['value'], $figures['cvr']['value'], $figures['budget']['value']]);
        $this->assertStringContainsString('2 leads ÷ 2 visits', $figures['cvr']['formula']);
        $this->assertStringContainsString('1 of 1 open lead gave one; 1 lost lead is left out, whatever they stated', $figures['budget']['formula']);
        $this->assertStringContainsString('Not money received', $figures['budget']['formula']);

        // The leads behind the figure, largest budget first, with how each was matched.
        $this->assertSame(['Lost Co', 'Ada Ventures'], array_column($details['leads'], 'name'));
        $this->assertTrue($details['leads'][0]['lost']);
        $this->assertSame('£1,000', $details['leads'][1]['budgetFormatted']);
        $this->assertStringStartsWith('Same IP address', $details['leads'][1]['matchedBy']);
        $this->assertStringStartsWith('/crm/leads?leadId=', $details['leads'][1]['href']);
        $this->assertSame([['utmSource' => 'ig', 'utmMedium' => 'social', 'utmCampaign' => null, 'visits' => 2]], $details['tags']);
        $this->assertSame('instagram', $details['actions'][0]['platform']);
    }

    public function test_every_row_opens_details_that_match_it(): void
    {
        $this->socialScenario();

        foreach ($this->data('social?range=30d')['reportTable']['rows'] as $row) {
            $f = collect($this->details($row['detail']['kind'], $row['detail']['key'])->assertOk()->json('data.figures'))->keyBy('key');
            $this->assertSame([(string) $row['volume'], (string) $row['leads'], $row['revenueFormatted']], [$f['visits']['value'], $f['leads']['value'], $f['budget']['value']], $row['name']);
        }
        foreach ($this->data('website?range=30d')['reportTable']['rows'] as $row) {
            $f = collect($this->details($row['detail']['kind'], $row['detail']['key'])->assertOk()->json('data.figures'))->keyBy('key');
            $this->assertSame([(string) $row['volume'], (string) $row['leads'], $row['revenueFormatted']], [$f['sessions']['value'], $f['leads']['value'], $f['budget']['value']], $row['name']);
        }
        $rows = $this->data('social/instagram?range=30d')['table']['rows'];
        $this->assertNotEmpty($rows);
        foreach ($rows as $row) {
            $f = collect($this->details($row['detail']['kind'], $row['detail']['key'])->assertOk()->json('data.figures'))->keyBy('key');
            $this->assertSame([$row['col3'], $row['col7'], $row['col9']], [$f['visits']['value'], $f['leads']['value'], $f['budget']['value']], $row['title']);
        }
    }

    public function test_details_explain_the_rules_and_reject_bad_requests(): void
    {
        config(['analytics.engaged_min_pages' => 3]);
        $this->socialScenario();

        $engaged = collect($this->details('campaign', 'instagram:__untagged')->assertOk()->json('data.figures'))->firstWhere('key', 'engaged');
        $this->assertStringContainsString('viewed 3+ pages', $engaged['formula']);
        $hint = $this->data('social?range=30d')['definitions']['social.col.engaged'];
        $this->assertStringContainsString('3 or more pages', $hint['how']);
        $this->assertArrayHasKey('website.col.budget', $this->data('website?range=30d')['definitions']);

        $this->details('campaign', 'myspace:ig')->assertNotFound();
        $this->details('landing', '../etc')->assertNotFound();
        $this->details('pipeline', 'x')->assertStatus(422);
        $this->details('campaign', 'instagram:ig', '5y')->assertStatus(422);
    }

    public function test_exports_are_csv_with_definitions_and_formula_guard(): void
    {
        $this->visit('2026-12-14 08:00:00', 'Home_Page', ['page_url' => 'https://p23africa.com/?utm_source=ig&utm_campaign=%3DHYPERLINK(%22x%22)']);
        $this->build();
        $this->as($this->admin);

        foreach (['website/export', 'social/export', 'social/instagram/export'] as $path) {
            $res = $this->get('/api/v1/analytics/'.$path.'?range=30d')->assertOk();
            $this->assertStringContainsString('text/csv', $res->headers->get('Content-Type'));
            $csv = $res->streamedContent();
            $this->assertStringStartsWith("\u{FEFF}\"P23 Africa · ", $csv);
            $this->assertStringContainsString('"DEFINITIONS"', $csv);
        }
        $this->assertStringContainsString('"\'=HYPERLINK(""x"")"', $this->get('/api/v1/analytics/social/export?range=30d')->streamedContent());
    }
}
