<?php

namespace Tests\Feature\Legacy;

use App\Models\Legacy\LegacyBlog;
use App\Models\Legacy\LegacyCategory;
use App\Models\Legacy\LegacyChatMessage;
use App\Models\Legacy\LegacyConsultationApplication;
use App\Models\Legacy\LegacyConsultationPayment;
use App\Models\Legacy\LegacyEvent;
use App\Models\Legacy\LegacyEventClick;
use App\Models\Legacy\LegacyEventClickLog;
use App\Models\Legacy\LegacyPageVisit;
use App\Models\Legacy\LegacyPlaybookDownload;
use App\Models\Legacy\LegacySalesBookDownload;
use App\Models\Legacy\LegacyScheduledSession;
use App\Models\Legacy\LegacySeat;
use App\Models\Legacy\LegacyUltimateFundingDownload;
use App\Models\User;
use App\Support\Roles;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as ClientRequest;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class LegacyModulesApiTest extends TestCase
{
    use RefreshDatabase;

    private const BASE = 'https://old.test';

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);

        config(['legacy.enabled' => true, 'legacy.secret' => 'secret', 'legacy.base_url' => self::BASE]);
    }

    private function user(string $role): User
    {
        $user = User::factory()->create(['email' => "{$role}@p23africa.com"]);
        $user->assignRole($role);

        return $user;
    }

    private function event(int $id, array $attributes = []): LegacyEvent
    {
        return LegacyEvent::create(array_merge([
            'legacy_id' => $id,
            'title' => "Event {$id}",
            'slug' => "event-{$id}",
            'event_date' => now()->addDays($id)->toDateString(),
            'event_time' => '10:00:00',
            'venue' => 'Online',
            'visibility' => 'public',
            'display' => 'open_to_all',
            'legacy_created_at' => now()->subDay(),
        ], $attributes));
    }

    /**
     * @return array<string, mixed>
     */
    private function oldEventRecord(int $id, array $overrides = []): array
    {
        return array_merge([
            'id' => $id, 'title' => 'Growth Summit', 'slug' => 'growth-summit', 'description' => '<p>Hi</p>',
            'event_date' => now()->addWeek()->toDateString(), 'event_time' => '10:00', 'venue' => 'Online',
            'visibility' => 'public', 'display' => 'open_to_all', 'booking_fields' => '["name","email"]',
            'image' => 'events/x.png', '_files' => ['image' => self::BASE.'/storage/events/x.png'],
            '_translations' => ['fr' => ['title' => 'Sommet']],
            'created_at' => now()->format('Y-m-d H:i:s'), 'updated_at' => now()->format('Y-m-d H:i:s'),
        ], $overrides);
    }

    // ---- Events ----------------------------------------------------------------

    public function test_staff_can_list_events_upcoming_first_with_counts(): void
    {
        $this->event(1, ['event_date' => now()->subDays(3)->toDateString()]);
        $this->event(2);
        LegacySeat::create(['legacy_id' => 10, 'event_id' => 2, 'name' => 'Ada', 'email' => 'ada@example.test']);

        $this->actingAs($this->user(Roles::STAFF), 'sanctum')
            ->getJson('/api/v1/legacy/events')
            ->assertOk()
            ->assertJsonPath('data.0.id', 2)
            ->assertJsonPath('data.0.bookings_count', 1)
            ->assertJsonPath('data.0.event_time', '10:00')
            ->assertJsonPath('data.1.is_past', true);

        $this->actingAs($this->user(Roles::ADMIN), 'sanctum')
            ->getJson('/api/v1/legacy/events?period=past')->assertOk()->assertJsonCount(1, 'data');
    }

    public function test_event_create_sends_image_as_base64_and_mirrors_the_result(): void
    {
        Http::fake([self::BASE.'/api/bridge/v1/events' => Http::response(['data' => $this->oldEventRecord(55)], 201)]);

        $this->actingAs($this->user(Roles::STAFF), 'sanctum')
            ->post('/api/v1/legacy/events', [
                'title' => 'Growth Summit',
                'description' => '<p>Hi</p>',
                'event_date' => now()->addWeek()->toDateString(),
                'event_time' => '10:00',
                'venue' => 'Online',
                'visibility' => 'public',
                'display' => 'open_to_all',
                'booking_fields' => ['phone'],
                'translations' => ['fr' => ['title' => 'Sommet']],
                'image' => UploadedFile::fake()->image('poster.png'),
            ], ['Accept' => 'application/json'])
            ->assertCreated()
            ->assertJsonPath('data.id', 55)
            ->assertJsonPath('data.image_url', self::BASE.'/storage/events/x.png');

        Http::assertSent(function (ClientRequest $request) {
            $body = $request->data();

            return $request->url() === self::BASE.'/api/bridge/v1/events'
                && $body['booking_fields'] === ['name', 'email', 'phone']
                && $body['translations']['fr']['title'] === 'Sommet'
                && $body['image']['name'] === 'poster.png'
                && base64_decode($body['image']['content'], true) !== false;
        });

        $this->assertSame('Sommet', LegacyEvent::query()->where('legacy_id', 55)->firstOrFail()->translations['fr']['title']);
    }

    public function test_event_validation_and_update_rules(): void
    {
        $this->event(3);
        Http::fake();
        $staff = $this->user(Roles::STAFF);

        $this->actingAs($staff, 'sanctum')->postJson('/api/v1/legacy/events', ['title' => 'x', 'event_date' => now()->subDay()->toDateString()])
            ->assertStatus(422)->assertJsonValidationErrors(['event_date', 'description', 'venue', 'visibility', 'event_time']);

        // Visibility cannot be changed after creation.
        $this->actingAs($staff, 'sanctum')->postJson('/api/v1/legacy/events/3', [
            'title' => 'x', 'description' => 'y', 'event_date' => now()->toDateString(), 'event_time' => '09:00',
            'venue' => 'v', 'display' => 'open_to_all', 'visibility' => 'private',
        ])->assertStatus(422)->assertJsonValidationErrors('visibility');

        Http::assertNothingSent();
    }

    public function test_event_update_reports_notified_attendees(): void
    {
        $this->event(4);
        Http::fake([self::BASE.'/api/bridge/v1/events/4' => Http::response([
            'data' => $this->oldEventRecord(4, ['venue' => 'Eko Hotel']),
            'changed_fields' => ['venue'],
            'notified' => 3,
        ])]);

        $this->actingAs($this->user(Roles::SUPERVISOR), 'sanctum')->postJson('/api/v1/legacy/events/4', [
            'title' => 'Growth Summit', 'description' => '<p>Hi</p>', 'event_date' => now()->addWeek()->toDateString(),
            'event_time' => '10:00', 'venue' => 'Eko Hotel', 'display' => 'open_to_all', 'notify_attendees' => true,
        ])->assertOk()
            ->assertJsonPath('notified', 3)
            ->assertJsonPath('message', 'Event updated. Update emails sent to 3 attendee(s).')
            ->assertJsonPath('data.venue', 'Eko Hotel');
    }

    public function test_event_bookings_feedback_clicks_and_reminders(): void
    {
        $this->event(5);
        LegacySeat::create(['legacy_id' => 1, 'event_id' => 5, 'name' => 'Ada Obi', 'email' => 'ada@example.test', 'seat_code' => 'S1']);
        LegacySeat::create(['legacy_id' => 2, 'event_id' => 5, 'name' => 'Ben', 'email' => 'ben@example.test', 'seat_code' => 'S2']);
        LegacyEventClick::create(['legacy_id' => 1, 'event_id' => 5, 'device_identifier' => 'd1', 'device_type' => 'Mobile', 'legacy_created_at' => now()]);
        LegacyEventClick::create(['legacy_id' => 2, 'event_id' => 5, 'device_identifier' => 'd2', 'device_type' => 'Desktop', 'legacy_created_at' => now()]);
        LegacyEventClickLog::create(['legacy_id' => 1, 'event_id' => 5, 'device_id' => 'd1', 'legacy_created_at' => now()]);
        LegacyEventClickLog::create(['legacy_id' => 2, 'event_id' => 5, 'device_id' => 'd1', 'legacy_created_at' => now()]);
        $staff = $this->user(Roles::STAFF);

        $this->actingAs($staff, 'sanctum')->getJson('/api/v1/legacy/events/5/bookings?search=ada')
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.seat_code', 'S1');
        $this->actingAs($staff, 'sanctum')->get('/api/v1/legacy/events/5/bookings/export')->assertOk()->assertDownload();
        $this->actingAs($staff, 'sanctum')->getJson('/api/v1/legacy/events/5/clicks')
            ->assertOk()->assertJsonPath('data.unique_clicks', 2)->assertJsonPath('data.mobile_clicks', 1)->assertJsonPath('data.all_clicks', 2);

        Http::fake([self::BASE.'/api/bridge/v1/events/5/send-reminder' => Http::response(['data' => $this->oldEventRecord(5), 'sent' => 2, 'failed' => 0])]);
        $this->actingAs($staff, 'sanctum')->postJson('/api/v1/legacy/events/5/send-reminder', ['type' => '24hr'])
            ->assertOk()->assertJsonPath('message', 'Sent 2 reminder email(s).');

        $this->actingAs($staff, 'sanctum')->postJson('/api/v1/legacy/events/5/send-reminder', ['type' => '1hr'])->assertStatus(422);
    }

    // ---- Resource hub ----------------------------------------------------------

    public function test_blogs_list_and_create_with_pdf(): void
    {
        LegacyCategory::create(['legacy_id' => 1, 'name' => 'Funding']);
        LegacyBlog::create(['legacy_id' => 9, 'title' => 'Raise smart', 'category_id' => 1, 'legacy_created_at' => now()]);
        $staff = $this->user(Roles::STAFF);

        $this->actingAs($staff, 'sanctum')->getJson('/api/v1/legacy/resource-hub/blogs')
            ->assertOk()->assertJsonPath('data.0.category_name', 'Funding');
        $this->actingAs($staff, 'sanctum')->getJson('/api/v1/legacy/resource-hub/categories')
            ->assertOk()->assertJsonPath('data.0.blogs_count', 1);

        Http::fake([self::BASE.'/api/bridge/v1/blogs' => Http::response(['data' => [
            'id' => 10, 'title' => 'New', 'content_1' => 'Body', 'category_id' => 1, 'pdf_path' => 'blogs/pdfs/a.pdf',
            '_files' => ['image_path' => null, 'pdf_path' => self::BASE.'/storage/blogs/pdfs/a.pdf'], '_translations' => [],
            'created_at' => now()->format('Y-m-d H:i:s'), 'updated_at' => now()->format('Y-m-d H:i:s'),
        ]], 201)]);

        $this->actingAs($staff, 'sanctum')->post('/api/v1/legacy/resource-hub/blogs', [
            'title' => 'New', 'content_1' => 'Body', 'category_id' => 1,
            'pdf' => UploadedFile::fake()->create('guide.pdf', 100, 'application/pdf'),
        ], ['Accept' => 'application/json'])->assertCreated()->assertJsonPath('data.pdf_url', self::BASE.'/storage/blogs/pdfs/a.pdf');

        $this->actingAs($staff, 'sanctum')->postJson('/api/v1/legacy/resource-hub/blogs', ['title' => 'x', 'content_1' => 'y', 'category_id' => 999])
            ->assertStatus(422)->assertJsonValidationErrors('category_id');
    }

    // ---- Ebooks ----------------------------------------------------------------

    public function test_ebook_stats_lists_and_permissions(): void
    {
        LegacyPlaybookDownload::create(['legacy_id' => 1, 'name' => 'A', 'email' => 'a@x.test', 'company' => 'A Co']);
        LegacySalesBookDownload::create(['legacy_id' => 1, 'name' => 'B', 'email' => 'b@x.test', 'phone' => '1']);
        LegacyUltimateFundingDownload::create(['legacy_id' => 1, 'name' => 'C', 'email' => 'c@x.test', 'payment_completed' => true, 'amount_paid' => 49.99]);
        LegacyUltimateFundingDownload::create(['legacy_id' => 2, 'name' => 'D', 'email' => 'd@x.test', 'payment_completed' => false]);
        $staff = $this->user(Roles::STAFF);

        $this->actingAs($staff, 'sanctum')->getJson('/api/v1/legacy/ebooks/stats')
            ->assertOk()
            ->assertJsonPath('data.total_downloads', 4)
            ->assertJsonPath('data.ultimate_funding_paid', 1)
            ->assertJsonPath('data.total_revenue', 49.99)
            ->assertJsonPath('data.sales_book_pending_emails', 1);

        $this->actingAs($staff, 'sanctum')->getJson('/api/v1/legacy/ebooks/sales-book')->assertOk()->assertJsonPath('data.0.phone', '1');
        $this->actingAs($staff, 'sanctum')->getJson('/api/v1/legacy/ebooks/ultimate-funding')->assertForbidden();
        $this->actingAs($this->user(Roles::SUPERVISOR), 'sanctum')->getJson('/api/v1/legacy/ebooks/ultimate-funding?status=paid')
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.amount_paid', 49.99);
    }

    public function test_ebook_delete_and_resend_update_the_mirror(): void
    {
        LegacyPlaybookDownload::create(['legacy_id' => 7, 'name' => 'A', 'email' => 'a@x.test']);
        LegacySalesBookDownload::create(['legacy_id' => 8, 'name' => 'B', 'email' => 'b@x.test']);
        Http::fake([
            self::BASE.'/api/bridge/v1/ebooks/playbook/7' => Http::response(['deleted' => [7]]),
            self::BASE.'/api/bridge/v1/ebooks/sales-book/resend-pending' => Http::response([
                'sent_count' => 1, 'failed_count' => 0, 'failed_emails' => [],
                'records' => [['id' => 8, 'name' => 'B', 'email' => 'b@x.test', 'email_sent_at' => now()->format('Y-m-d H:i:s'), 'created_at' => now()->format('Y-m-d H:i:s'), 'updated_at' => now()->format('Y-m-d H:i:s')]],
            ]),
        ]);
        $staff = $this->user(Roles::STAFF);

        $this->actingAs($staff, 'sanctum')->deleteJson('/api/v1/legacy/ebooks/playbook/7')->assertOk();
        $this->assertSoftDeleted('legacy_playbook_downloads', ['legacy_id' => 7]);

        $this->actingAs($staff, 'sanctum')->postJson('/api/v1/legacy/ebooks/sales-book/resend-pending')
            ->assertOk()->assertJsonPath('message', 'Resent 1 email(s).');
        $this->assertNotNull(LegacySalesBookDownload::query()->where('legacy_id', 8)->value('email_sent_at'));
    }

    // ---- Consultations ---------------------------------------------------------

    private function consultation(int $id, array $attributes = []): LegacyConsultationApplication
    {
        return LegacyConsultationApplication::create(array_merge([
            'legacy_id' => $id, 'name' => "Client {$id}", 'email' => "c{$id}@x.test", 'company' => 'Co',
            'status' => 'pending', 'legacy_created_at' => now()->subMinutes($id),
        ], $attributes));
    }

    public function test_consultation_stages_match_the_old_dashboard(): void
    {
        $this->consultation(1);
        $this->consultation(2, ['status' => 'payment_assistance']);
        $this->consultation(3, ['status' => 'pending']);
        LegacyConsultationPayment::create(['legacy_id' => 1, 'consultation_application_id' => 3, 'status' => 'successful']);
        $this->consultation(4, ['status' => 'scheduled']);
        LegacyScheduledSession::create(['legacy_id' => 1, 'consultation_application_id' => 4, 'session_date' => now()->addDay()->toDateString()]);
        LegacyChatMessage::create(['legacy_id' => 1, 'consultation_application_id' => 1, 'sender_type' => 'user', 'message' => 'Hi', 'is_read' => false]);
        $supervisor = $this->user(Roles::SUPERVISOR);

        $this->actingAs($supervisor, 'sanctum')->getJson('/api/v1/legacy/consultations/stats')
            ->assertOk()
            ->assertJsonPath('data.total', 4)
            ->assertJsonPath('data.pending', 1)
            ->assertJsonPath('data.payment_assistance', 1)
            ->assertJsonPath('data.paid', 1)
            ->assertJsonPath('data.scheduled', 1)
            ->assertJsonPath('data.unread_messages', 1);

        $this->actingAs($supervisor, 'sanctum')->getJson('/api/v1/legacy/consultations?stage=paid')
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', 3)->assertJsonPath('data.0.stage', 'paid');

        $this->actingAs($supervisor, 'sanctum')->getJson('/api/v1/legacy/consultations/1')
            ->assertOk()->assertJsonPath('data.messages.0.message', 'Hi')->assertJsonPath('data.unread_messages_count', 1);

        $this->actingAs($this->user(Roles::STAFF), 'sanctum')->getJson('/api/v1/legacy/consultations')->assertForbidden();
    }

    public function test_consultation_reply_and_schedule_apply_related_records(): void
    {
        $this->consultation(6, ['status' => 'paid']);
        $now = now()->format('Y-m-d H:i:s');
        Http::fake([
            self::BASE.'/api/bridge/v1/consultations/6/reply' => Http::response([
                'data' => ['id' => 6, 'name' => 'Client 6', 'email' => 'c6@x.test', 'status' => 'paid', 'created_at' => $now, 'updated_at' => $now],
                'related' => ['chat_messages' => [['id' => 40, 'consultation_application_id' => 6, 'sender_type' => 'admin', 'message' => 'Hello!', 'is_read' => 1, 'sent_at' => $now, 'created_at' => $now, 'updated_at' => $now]]],
                'email_sent' => true,
            ]),
            self::BASE.'/api/bridge/v1/consultations/6/schedule' => Http::response([
                'data' => ['id' => 6, 'name' => 'Client 6', 'email' => 'c6@x.test', 'status' => 'scheduled', 'created_at' => $now, 'updated_at' => $now],
                'related' => ['scheduled_sessions' => [['id' => 70, 'consultation_application_id' => 6, 'session_date' => '2030-01-02', 'session_time' => '14:30', 'timezone' => 'Africa/Lagos', 'google_meet_link' => 'https://meet.google.com/abc', 'status' => 'scheduled', 'created_at' => $now, 'updated_at' => $now]]],
                'meet_link' => 'https://meet.google.com/abc', 'client_email_sent' => true,
            ]),
        ]);
        $admin = $this->user(Roles::ADMIN);

        $this->actingAs($admin, 'sanctum')->postJson('/api/v1/legacy/consultations/6/reply', ['message' => 'Hello!'])
            ->assertOk()->assertJsonPath('message', 'Reply sent.')->assertJsonPath('data.messages.0.sender_type', 'admin');

        $this->actingAs($admin, 'sanctum')->postJson('/api/v1/legacy/consultations/6/schedule', [
            'session_date' => '2030-01-02', 'session_time' => '14:30', 'timezone' => 'Africa/Lagos',
        ])->assertOk()
            ->assertJsonPath('meet_link', 'https://meet.google.com/abc')
            ->assertJsonPath('data.stage', 'scheduled')
            ->assertJsonPath('data.sessions.0.meet_link', 'https://meet.google.com/abc');

        $this->actingAs($admin, 'sanctum')->postJson('/api/v1/legacy/consultations/6/schedule', ['session_date' => '2030-01-02', 'session_time' => '2pm', 'timezone' => 'Mars/Base'])
            ->assertStatus(422)->assertJsonValidationErrors(['session_time', 'timezone']);
    }

    public function test_consultation_bridge_failure_is_reported_without_local_changes(): void
    {
        $this->consultation(8, ['status' => 'paid']);
        Http::fake([self::BASE.'/*' => Http::response(['message' => 'Scheduling failed: token expired'], 502)]);

        $this->actingAs($this->user(Roles::ADMIN), 'sanctum')->postJson('/api/v1/legacy/consultations/8/schedule', [
            'session_date' => '2030-01-02', 'session_time' => '14:30', 'timezone' => 'Africa/Lagos',
        ])->assertStatus(502)->assertJsonPath('message', 'Scheduling failed: token expired');

        $this->assertSame(0, LegacyScheduledSession::count());
    }

    // ---- Analytics -------------------------------------------------------------

    public function test_click_report_and_expansion_guide(): void
    {
        $visit = fn (int $id, string $route, ?string $country, string $device = 'Desktop', bool $unique = true) => LegacyPageVisit::create([
            'legacy_id' => $id, 'route_name' => $route, 'page_title' => $route, 'country' => $country, 'device_type' => $device,
            'is_unique_visitor' => $unique, 'browser' => 'Chrome', 'legacy_created_at' => now()->subHours($id),
        ]);
        $visit(1, 'homepage', 'Nigeria');
        $visit(2, 'homepage', 'Ghana', 'Mobile', false);
        $visit(3, 'African_Expansion_Landing_Page', 'Kenya');
        $visit(4, 'African_Expansion_Guide_Download', 'Kenya');
        $staff = $this->user(Roles::STAFF);

        $this->actingAs($staff, 'sanctum')->getJson('/api/v1/legacy/clicks?period=7days')
            ->assertOk()
            ->assertJsonPath('data.summary.total_visits', 4)
            ->assertJsonPath('data.summary.unique_visitors', 3)
            ->assertJsonPath('data.top_pages.0.route_name', 'homepage')
            ->assertJsonPath('data.visits.meta.total', 4);

        $this->actingAs($staff, 'sanctum')->getJson('/api/v1/legacy/clicks?device_type=Mobile')->assertJsonPath('data.visits.meta.total', 1);
        $this->actingAs($staff, 'sanctum')->get('/api/v1/legacy/clicks/export')->assertOk()->assertDownload();

        $this->actingAs($staff, 'sanctum')->getJson('/api/v1/legacy/expansion-guide')->assertForbidden();
        $this->actingAs($this->user(Roles::ADMIN), 'sanctum')->getJson('/api/v1/legacy/expansion-guide')
            ->assertOk()
            ->assertJsonPath('data.summary.visits', 1)
            ->assertJsonPath('data.summary.downloads', 1)
            ->assertJsonPath('data.countries.0.country', 'Kenya')
            ->assertJsonPath('data.activity.data.0.type', 'visit');
    }
}
