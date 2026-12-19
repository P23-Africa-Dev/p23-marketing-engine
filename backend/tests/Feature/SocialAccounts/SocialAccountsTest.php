<?php

namespace Tests\Feature\SocialAccounts;

use App\Jobs\SyncSocialAccountJob;
use App\Models\Crm\CrmLead;
use App\Models\Social\SocialAccount;
use App\Models\Social\SocialPost;
use App\Models\User;
use App\Notifications\SocialAccountAlertNotification;
use App\Services\Analytics\SocialAccountSection;
use App\Services\SocialAccounts\Providers\SocialProvider;
use App\Services\SocialAccounts\SocialAccountAlerts;
use App\Services\SocialAccounts\SocialAccountService;
use App\Services\SocialAccounts\SocialOAuth;
use App\Support\OrgContext;
use App\Support\Reporting\ReportingPeriod;
use App\Support\Roles;
use Carbon\CarbonImmutable;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Queue;
use Illuminate\Validation\ValidationException;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Feature\Customers\CustomersTestCase;

class SocialAccountsTest extends CustomersTestCase
{
    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-12-16 12:00:00');
        CarbonImmutable::setTestNow('2026-12-16 12:00:00');
        config([
            'analytics.cache_seconds' => 0,
            'app.frontend_url' => 'https://app.test',
            'social_accounts.providers.meta.client_id' => 'meta-app', 'social_accounts.providers.meta.client_secret' => 'meta-secret',
            'social_accounts.providers.google.client_id' => 'g-app', 'social_accounts.providers.google.client_secret' => 'g-secret',
            'social_accounts.providers.linkedin.client_id' => 'li-app', 'social_accounts.providers.linkedin.client_secret' => 'li-secret',
            'social_accounts.providers.x.client_id' => 'x-app', 'social_accounts.providers.x.client_secret' => 'x-secret',
            'social_accounts.providers.tiktok.client_id' => 'tt-app', 'social_accounts.providers.tiktok.client_secret' => 'tt-secret',
        ]);
        OrgContext::set(OrgContext::workspace());
        $this->admin = $this->user();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        CarbonImmutable::setTestNow();
        parent::tearDown();
    }

    /** @param array<string, mixed> $attrs */
    private function account(string $platform, array $attrs = []): SocialAccount
    {
        return SocialAccount::create($attrs + [
            'provider' => ['facebook' => 'meta', 'instagram' => 'meta', 'youtube' => 'google'][$platform] ?? $platform,
            'platform' => $platform, 'external_id' => $platform.'-1', 'name' => 'P23 '.$platform,
            'access_token' => 'tok-'.$platform, 'status' => 'connected',
        ]);
    }

    private function sync(SocialAccount $account, int $days = 3): SocialAccount
    {
        return app(SocialAccountService::class)->sync($account, $days);
    }

    private function metric(SocialAccount $a, string $date, string $metric, float $value): void
    {
        DB::table('social_account_metrics')->insert([
            'social_account_id' => $a->id, 'date' => $date, 'metric' => $metric, 'value' => $value, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    /** @return array<string, string> */
    private function qs(string $url): array
    {
        parse_str((string) parse_url($url, PHP_URL_QUERY), $q);

        return $q;
    }

    // ---- Access and OAuth -------------------------------------------------------

    public function test_only_admins_manage_accounts_and_unset_providers_say_so(): void
    {
        $this->getJson('/api/v1/social-accounts')->assertUnauthorized();
        $this->as($this->user(Roles::SUPERVISOR, 'Sue'));
        $this->getJson('/api/v1/social-accounts')->assertForbidden();

        config(['social_accounts.providers.x.client_id' => '']);
        $this->as($this->admin);
        $data = $this->getJson('/api/v1/social-accounts')->assertOk()->json('data');
        $x = collect($data['providers'])->firstWhere('key', 'x');
        $this->assertFalse($x['configured']);
        $this->assertStringEndsWith('/api/v1/social-accounts/oauth/x/callback', $x['callbackUrl']);
        $this->getJson('/api/v1/social-accounts/oauth/x/authorize')->assertStatus(422);
    }

    public function test_tokens_are_never_returned_and_are_encrypted_at_rest(): void
    {
        $a = $this->account('linkedin', ['access_token' => 'secret-token', 'refresh_token' => 'secret-refresh']);
        $this->as($this->admin);

        $json = (string) $this->getJson('/api/v1/social-accounts')->assertOk()->getContent();
        $this->assertStringNotContainsString('secret-token', $json);
        $this->assertStringNotContainsString('secret-refresh', $json);
        $raw = DB::table('social_accounts')->where('id', $a->id)->first();
        $this->assertStringNotContainsString('secret-token', (string) $raw->access_token);
        $this->assertSame('secret-token', $a->fresh()->access_token);
    }

    public function test_authorize_urls_and_one_time_state(): void
    {
        $oauth = app(SocialOAuth::class);

        $google = $oauth->authorizationUrl('google', $this->admin->id)['authorization_url'];
        $q = $this->qs($google);
        $this->assertStringStartsWith('https://accounts.google.com/o/oauth2/v2/auth?', $google);
        $this->assertSame(['offline', 'consent'], [$q['access_type'], $q['prompt']]);
        $this->assertStringContainsString('yt-analytics.readonly', $q['scope']);

        $xq = $this->qs($oauth->authorizationUrl('x', $this->admin->id)['authorization_url']);
        $this->assertSame('S256', $xq['code_challenge_method']);

        $tq = $this->qs($oauth->authorizationUrl('tiktok', $this->admin->id)['authorization_url']);
        $this->assertSame('tt-app', $tq['client_key']);

        $state = $oauth->consumeState('x', $xq['state']);
        $this->assertSame($this->admin->id, $state['user_id']);
        $this->assertSame(64, strlen((string) $state['verifier']));
        $this->expectException(ValidationException::class);
        $oauth->consumeState('x', $xq['state']);
    }

    public function test_state_for_one_provider_is_refused_by_another_and_cancels_are_explained(): void
    {
        $q = $this->qs(app(SocialOAuth::class)->authorizationUrl('linkedin', $this->admin->id)['authorization_url']);

        $this->get('/api/v1/social-accounts/oauth/meta/callback?code=abc&state='.urlencode($q['state']))
            ->assertRedirect()->assertRedirectContains('social_oauth=error');
        $this->get('/api/v1/social-accounts/oauth/meta/callback?error=access_denied&error_description=User+cancelled')
            ->assertRedirectContains('User+cancelled');
        // Meta's own error parameters (e.g. the app's domains don't include the callback).
        $this->get('/api/v1/social-accounts/oauth/meta/callback?error_code=1349048&error_message=Can%27t+load+URL')
            ->assertRedirectContains('social_oauth=error')->assertRedirectContains('Can%27t+load+URL');
        // Back with nothing at all: say the sign-in didn't finish, not "invalid link".
        $this->get('/api/v1/social-accounts/oauth/meta/callback')
            ->assertRedirectContains('didn%27t+finish+the+sign-in');
        $this->assertSame(0, SocialAccount::count());
    }

    public function test_meta_callback_saves_pages_and_instagram_then_queues_their_first_sync(): void
    {
        Queue::fake();
        Http::fake([
            'graph.facebook.com/*/oauth/access_token*' => Http::sequence()
                ->push(['access_token' => 'short', 'token_type' => 'bearer'])
                ->push(['access_token' => 'long-user', 'expires_in' => 5184000]),
            'graph.facebook.com/*/me/accounts*' => Http::response(['data' => [[
                'id' => '111', 'name' => 'P23 Africa', 'link' => 'https://facebook.com/p23africa', 'access_token' => 'page-token',
                'instagram_business_account' => ['id' => '999', 'username' => 'p23africa', 'name' => 'P23 Africa'],
            ]]]),
        ]);
        $q = $this->qs(app(SocialOAuth::class)->authorizationUrl('meta', $this->admin->id)['authorization_url']);

        $this->get('/api/v1/social-accounts/oauth/meta/callback?code=the-code&state='.urlencode($q['state']))
            ->assertRedirect()->assertRedirectContains('https://app.test/settings/social-accounts?social_oauth=success');

        $fb = SocialAccount::where('platform', 'facebook')->firstOrFail();
        $ig = SocialAccount::where('platform', 'instagram')->firstOrFail();
        $this->assertSame(['111', 'page-token', null], [$fb->external_id, $fb->access_token, $fb->token_expires_at]);
        $this->assertSame(['999', '@p23africa', 'page-token', $this->admin->id], [$ig->external_id, $ig->handle, $ig->access_token, $ig->connected_by]);
        Queue::assertPushed(SyncSocialAccountJob::class, 2);
        Queue::assertPushed(SyncSocialAccountJob::class, fn ($j) => $j->days === 90 && $j->queue === 'social');
        Http::assertSent(fn (HttpRequest $r) => str_contains($r->url(), 'fb_exchange_token=short'));
    }

    // ---- Syncing ------------------------------------------------------------------

    public function test_facebook_sync_stores_daily_metrics_followers_and_posts_and_skips_retired_metrics(): void
    {
        $a = $this->account('facebook');
        Http::fake(function (HttpRequest $r) {
            $url = $r->url();
            if (str_contains($url, '/insights')) {
                return match ($this->qs($url)['metric']) {
                    'page_media_view' => Http::response(['data' => [['values' => [
                        ['value' => 120, 'end_time' => '2026-12-15T08:00:00+0000'], ['value' => 80, 'end_time' => '2026-12-16T08:00:00+0000'],
                    ]]]]),
                    'page_post_engagements' => Http::response(['data' => [['values' => [['value' => 9, 'end_time' => '2026-12-15T08:00:00+0000']]]]]),
                    default => Http::response(['error' => ['message' => '(#100) The value must be a valid insights metric', 'code' => 100]], 400),
                };
            }
            if (str_contains($url, '/posts')) {
                return Http::response(['data' => [[
                    'id' => '111_1', 'permalink_url' => 'https://facebook.com/1', 'created_time' => '2026-12-14T10:00:00+0000',
                    'message' => "Market entry\n webinar", 'status_type' => 'added_video', 'shares' => ['count' => 2],
                    'reactions' => ['summary' => ['total_count' => 10]], 'comments' => ['summary' => ['total_count' => 3]],
                ]]]);
            }

            return Http::response(['followers_count' => 1500, 'fan_count' => 1400]);
        });

        $a = $this->sync($a);

        $this->assertSame('connected', $a->status);
        $this->assertNotNull($a->last_synced_at);
        $this->assertStringContainsString('reach', (string) $a->last_error, 'retired metrics are reported, not fatal');
        $views = DB::table('social_account_metrics')->where('metric', 'views')->orderBy('date')->get()
            ->mapWithKeys(fn ($r) => [substr((string) $r->date, 0, 10) => (int) $r->value])->all();
        $this->assertSame(['2026-12-14' => 120, '2026-12-15' => 80], $views, "a value stamped with a day's end belongs to that day");
        $this->assertSame(1500.0, (float) DB::table('social_account_metrics')->where('metric', 'followers')->value('value'));
        $post = SocialPost::firstOrFail();
        $this->assertSame(['Video', 'Market entry webinar', 15], [$post->format, $post->title, $post->metrics['engagements']]);
    }

    public function test_instagram_falls_back_to_single_metrics_when_one_name_is_rejected(): void
    {
        $a = $this->account('instagram');
        $values = ['views' => 50, 'reach' => 30, 'total_interactions' => 6, 'website_clicks' => 2];
        Http::fake(function (HttpRequest $r) use ($values) {
            $url = $r->url();
            $q = $this->qs($url);
            if (str_contains($url, 'instagram-1/insights') && ($q['metric_type'] ?? null) === 'total_value') {
                if (str_contains($q['metric'], ',') || $q['metric'] === 'profile_views') {
                    return Http::response(['error' => ['message' => 'metric[4] must be one of the following values', 'code' => 100]], 400);
                }

                return Http::response(['data' => [['name' => $q['metric'], 'total_value' => ['value' => $values[$q['metric']]]]]]);
            }
            if (str_contains($url, 'instagram-1/insights')) {
                return Http::response(['data' => [['name' => 'follower_count', 'values' => [['value' => 4, 'end_time' => '2026-12-16T08:00:00+0000']]]]]);
            }
            if (str_contains($url, '/media')) {
                return Http::response(['data' => [['id' => 'm1', 'media_type' => 'VIDEO', 'media_product_type' => 'REELS', 'permalink' => 'https://instagram.com/p/1',
                    'timestamp' => '2026-12-15T09:00:00+0000', 'like_count' => 20, 'comments_count' => 1, 'caption' => 'Reel']]]);
            }
            if (str_contains($url, 'm1/insights')) {
                return Http::response(['data' => [['name' => 'views', 'values' => [['value' => 300]]], ['name' => 'total_interactions', 'values' => [['value' => 25]]]]]);
            }

            return Http::response(['followers_count' => 820]);
        });

        $a = $this->sync($a, 2);

        $this->assertSame('connected', $a->status, (string) $a->last_error);
        $this->assertStringContainsString('profile_views', (string) $a->last_error);
        $this->assertSame(2, DB::table('social_account_metrics')->where('metric', 'views')->count(), 'one row per day');
        $this->assertSame(0, DB::table('social_account_metrics')->where('metric', 'profile_views')->count());
        $this->assertSame(4.0, (float) DB::table('social_account_metrics')->where('metric', 'follower_gain')->value('value'));
        $post = SocialPost::firstOrFail();
        $this->assertSame(['Reel', 300, 25], [$post->format, $post->metrics['views'], $post->metrics['engagements']]);
    }

    public function test_youtube_refreshes_its_token_then_stores_analytics_and_videos(): void
    {
        $a = $this->account('youtube', ['refresh_token' => 'r1', 'token_expires_at' => now()->subMinute(), 'meta' => ['uploads' => 'UU1']]);
        Http::fake([
            'oauth2.googleapis.com/token' => Http::response(['access_token' => 'fresh', 'expires_in' => 3600]),
            'youtubeanalytics.googleapis.com/*' => Http::response([
                'columnHeaders' => array_map(fn ($n) => ['name' => $n], ['day', 'views', 'estimatedMinutesWatched', 'likes', 'comments', 'shares', 'subscribersGained', 'subscribersLost']),
                'rows' => [['2026-12-15', 400, 900, 30, 4, 2, 10, 3]],
            ]),
            'www.googleapis.com/youtube/v3/channels*' => Http::response(['items' => [['statistics' => ['subscriberCount' => '2100', 'hiddenSubscriberCount' => false], 'contentDetails' => ['relatedPlaylists' => ['uploads' => 'UU1']]]]]),
            'www.googleapis.com/youtube/v3/playlistItems*' => Http::response(['items' => [['contentDetails' => ['videoId' => 'v1']]]]),
            'www.googleapis.com/youtube/v3/videos*' => Http::response(['items' => [['id' => 'v1', 'snippet' => ['title' => 'Selling into Nigeria', 'publishedAt' => '2026-12-10T10:00:00Z'], 'statistics' => ['viewCount' => '5000', 'likeCount' => '80', 'commentCount' => '6']]]]),
        ]);

        $a = $this->sync($a);

        $this->assertSame(['connected', 'fresh'], [$a->status, $a->access_token], (string) $a->last_error);
        $this->assertTrue($a->token_expires_at->isFuture());
        $m = DB::table('social_account_metrics')->whereDate('date', '2026-12-15')->pluck('value', 'metric')->map(fn ($v) => (int) $v)->sortKeys()->all();
        $this->assertSame(['engagements' => 36, 'follower_gain' => 7, 'views' => 400, 'watch_minutes' => 900], $m);
        Http::assertSent(fn (HttpRequest $r) => str_contains($r->url(), 'youtubeanalytics') && $r->hasHeader('Authorization', 'Bearer fresh'));
        $this->assertSame(86, SocialPost::firstOrFail()->metrics['engagements']);
    }

    public function test_linkedin_reads_share_and_follower_statistics(): void
    {
        $a = $this->account('linkedin', ['external_id' => '42']);
        $day = CarbonImmutable::parse('2026-12-15', 'UTC')->getTimestampMs();
        Http::fake(function (HttpRequest $r) use ($day) {
            $url = $r->url();
            if (str_contains($url, 'organizationalEntityShareStatistics') && str_contains($url, 'timeIntervals')) {
                return Http::response(['elements' => [['timeRange' => ['start' => $day, 'end' => $day + 86400000], 'totalShareStatistics' => [
                    'impressionCount' => 1000, 'uniqueImpressionsCount' => 700, 'clickCount' => 40, 'likeCount' => 25, 'commentCount' => 3, 'shareCount' => 2]]]]);
            }
            if (str_contains($url, 'organizationalEntityFollowerStatistics')) {
                return Http::response(['elements' => [['timeRange' => ['start' => $day], 'followerGains' => ['organicFollowerGain' => 5, 'paidFollowerGain' => 1]]]]);
            }
            if (str_contains($url, 'networkSizes')) {
                return Http::response(['firstDegreeSize' => 3300]);
            }
            if (str_contains($url, 'rest/posts')) {
                return Http::response(['elements' => [['id' => 'urn:li:share:7', 'commentary' => 'We are hiring', 'publishedAt' => $day]]]);
            }

            return Http::response(['elements' => [['share' => 'urn:li:share:7', 'totalShareStatistics' => ['impressionCount' => 500, 'clickCount' => 10, 'likeCount' => 8]]]]);
        });

        $a = $this->sync($a);

        $this->assertSame('connected', $a->status, (string) $a->last_error);
        $m = DB::table('social_account_metrics')->whereDate('date', '2026-12-15')->pluck('value', 'metric')->map(fn ($v) => (int) $v)->all();
        $this->assertSame(1000, $m['views']);
        $this->assertSame(70, $m['engagements'], 'clicks + likes + comments + shares, as LinkedIn counts them');
        $this->assertSame(6, $m['follower_gain']);
        Http::assertSent(fn (HttpRequest $r) => $r->hasHeader('LinkedIn-Version') && str_contains($r->url(), 'urn%3Ali%3Aorganization%3A42'));
        $this->assertSame(18, SocialPost::firstOrFail()->metrics['engagements']);
    }

    public function test_x_and_tiktok_store_posts_and_followers(): void
    {
        $x = $this->account('x', ['refresh_token' => 'xr', 'token_expires_at' => now()->addHour()]);
        $tt = $this->account('tiktok', ['refresh_token' => 'tr', 'token_expires_at' => now()->addHour()]);
        Http::fake([
            'api.x.com/2/users/me*' => Http::response(['data' => ['id' => 'x-1', 'public_metrics' => ['followers_count' => 640]]]),
            'api.x.com/2/users/x-1/tweets*' => Http::response(['data' => [['id' => 't1', 'text' => 'Hello', 'created_at' => '2026-12-15T10:00:00Z',
                'public_metrics' => ['impression_count' => 900, 'like_count' => 12, 'reply_count' => 2, 'retweet_count' => 3, 'quote_count' => 1, 'bookmark_count' => 1]]]]),
            'open.tiktokapis.com/v2/user/info/*' => Http::response(['data' => ['user' => ['follower_count' => 77]], 'error' => ['code' => 'ok']]),
            'open.tiktokapis.com/v2/video/list/*' => Http::response(['data' => ['videos' => [['id' => 'v9', 'title' => 'Lagos', 'create_time' => 1765800000,
                'share_url' => 'https://tiktok.com/v9', 'view_count' => 2000, 'like_count' => 90, 'comment_count' => 5, 'share_count' => 4]], 'has_more' => false], 'error' => ['code' => 'ok']]),
        ]);

        $this->assertSame('connected', $this->sync($x)->status);
        $this->assertSame('connected', $this->sync($tt)->status);
        $this->assertSame(19, SocialPost::where('external_id', 't1')->firstOrFail()->metrics['engagements']);
        $this->assertSame(99, SocialPost::where('external_id', 'v9')->firstOrFail()->metrics['engagements']);
        $this->assertSame([640.0, 77.0], DB::table('social_account_metrics')->where('metric', 'followers')->orderBy('social_account_id')->pluck('value')->map(fn ($v) => (float) $v)->all());
    }

    public function test_revoked_tokens_ask_for_a_reconnect_and_are_skipped_by_the_daily_sync(): void
    {
        Queue::fake();
        $a = $this->account('facebook');
        Http::fake(['*' => Http::response(['error' => ['message' => 'Error validating access token', 'code' => 190]], 400)]);

        $a = $this->sync($a);
        $this->assertSame('reconnect', $a->status);
        $this->assertStringContainsString('access token', (string) $a->last_error);

        $expired = $this->account('linkedin', ['token_expires_at' => now()->subDay()]);
        $this->assertSame('reconnect', $this->sync($expired)->status, 'no refresh token: reconnect');

        $this->artisan('social-accounts:sync')->assertSuccessful();
        Queue::assertNotPushed(SyncSocialAccountJob::class);
    }

    public function test_disconnect_removes_the_account_and_its_figures(): void
    {
        $a = $this->account('instagram');
        $this->metric($a, '2026-12-15', 'views', 5);
        $this->as($this->admin);

        $this->deleteJson("/api/v1/social-accounts/{$a->id}")->assertOk();
        $this->assertSame(0, SocialAccount::count());
        $this->assertSame(0, DB::table('social_account_metrics')->count());
    }

    // ---- Analytics --------------------------------------------------------------

    public function test_platform_page_shows_account_figures_once_connected(): void
    {
        $this->as($this->admin);
        $before = $this->getJson('/api/v1/analytics/social/instagram?range=7d')->assertOk()->json('data');
        $this->assertSame(['—', '—', false], [$before['bar2Left']['valueFormatted'], $before['bar2Right']['valueFormatted'], $before['meta']['connected']]);

        $a = $this->account('instagram', ['last_synced_at' => now()]);
        foreach ([
            ['2026-12-12', 'views', 1000], ['2026-12-12', 'engagements', 50], ['2026-12-13', 'views', 1000], ['2026-12-13', 'engagements', 30],
            ['2026-12-03', 'views', 500], ['2026-12-03', 'engagements', 10], // the previous 7 days
            ['2026-12-12', 'follower_gain', 7], ['2026-12-14', 'followers', 820], ['2026-12-01', 'followers', 790],
        ] as [$d, $m, $v]) {
            $this->metric($a, $d, $m, $v);
        }
        SocialPost::create(['social_account_id' => $a->id, 'external_id' => 'm1', 'url' => 'https://instagram.com/p/1', 'format' => 'Reel',
            'title' => 'Market entry reel', 'published_at' => '2026-12-13 10:00:00', 'metrics' => ['views' => 900, 'engagements' => 60]]);

        $d = $this->getJson('/api/v1/analytics/social/instagram?range=7d&fresh=1')->assertOk()->json('data');

        $this->assertTrue($d['meta']['connected']);
        $this->assertSame('4%', $d['bar2Left']['valueFormatted'], '80 engagements ÷ 2,000 views');
        $this->assertEquals(100, $d['bar2Left']['deltaPct'], 'vs 2% the week before');
        $this->assertSame(['820', '+7 in this period'], [$d['bar2Right']['valueFormatted'], $d['bar2Right']['subValue']]);
        $this->assertSame(['Views on Instagram', 2000], [$d['funnel']['stages'][0]['stage'], $d['funnel']['stages'][0]['count']]);
        $top = $d['account']['topPosts']['items'][0];
        $this->assertSame(['Market entry reel', 'https://instagram.com/p/1', '900 views'], [$top['title'], $top['url'], $top['primaryMetric']]);
        $this->assertSame('Top Instagram Links', $d['topPosts']['title'], 'split layout: website links stay with the website figures');

        config(['social_accounts.split_layout' => false]);
        $classic = $this->getJson('/api/v1/analytics/social/instagram?range=7d&fresh=1')->assertOk()->json('data');
        $this->assertSame(['classic', 'Market entry reel'], [$classic['meta']['layout'], $classic['topPosts']['items'][0]['title']]);
        config(['social_accounts.split_layout' => true]);
        $this->assertStringContainsString('Instagram account synced', $d['apiSource']);
        $this->assertStringContainsString('Engagements ÷ views', $d['definitions']['platform.engagement']['how']);

        $social = $this->getJson('/api/v1/analytics/social?range=7d&fresh=1')->assertOk()->json('data');
        $this->assertSame('4%', $social['bar2Left']['valueFormatted']);
        $this->assertSame('Engagement by Post Format', $social['donut']['title']);
        $this->assertSame('Views on Connected Accounts', $social['funnel']['stages'][0]['stage']);
        $this->assertCount(1, $social['meta']['connectedAccounts']);
    }

    public function test_post_only_platforms_count_posts_published_in_the_period(): void
    {
        $a = $this->account('x', ['last_synced_at' => now()]);
        SocialPost::create(['social_account_id' => $a->id, 'external_id' => 'in', 'published_at' => '2026-12-14 10:00:00', 'metrics' => ['views' => 1000, 'engagements' => 30]]);
        SocialPost::create(['social_account_id' => $a->id, 'external_id' => 'old', 'published_at' => '2026-11-01 10:00:00', 'metrics' => ['views' => 9000, 'engagements' => 900]]);
        $this->as($this->admin);

        $d = $this->getJson('/api/v1/analytics/social/x?range=7d')->assertOk()->json('data');

        $this->assertSame('3%', $d['bar2Left']['valueFormatted']);
        $this->assertSame('—', $d['bar2Right']['valueFormatted'], 'no follower count recorded yet');
        $this->assertStringContainsString('posts published in it', $d['definitions']['platform.engagement']['how']);
    }

    // ---- Choosing which accounts count (all platforms) ---------------------------

    public function test_one_business_per_sign_in_is_tracked_and_several_ask_which_belong_to_p23(): void
    {
        $page = fn (string $id) => ['platform' => 'facebook', 'external_id' => $id, 'meta' => []];
        $ig = fn (string $id, string $pageId) => ['platform' => 'instagram', 'external_id' => $id, 'meta' => ['page_id' => $pageId]];
        $one = fn (string $platform) => [['platform' => $platform, 'external_id' => $platform.'-1', 'meta' => []]];

        $this->assertSame(1, SocialAccountService::businessesShared([$page('1'), $ig('9', '1')]), 'a Page and its own Instagram are one business');
        $this->assertSame(2, SocialAccountService::businessesShared([$page('1'), $ig('9', '1'), $page('2')]));
        foreach (['linkedin', 'youtube', 'x', 'tiktok'] as $platform) {
            $this->assertSame(1, SocialAccountService::businessesShared($one($platform)), $platform);
        }
        $this->assertSame(2, SocialAccountService::businessesShared([...$one('linkedin'), ['platform' => 'linkedin', 'external_id' => 'li-2', 'meta' => []]]), 'two organisations');
        $this->assertSame(3, SocialAccountService::businessesShared([...$one('youtube'), ['platform' => 'youtube', 'external_id' => 'yt-2', 'meta' => []], ['platform' => 'youtube', 'external_id' => 'yt-3', 'meta' => []]]), 'three channels');
    }

    public function test_a_sign_in_sharing_several_pages_leaves_them_untracked_until_chosen_and_reconnecting_keeps_the_choice(): void
    {
        Queue::fake();
        $pages = ['data' => [
            ['id' => '111', 'name' => 'P23 Africa', 'access_token' => 'p1', 'instagram_business_account' => ['id' => '999', 'username' => 'p23africa']],
            ['id' => '222', 'name' => "Deen's Time", 'access_token' => 'p2'],
        ]];
        Http::fake([
            'graph.facebook.com/*/oauth/access_token*' => Http::sequence()
                ->push(['access_token' => 'short'])->push(['access_token' => 'long'])
                ->push(['access_token' => 'short'])->push(['access_token' => 'long']),
            'graph.facebook.com/*/me/accounts*' => Http::response($pages),
        ]);
        $callback = function () {
            $q = $this->qs(app(SocialOAuth::class)->authorizationUrl('meta', $this->admin->id)['authorization_url']);

            return $this->get('/api/v1/social-accounts/oauth/meta/callback?code=c&state='.urlencode($q['state']));
        };

        $callback()->assertRedirectContains('Choose+which+ones+belong+to+P23');
        $this->assertSame([false, false, false], SocialAccount::orderBy('id')->pluck('tracked')->all());

        $this->as($this->admin);
        $p23 = SocialAccount::where('external_id', '111')->firstOrFail();
        $this->patchJson("/api/v1/social-accounts/{$p23->id}", ['tracked' => true])->assertOk()->assertJsonPath('data.tracked', true);
        $this->patchJson("/api/v1/social-accounts/{$p23->id}", ['tracked' => 'maybe'])->assertStatus(422);

        $callback();
        $this->assertTrue($p23->fresh()->tracked, 'reconnecting keeps the choice');
        $this->assertFalse(SocialAccount::where('external_id', '222')->firstOrFail()->tracked);

        $listed = collect($this->getJson('/api/v1/social-accounts')->assertOk()->json('data.accounts'))->keyBy('name');
        $this->assertSame([true, false], [$listed['P23 Africa']['tracked'], $listed["Deen's Time"]['tracked']]);
        $this->assertSame($this->admin->name, $listed['P23 Africa']['connectedBy']);
    }

    public function test_untracked_accounts_keep_syncing_but_never_count_in_analytics(): void
    {
        foreach (['facebook', 'instagram', 'linkedin', 'youtube', 'x', 'tiktok'] as $platform) {
            $a = $this->account($platform, ['last_synced_at' => now(), 'tracked' => false]);
            $this->metric($a, '2026-12-14', 'followers', 500);
            $this->metric($a, '2026-12-14', 'views', 1000);
            SocialPost::create(['social_account_id' => $a->id, 'external_id' => $platform.'-p', 'published_at' => '2026-12-14 10:00:00', 'metrics' => ['views' => 1000, 'engagements' => 50]]);
        }
        $this->as($this->admin);

        foreach (['facebook', 'instagram', 'linkedin', 'youtube', 'x', 'tiktok'] as $platform) {
            $d = $this->getJson("/api/v1/analytics/social/{$platform}?range=7d&fresh=1")->assertOk()->json('data');
            $this->assertFalse($d['meta']['connected'], $platform);
            $this->assertSame('—', $d['bar2Right']['valueFormatted'], $platform);
        }
        $this->assertSame([], $this->getJson('/api/v1/analytics/social?range=7d&fresh=1')->json('data.meta.connectedAccounts'));
    }

    public function test_a_quiet_account_is_explained_in_each_platforms_own_words(): void
    {
        $expect = ['facebook' => 'Facebook reports 0 views', 'instagram' => 'Instagram reports 0 views', 'linkedin' => 'LinkedIn reports 0 impressions',
            'youtube' => 'YouTube reports 0 video views', 'x' => 'X (Twitter) reports 0 impressions', 'tiktok' => 'TikTok reports 0 video views'];
        foreach (array_keys($expect) as $platform) {
            $a = $this->account($platform, ['last_synced_at' => now()]);
            $this->metric($a, '2026-12-10', 'views', 0);
            SocialPost::create(['social_account_id' => $a->id, 'external_id' => $platform.'-old', 'published_at' => '2025-07-28 14:13:08', 'metrics' => ['views' => 40]]);
        }
        $busy = $this->account('facebook', ['external_id' => 'busy', 'last_synced_at' => now()]);
        $this->metric($busy, '2026-12-10', 'views', 300);
        $fresh = $this->account('linkedin', ['external_id' => 'new']);
        $this->as($this->admin);

        $listed = collect($this->getJson('/api/v1/social-accounts')->assertOk()->json('data.accounts'));
        foreach ($expect as $platform => $words) {
            $activity = $listed->first(fn ($a) => $a['platform'] === $platform && str_ends_with((string) $a['name'], $platform))['activity'];
            $this->assertTrue($activity['quiet'], $platform);
            $this->assertStringContainsString('No posts since 28 Jul 2025', $activity['message'], $platform);
            $this->assertStringContainsString($words, $activity['message'], $platform);
        }
        $this->assertFalse($listed->firstWhere('id', $busy->id)['activity']['quiet'], 'views in the window');
        $this->assertFalse($listed->firstWhere('id', $fresh->id)['activity']['quiet'], 'never synced yet: not judged');
    }

    // ---- Split platform pages (all platforms) ------------------------------------

    /** @return array<string, array{0: string, 1: string, 2: string, 3: list<string>}> */
    public static function platforms(): array
    {
        return [
            'facebook' => ['facebook', 'Facebook', 'Views', ['followers', 'views', 'engagement', 'posts']],
            'instagram' => ['instagram', 'Instagram', 'Views', ['followers', 'views', 'engagement', 'posts', 'link_clicks']],
            'linkedin' => ['linkedin', 'LinkedIn', 'Impressions', ['followers', 'views', 'engagement', 'posts', 'link_clicks']],
            'youtube' => ['youtube', 'YouTube', 'Video views', ['followers', 'views', 'engagement', 'posts', 'watch_time']],
            'x' => ['x', 'X (Twitter)', 'Impressions', ['followers', 'views', 'engagement', 'posts']],
            'tiktok' => ['tiktok', 'TikTok', 'Video views', ['followers', 'views', 'engagement', 'posts']],
        ];
    }

    /** @param  list<string>  $cards */
    #[DataProvider('platforms')]
    public function test_each_platform_page_has_a_locked_account_section_until_connected(string $platform, string $label, string $viewsLabel, array $cards): void
    {
        $this->as($this->admin);
        $d = $this->getJson("/api/v1/analytics/social/{$platform}?range=30d&fresh=1")->assertOk()->json('data');

        $this->assertSame('split', $d['meta']['layout']);
        $acct = $d['account'];
        $this->assertSame(['not_connected', "From your {$label} account", $platform], [$acct['state'], $acct['title'], $acct['platform']]);
        $this->assertSame(['facebook' => 'meta', 'instagram' => 'meta', 'youtube' => 'google'][$platform] ?? $platform, $acct['provider']);
        $this->assertSame($cards, array_column($acct['cards'], 'key'));
        $this->assertSame(['—'], array_values(array_unique(array_column($acct['cards'], 'valueFormatted'))), 'no number until connected');
        $this->assertContains($viewsLabel, array_column($acct['cards'], 'label'));
        $this->assertContains('Which posts brought website visits, leads and their stated budget (tracked links)', $acct['unlocks']);
        $this->assertSame([], $acct['topPosts']['items']);
    }

    /** @param  list<string>  $cards */
    #[DataProvider('platforms')]
    public function test_each_platform_page_shows_connected_figures_with_their_source(string $platform, string $label, string $viewsLabel, array $cards): void
    {
        $a = $this->account($platform, ['last_synced_at' => now(), 'connected_by' => $this->admin->id]);
        $this->metric($a, '2026-12-14', 'followers', 900);
        foreach (['views' => 2000, 'engagements' => 60, 'follower_gain' => 12, 'link_clicks' => 30, 'watch_minutes' => 600] as $m => $v) {
            $this->metric($a, '2026-12-14', $m, $v);
        }
        SocialPost::create(['social_account_id' => $a->id, 'external_id' => 'p1', 'title' => 'Kenya playbook', 'published_at' => '2026-12-14 10:00:00',
            'metrics' => ['views' => 2000, 'engagements' => 60]]);
        $this->as($this->admin);

        $acct = $this->getJson("/api/v1/analytics/social/{$platform}?range=7d&fresh=1")->assertOk()->json('data.account');

        $this->assertSame('connected', $acct['state']);
        $byKey = collect($acct['cards'])->keyBy('key');
        $this->assertSame($cards, $byKey->keys()->all());
        $this->assertSame(['900', '2,000', '3%', '1'], [$byKey['followers']['valueFormatted'], $byKey['views']['valueFormatted'], $byKey['engagement']['valueFormatted'], $byKey['posts']['valueFormatted']]);
        $byPosts = in_array($platform, ['x', 'tiktok'], true);
        $this->assertSame($byPosts ? 'on posts published in this period' : 'reported by '.$label, $byKey['views']['subValue']);
        if ($platform === 'youtube') {
            $this->assertSame('10 hrs', $byKey['watch_time']['valueFormatted']);
        }
        if (in_array($platform, ['instagram', 'linkedin'], true)) {
            $this->assertSame('30', $byKey['link_clicks']['valueFormatted']);
        }
        $this->assertSame('Kenya playbook', $acct['topPosts']['items'][0]['title']);
        $this->assertSame($this->admin->name, $acct['accounts'][0]['connectedBy']);
    }

    #[DataProvider('platforms')]
    /** @param list<string> $cards unused here; the shared provider lists each platform's card keys */
    public function test_each_platform_explains_a_quiet_account_and_asks_for_a_reconnect(string $platform, string $label, string $viewsLabel, array $cards): void
    {
        $a = $this->account($platform, ['last_synced_at' => now()]);
        $this->metric($a, '2026-12-14', 'views', 0);
        SocialPost::create(['social_account_id' => $a->id, 'external_id' => 'old', 'published_at' => '2025-07-28 14:13:08', 'metrics' => ['views' => 5]]);
        $this->as($this->admin);

        $acct = $this->getJson("/api/v1/analytics/social/{$platform}?range=30d&fresh=1")->assertOk()->json('data.account');
        $this->assertSame('no_activity', $acct['state']);
        $this->assertStringContainsString("No posts since 28 Jul 2025: {$label} reports 0 ".strtolower($viewsLabel), $acct['note']);

        $a->forceFill(['status' => 'reconnect'])->save();
        $acct = $this->getJson("/api/v1/analytics/social/{$platform}?range=30d&fresh=1")->assertOk()->json('data.account');
        $this->assertSame('reconnect', $acct['state']);
        $this->assertStringContainsString('Reconnect it in Settings', $acct['note']);
    }

    public function test_every_platforms_account_state_is_worked_out_for_the_executive_card(): void
    {
        $this->account('linkedin', ['last_synced_at' => now()]);
        $this->metric(SocialAccount::firstOrFail(), '2026-12-14', 'views', 400);
        $this->account('facebook', ['last_synced_at' => now()]);
        $this->account('youtube', ['status' => 'reconnect', 'last_synced_at' => now()]);
        $this->as($this->admin);

        $d = $this->getJson('/api/v1/analytics/social?range=7d&fresh=1')->assertOk()->json('data');
        $this->assertSame('split', $d['meta']['layout']);
        $this->assertArrayNotHasKey('platformStatuses', $d['meta'], 'the overview no longer lists account states');

        $states = collect(app(SocialAccountSection::class)->statuses(ReportingPeriod::fromKey('7d')))->pluck('state', 'platform')->all();
        $this->assertSame(['linkedin' => 'connected', 'x' => 'not_connected', 'instagram' => 'not_connected', 'youtube' => 'reconnect', 'tiktok' => 'not_connected', 'facebook' => 'no_activity'], $states);
    }

    // ---- Post → visit → lead attribution (all platforms) --------------------------

    public function test_the_first_outside_link_and_its_tags_are_read_from_a_post(): void
    {
        $link = SocialProvider::firstLink(null, 'See https://www.facebook.com/p23 and https://p23africa.com/kenya?utm_source=fb&utm_campaign=Kenya-Playbook&utm_content=post-12.');
        $this->assertSame('https://p23africa.com/kenya?utm_source=fb&utm_campaign=Kenya-Playbook&utm_content=post-12', $link);
        $this->assertSame(['utm_campaign' => 'Kenya-Playbook', 'utm_content' => 'post-12'], SocialProvider::utm($link));
        $this->assertNull(SocialProvider::firstLink('Only https://x.com/p23 and https://t.co/abc here'));
        $this->assertSame(['utm_campaign' => null, 'utm_content' => null], SocialProvider::utm(null));
    }

    public function test_each_provider_keeps_its_posts_link_and_instagram_and_tiktok_keep_none(): void
    {
        $tagged = 'https://p23africa.com/playbooks?utm_source=%s&utm_medium=social&utm_campaign=kenya&utm_content=%s';
        $accounts = [];
        foreach (['facebook', 'instagram', 'linkedin', 'youtube', 'x', 'tiktok'] as $platform) {
            $accounts[$platform] = $this->account($platform, ['external_id' => $platform.'-1', 'meta' => $platform === 'youtube' ? ['uploads' => 'UU1'] : null]);
        }
        $day = CarbonImmutable::parse('2026-12-15', 'UTC')->getTimestampMs();
        Http::fake(function (HttpRequest $r) use ($tagged, $day) {
            $url = $r->url();

            return match (true) {
                // Meta: the post's attachment (Facebook), caption only (Instagram).
                str_contains($url, 'facebook-1/posts') => Http::response(['data' => [['id' => 'fb1', 'created_time' => '2026-12-14T10:00:00+0000', 'message' => 'Read it',
                    'attachments' => ['data' => [['unshimmed_url' => sprintf($tagged, 'facebook', 'fb1')]]]]]]),
                str_contains($url, 'instagram-1/media') => Http::response(['data' => [['id' => 'ig1', 'caption' => 'Link in bio https://p23africa.com/?utm_campaign=kenya', 'timestamp' => '2026-12-14T10:00:00+0000']]]),
                str_contains($url, 'graph.facebook.com') && str_contains($url, '/insights') => Http::response(['data' => []]),
                str_contains($url, 'graph.facebook.com') => Http::response(['followers_count' => 10]),
                // LinkedIn: the article source.
                str_contains($url, 'rest/posts') => Http::response(['elements' => [['id' => 'urn:li:share:1', 'commentary' => 'New playbook', 'publishedAt' => $day,
                    'content' => ['article' => ['source' => sprintf($tagged, 'linkedin', 'li1')]]]]]),
                str_contains($url, 'linkedin.com') => Http::response(['elements' => [], 'firstDegreeSize' => 5]),
                // YouTube: the description.
                str_contains($url, 'youtube/v3/videos') => Http::response(['items' => [['id' => 'yt1', 'snippet' => ['title' => 'Kenya', 'publishedAt' => '2026-12-14T10:00:00Z',
                    'description' => "Download it:\n".sprintf($tagged, 'youtube', 'yt1')], 'statistics' => []]]]),
                str_contains($url, 'youtube/v3/playlistItems') => Http::response(['items' => [['contentDetails' => ['videoId' => 'yt1']]]]),
                str_contains($url, 'youtube/v3/channels') => Http::response(['items' => [['statistics' => ['subscriberCount' => '1'], 'contentDetails' => ['relatedPlaylists' => ['uploads' => 'UU1']]]]]),
                str_contains($url, 'youtubeanalytics') => Http::response(['columnHeaders' => [], 'rows' => []]),
                // X: the expanded URL from entities.
                str_contains($url, 'api.x.com/2/users/x-1/tweets') => Http::response(['data' => [['id' => 'x1', 'text' => 'Playbook https://t.co/a', 'created_at' => '2026-12-14T10:00:00Z',
                    'entities' => ['urls' => [['url' => 'https://t.co/a', 'expanded_url' => sprintf($tagged, 'x', 'x1')]]]]]]),
                str_contains($url, 'api.x.com') => Http::response(['data' => ['id' => 'x-1', 'public_metrics' => ['followers_count' => 1]]]),
                // TikTok: no outbound link in the API.
                str_contains($url, 'video/list') => Http::response(['data' => ['videos' => [['id' => 'tt1', 'title' => 'Lagos https://p23africa.com/?utm_campaign=kenya', 'create_time' => 1765800000]], 'has_more' => false], 'error' => ['code' => 'ok']]),
                str_contains($url, 'tiktokapis') => Http::response(['data' => ['user' => ['follower_count' => 1]], 'error' => ['code' => 'ok']]),
                default => Http::response([]),
            };
        });

        foreach ($accounts as $a) {
            $this->assertSame('connected', $this->sync($a)->status, $a->platform.': '.$a->fresh()->last_error);
        }

        $posts = SocialPost::with('account')->get()->keyBy(fn ($p) => $p->account->platform);
        foreach (['facebook' => 'fb1', 'linkedin' => 'li1', 'youtube' => 'yt1', 'x' => 'x1'] as $platform => $content) {
            $this->assertSame(['kenya', $content], [$posts[$platform]->utm_campaign, $posts[$platform]->utm_content], $platform);
            $this->assertStringStartsWith('https://p23africa.com/playbooks', (string) $posts[$platform]->link_url, $platform);
        }
        foreach (['instagram', 'tiktok'] as $platform) {
            $this->assertNull($posts[$platform]->link_url, $platform.' posts carry no link');
            $this->assertNull($posts[$platform]->utm_campaign, $platform);
        }
    }

    public function test_tagged_posts_are_credited_with_matching_visits_and_leads_and_nothing_is_guessed(): void
    {
        $a = $this->account('linkedin', ['last_synced_at' => now()]);
        $post = fn (string $id, ?string $campaign, ?string $content, ?string $link = 'https://p23africa.com/') => SocialPost::create([
            'social_account_id' => $a->id, 'external_id' => $id, 'title' => $id, 'published_at' => '2026-12-14 10:00:00', 'metrics' => ['views' => 10, 'engagements' => 5],
            'link_url' => $link, 'utm_campaign' => $campaign, 'utm_content' => $content,
        ]);
        $post('tagged', 'kenya', 'li1');
        $post('untagged', null, null);
        $post('no link', null, null, null);
        $post('shared A', 'webinar', null);
        $post('shared B', 'webinar', null);
        $session = fn (string $key, ?string $campaign, ?string $content) => DB::table('web_sessions')->insert([
            'session_key' => $key, 'visitor_key' => 'v-'.$key, 'started_at' => '2026-12-15 09:00:00', 'ended_at' => '2026-12-15 09:05:00',
            'entry_route' => 'home', 'source' => 'social', 'platform' => 'linkedin', 'utm_source' => 'linkedin', 'utm_medium' => 'social',
            'utm_campaign' => $campaign, 'utm_content' => $content, 'page_views' => 2, 'routes' => '["home"]', 'engaged' => 1, 'high_intent' => 0,
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $session('s1', 'kenya', 'li1');
        $session('s2', 'Kenya', 'LI1');
        $session('s3', 'kenya', 'other-post');
        $session('s4', null, null);
        $session('s5', 'webinar', null);
        $visit = fn (?string $campaign, ?string $content) => ['source' => 'social', 'platform' => 'linkedin', 'landing_route' => 'home', 'referrer_host' => null,
            'utm_source' => 'linkedin', 'utm_medium' => 'social', 'utm_campaign' => $campaign, 'utm_content' => $content, 'session_key' => 's1', 'matched_by' => 'session'];
        foreach ([['kenya', 'li1', 22000], ['kenya', 'other-post', 5000], [null, null, 1000]] as $i => [$campaign, $content, $budget]) {
            (new CrmLead)->forceFill([
                'organization_id' => OrgContext::workspace()->id, 'name' => "Lead {$i}", 'email' => "lead{$i}@example.com",
                'source' => 'website', 'capture_method' => 'website_form', 'status' => 'new', 'acquired_at' => '2026-12-15 09:10:00',
                'budget_amount' => $budget, 'budget_currency' => 'GBP', 'created_by_user_id' => $this->admin->id,
                'meta' => ['web_visit' => $visit($campaign, $content)],
            ])->save();
        }
        $this->as($this->admin);

        $items = collect($this->getJson('/api/v1/analytics/social/linkedin?range=7d&fresh=1')->assertOk()->json('data.account.topPosts.items'))->keyBy('title');

        $this->assertSame(['tracked', 2, 1], [$items['tagged']['attribution']['status'], $items['tagged']['attribution']['visits'], $items['tagged']['attribution']['leads']]);
        $this->assertSame('£22,000', $items['tagged']['attribution']['pipelineFormatted'], 'only the lead whose visit carried this post\'s tags');
        $this->assertSame('untagged', $items['untagged']['attribution']['status']);
        $this->assertSame("No tracked link: visits can't be credited to this post", $items['untagged']['attribution']['label']);
        $this->assertSame('No link in this post', $items['no link']['attribution']['label']);
        $this->assertSame(['shared', 0], [$items['shared A']['attribution']['status'], $items['shared A']['attribution']['visits']], 'never split a shared tag by guesswork');
    }

    public function test_instagram_and_tiktok_credit_tagged_bio_links_to_the_account_and_offer_a_bio_link_builder(): void
    {
        foreach (['instagram' => 'ig', 'tiktok' => 'tiktok', 'linkedin' => 'linkedin'] as $platform => $utm) {
            $this->account($platform, ['last_synced_at' => now()]);
            DB::table('web_sessions')->insert([
                'session_key' => 'bio-'.$platform, 'visitor_key' => 'v', 'started_at' => '2026-12-15 09:00:00', 'ended_at' => '2026-12-15 09:01:00',
                'entry_route' => 'home', 'source' => 'social', 'platform' => $platform, 'utm_source' => $utm, 'utm_campaign' => 'bio',
                'page_views' => 1, 'routes' => '["home"]', 'engaged' => 0, 'high_intent' => 0, 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        $this->as($this->admin);

        foreach (['instagram' => 'ig', 'tiktok' => 'tiktok'] as $platform => $utm) {
            $acct = $this->getJson("/api/v1/analytics/social/{$platform}?range=7d&fresh=1")->assertOk()->json('data.account');
            $this->assertSame(['utmSource' => $utm, 'perPost' => false, 'siteUrl' => 'https://p23africa.com/'], $acct['linkBuilder'], $platform);
            $this->assertSame('1', $acct['taggedVisits']['valueFormatted'], $platform);
        }
        $li = $this->getJson('/api/v1/analytics/social/linkedin?range=7d&fresh=1')->assertOk()->json('data.account');
        $this->assertTrue($li['linkBuilder']['perPost']);
        $this->assertNull($li['taggedVisits']);
    }

    // ---- Phase 4: alerts, content insights, executive card (all platforms) -------

    /** @return array<string, array{0: string}> */
    public static function platformsForAlerts(): array
    {
        return ['facebook' => ['facebook'], 'instagram' => ['instagram'], 'linkedin' => ['linkedin'], 'youtube' => ['youtube'], 'x' => ['x'], 'tiktok' => ['tiktok']];
    }

    #[DataProvider('platformsForAlerts')]
    public function test_alerts_reach_the_people_who_manage_social_once_on_every_platform(string $platform): void
    {
        Notification::fake();
        $staff = $this->user(Roles::STAFF, 'Sam');
        $label = (string) config("analytics.platforms.{$platform}.label");
        $a = $this->account($platform, ['token_expires_at' => now()->addDays(3)]);
        $this->metric($a, '2026-12-08', 'followers', 1000);
        $this->metric($a, '2026-12-16', 'followers', 850);
        foreach (range(1, 6) as $i) {
            SocialPost::create(['social_account_id' => $a->id, 'external_id' => "old{$i}", 'title' => "Old {$i}", 'published_at' => now()->subDays(20 + $i), 'metrics' => ['engagements' => 10]]);
        }
        SocialPost::create(['social_account_id' => $a->id, 'external_id' => 'hit', 'title' => 'Kenya playbook', 'published_at' => now()->subDays(2), 'metrics' => ['engagements' => 45]]);

        $sent = app(SocialAccountAlerts::class)->check($a, 'connected');

        $this->assertEqualsCanonicalizing(['token:2026-12-19', 'followers:2026-12-14', 'post:hit'], $sent);
        Notification::assertSentToTimes($this->admin, SocialAccountAlertNotification::class, 3);
        Notification::assertNothingSentTo($staff);
        Notification::assertSentTo($this->admin, SocialAccountAlertNotification::class, function ($n) use ($label) {
            return str_starts_with($n->subjectLine, "{$label}: P23 ") && str_contains($n->subjectLine, 'lost 150 followers')
                && str_contains($n->body, 'down from 1,000 on 8 Dec (−15%)');
        });
        Notification::assertSentTo($this->admin, SocialAccountAlertNotification::class,
            fn ($n) => str_contains($n->body, '"Kenya playbook"') && str_contains($n->body, '4.5× the account\'s typical post (10)'));

        $this->assertSame([], app(SocialAccountAlerts::class)->check($a->fresh(), 'connected'), 'each alert is sent once');
    }

    public function test_alerts_respect_the_settings_and_skip_untracked_or_renewable_accounts(): void
    {
        Notification::fake();
        $renewable = $this->account('youtube', ['token_expires_at' => now()->addDays(3), 'refresh_token' => 'r1']);
        $this->assertSame([], app(SocialAccountAlerts::class)->check($renewable, 'connected'), 'a token that renews itself needs no warning');

        $untracked = $this->account('linkedin', ['token_expires_at' => now()->addDays(3), 'tracked' => false]);
        $this->assertSame([], app(SocialAccountAlerts::class)->check($untracked, 'connected'));

        $li = $this->account('x', ['token_expires_at' => now()->addDays(3)]);
        config(['social_accounts.alerts.token_days' => 2]);
        $this->assertSame([], app(SocialAccountAlerts::class)->check($li, 'connected'), 'outside the warning window');
        config(['social_accounts.alerts.token_days' => 7, 'social_accounts.alerts.enabled' => false]);
        $this->assertSame([], app(SocialAccountAlerts::class)->check($li, 'connected'), 'alerts switched off');
        Notification::assertNothingSent();
    }

    public function test_a_revoked_account_alerts_once_when_it_stops_syncing(): void
    {
        Notification::fake();
        $a = $this->account('facebook');
        Http::fake(['*' => Http::response(['error' => ['message' => 'Error validating access token', 'code' => 190]], 400)]);

        $this->sync($a);
        $this->sync($a->fresh());

        Notification::assertSentToTimes($this->admin, SocialAccountAlertNotification::class, 1);
        Notification::assertSentTo($this->admin, SocialAccountAlertNotification::class,
            fn ($n) => $n->subjectLine === 'Facebook: reconnect P23 facebook' && $n->actionPath === '/settings/social-accounts');
    }

    #[DataProvider('platformsForAlerts')]
    public function test_content_insights_wait_for_enough_posts_then_compare_formats_days_and_times(string $platform): void
    {
        $label = (string) config("analytics.platforms.{$platform}.label");
        $a = $this->account($platform, ['last_synced_at' => now()]);
        $this->as($this->admin);
        $url = "/api/v1/analytics/social/{$platform}?range=30d&fresh=1";

        SocialPost::create(['social_account_id' => $a->id, 'external_id' => 'p0', 'format' => 'Video', 'published_at' => '2026-12-14 08:00:00', 'metrics' => ['engagements' => 30]]);
        $ins = $this->getJson($url)->assertOk()->json('data.account.insights');
        $this->assertFalse($ins['ready']);
        $this->assertSame('Not enough posts yet: 1 of 10 synced. Insights appear once there are enough posts to compare.', $ins['message']);

        // 9 more: Videos on Mondays 07:00 UTC earn 30, Images on Thursdays 19:00 UTC earn 10.
        foreach (range(1, 9) as $i) {
            $video = $i <= 4;
            SocialPost::create(['social_account_id' => $a->id, 'external_id' => "p{$i}", 'format' => $video ? 'Video' : 'Image',
                'published_at' => CarbonImmutable::parse($video ? '2026-12-14 07:00:00' : '2026-12-10 19:00:00')->subWeeks($i), 'metrics' => ['engagements' => $video ? 30 : 10]]);
        }
        $ins = $this->getJson($url)->assertOk()->json('data.account.insights');

        $this->assertTrue($ins['ready']);
        $this->assertSame(10, $ins['posts']);
        $this->assertStringContainsString("synced from {$label}", $ins['basis']);
        $this->assertSame([['Video', 5, '30', 100], ['Image', 5, '10', 33]], array_map(fn ($r) => [$r['label'], $r['posts'], $r['avgFormatted'], $r['share']], $ins['byFormat']));
        $this->assertSame(['Monday', 5, '30'], [$ins['byWeekday'][0]['label'], $ins['byWeekday'][0]['posts'], $ins['byWeekday'][0]['avgFormatted']]);
        $this->assertSame([0, '—'], [$ins['byWeekday'][1]['posts'], $ins['byWeekday'][1]['avgFormatted']], 'no Tuesday posts: no figure');
        $this->assertSame('Video posts average 30 engagements. Posts on Monday and at 06:00–09:00 UTC have done best so far.', $ins['best']);

        config(['social_accounts.insights_min_posts' => 20]);
        $this->assertFalse($this->getJson($url)->json('data.account.insights.ready'));
    }

    public function test_the_executive_dashboard_shows_connected_social_figures_and_dashes_for_the_rest(): void
    {
        $li = $this->account('linkedin', ['last_synced_at' => now()]);
        $this->metric($li, '2026-12-10', 'followers', 900);
        $this->metric($li, '2026-12-15', 'followers', 940);
        $this->metric($li, '2026-12-15', 'views', 2000);
        $this->metric($li, '2026-12-15', 'engagements', 60);
        $this->metric($li, '2026-12-15', 'follower_gain', 40);
        $this->as($this->admin);

        $social = $this->getJson('/api/v1/dashboard/executive?range=30d&revPeriod=30D')->assertOk()->json('data.social');

        $this->assertSame(1, $social['connectedPlatforms']);
        $this->assertSame(['formatted' => '940', 'gainFormatted' => '+40'], $social['followers']);
        $this->assertSame('2,000', $social['views']['formatted']);
        $this->assertSame('3%', $social['engagementRate']['formatted']);
        $rows = collect($social['platforms'])->keyBy('platform');
        $this->assertSame(['connected', '940'], [$rows['linkedin']['state'], $rows['linkedin']['followersFormatted']]);
        $this->assertSame(['not_connected', '—'], [$rows['tiktok']['state'], $rows['tiktok']['followersFormatted']]);
        $this->assertNull($social['note']);
    }

    public function test_the_executive_social_card_says_so_when_nothing_is_connected(): void
    {
        $this->as($this->admin);
        $social = $this->getJson('/api/v1/dashboard/executive?range=30d&revPeriod=30D')->assertOk()->json('data.social');

        $this->assertSame([0, '—', '—', '—'], [$social['connectedPlatforms'], $social['followers']['formatted'], $social['views']['formatted'], $social['engagementRate']['formatted']]);
        $this->assertStringStartsWith('No social account is connected yet', (string) $social['note']);
    }

    // ---- Sync interval: every 3 hours, X daily (Settings) ---------------------------

    public function test_the_hourly_check_syncs_only_accounts_whose_interval_has_passed(): void
    {
        Queue::fake();
        $synced = fn (string $platform, ?string $ago) => $this->account($platform, ['external_id' => $platform.'-'.($ago ?? 'never'),
            'last_synced_at' => $ago === null ? null : now()->sub($ago)]);
        $due = [
            $synced('facebook', '3 hours'),
            $synced('instagram', '2 hours 50 minutes'), // finished just after the last hourly check: still due
            $synced('linkedin', null),                  // never synced
            $synced('x', '24 hours'),
        ];
        $notDue = [
            $synced('youtube', '2 hours'),
            $synced('tiktok', '1 hour'),
            $synced('x', '12 hours'),                   // X waits a day: each read costs money
        ];
        $this->account('facebook', ['external_id' => 'gone', 'status' => 'reconnect', 'last_synced_at' => null]);

        $this->artisan('social-accounts:sync --due')->assertSuccessful();

        $pushed = collect(Queue::pushed(SyncSocialAccountJob::class))->map(fn ($j) => $j->accountId)->sort()->values()->all();
        $this->assertSame(collect($due)->pluck('id')->sort()->values()->all(), $pushed);
        foreach ($notDue as $a) {
            $this->assertNotContains($a->id, $pushed, "{$a->platform} synced too soon");
        }
    }

    public function test_the_sync_intervals_follow_the_settings(): void
    {
        Queue::fake();
        config(['social_accounts.sync_every_hours' => 1, 'social_accounts.x_sync_every_hours' => 6]);
        $li = $this->account('linkedin', ['last_synced_at' => now()->subHour()]);
        $x = $this->account('x', ['last_synced_at' => now()->subHours(5)]);

        $this->assertSame([1, 6], [$li->syncEveryHours(), $x->syncEveryHours()]);
        $this->artisan('social-accounts:sync --due')->assertSuccessful();
        Queue::assertPushed(SyncSocialAccountJob::class, 1);
        Queue::assertPushed(SyncSocialAccountJob::class, fn ($j) => $j->accountId === $li->id);

        $this->artisan('social-accounts:sync')->assertSuccessful();
        Queue::assertPushed(SyncSocialAccountJob::class, fn ($j) => $j->accountId === $x->id);
    }

    public function test_the_scheduler_checks_hourly_for_due_accounts(): void
    {
        $event = collect(app(Schedule::class)->events())
            ->first(fn ($e) => str_contains((string) $e->command, 'social-accounts:sync'));

        $this->assertNotNull($event);
        $this->assertStringContainsString('--due', (string) $event->command);
        $this->assertSame('20 * * * *', $event->expression);
    }
}
