<?php

namespace Tests\Feature\Legacy;

use App\Legacy\BridgeSignature;
use App\Legacy\Sync\LegacySyncService;
use App\Models\Legacy\LegacyBrnSubmission;
use App\Models\Legacy\LegacyConsultationApplication;
use App\Models\Legacy\LegacyContactSubmission;
use App\Models\Legacy\LegacyEvent;
use App\Models\Legacy\LegacySeat;
use App\Models\Legacy\LegacySyncState;
use App\Models\User;
use App\Support\Roles;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as ClientRequest;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class LegacySyncTest extends TestCase
{
    use RefreshDatabase;

    private const SECRET = 'shared-test-secret';

    private const BASE = 'https://old.test';

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'legacy.enabled' => true,
            'legacy.secret' => self::SECRET,
            'legacy.base_url' => self::BASE,
        ]);
    }

    /**
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function contactRow(int $id, array $overrides = []): array
    {
        return array_merge([
            'id' => $id,
            'name' => 'Ada Obi',
            'company_name' => 'Agro Ltd',
            'email' => "ada{$id}@example.test",
            'services' => '["Market Entry"]',
            'project_details' => '{"industry":"Agritech"}',
            'budget_range' => '12000',
            'status' => 'submitted',
            'keystroke_count' => '',          // bad int → null
            'submitted_at' => '0000-00-00 00:00:00', // invalid → null
            'unknown_new_column' => 'kept in payload only',
            'created_at' => '2026-12-01 10:00:00',
            'updated_at' => '2026-12-01 10:00:00',
        ], $overrides);
    }

    /**
     * @param  list<array<string, mixed>>  $changes
     */
    private function postWebhook(array $changes, string $secret = self::SECRET)
    {
        $body = json_encode(['changes' => $changes]);
        $headers = BridgeSignature::headers($secret, 'POST', '/api/v1/legacy/webhooks/ingest', $body);

        return $this->call('POST', '/api/v1/legacy/webhooks/ingest', [], [], [], $this->transformHeadersToServerVars($headers + [
            'Content-Type' => 'application/json',
            'Accept' => 'application/json',
        ]), $body);
    }

    public function test_webhook_rejects_bad_signature_and_disabled_bridge(): void
    {
        $this->postWebhook([], 'wrong-secret')->assertStatus(401);

        config(['legacy.enabled' => false]);
        $this->postWebhook([])->assertStatus(503);
    }

    public function test_webhook_upserts_with_type_coercion_and_payload(): void
    {
        $this->postWebhook([
            ['event_id' => 'e1', 'resource' => 'contact_submissions', 'id' => 7, 'action' => 'upsert', 'data' => $this->contactRow(7)],
        ])->assertOk()->assertJson(['ok' => true, 'applied' => 1]);

        $contact = LegacyContactSubmission::where('legacy_id', 7)->firstOrFail();

        $this->assertSame('ada7@example.test', $contact->email);
        $this->assertSame(['Market Entry'], $contact->services);
        $this->assertSame('Agritech', $contact->project_details['industry']);
        $this->assertSame(12000, (int) $contact->budget_range);
        $this->assertNull($contact->keystroke_count);
        $this->assertNull($contact->submitted_at);
        $this->assertSame('kept in payload only', $contact->payload['unknown_new_column']);
        $this->assertSame('2026-12-01 10:00:00', $contact->legacy_created_at->format('Y-m-d H:i:s'));
        $this->assertNotNull(LegacySyncState::where('resource', 'contact_submissions')->value('last_webhook_at'));
    }

    public function test_older_data_never_overwrites_newer_data(): void
    {
        $this->postWebhook([['resource' => 'contact_submissions', 'id' => 7, 'action' => 'upsert',
            'data' => $this->contactRow(7, ['name' => 'New', 'updated_at' => '2026-12-02 10:00:00'])]])->assertOk();

        $this->postWebhook([['resource' => 'contact_submissions', 'id' => 7, 'action' => 'upsert',
            'data' => $this->contactRow(7, ['name' => 'Old', 'updated_at' => '2026-12-01 10:00:00'])]])
            ->assertOk()->assertJson(['stale' => 1]);

        $this->assertSame('New', LegacyContactSubmission::where('legacy_id', 7)->value('name'));
    }

    public function test_files_and_translations_are_mapped(): void
    {
        $this->postWebhook([['resource' => 'events', 'id' => 3, 'action' => 'upsert', 'data' => [
            'id' => 3, 'title' => 'Lagos Summit', 'slug' => 'lagos-summit', 'description' => '<p>Hi</p>',
            'image' => 'events/a.jpg', 'event_date' => '2026-12-20', 'event_time' => '10:00:00',
            'booking_fields' => '["name","email"]', 'visibility' => 'public', 'display' => 'open_to_all',
            '_files' => ['image' => 'https://old.test/storage/events/a.jpg'],
            '_translations' => ['fr' => ['title' => 'Sommet de Lagos']],
            'created_at' => '2026-12-01 10:00:00', 'updated_at' => '2026-12-01 10:00:00',
        ]]])->assertOk();

        $event = LegacyEvent::where('legacy_id', 3)->firstOrFail();
        $this->assertSame('https://old.test/storage/events/a.jpg', $event->image_url);
        $this->assertSame('Sommet de Lagos', $event->translations['fr']['title']);
        $this->assertSame(['name', 'email'], $event->booking_fields);
        $this->assertSame('2026-12-20', $event->event_date->format('Y-m-d'));
    }

    public function test_delete_soft_deletes_and_cascades_children(): void
    {
        $this->postWebhook([
            ['resource' => 'events', 'id' => 3, 'action' => 'upsert', 'data' => ['id' => 3, 'title' => 'E', 'updated_at' => '2026-12-01 10:00:00']],
            ['resource' => 'seats', 'id' => 11, 'action' => 'upsert', 'data' => ['id' => 11, 'event_id' => 3, 'email' => 'x@y.z', 'updated_at' => '2026-12-01 10:00:00']],
        ])->assertOk();

        $this->assertSame(1, LegacyEvent::find(LegacyEvent::where('legacy_id', 3)->value('id'))->seats()->count());

        $this->postWebhook([['resource' => 'events', 'id' => 3, 'action' => 'delete', 'data' => null]])
            ->assertOk()->assertJson(['deleted' => 1]);

        $this->assertSame(0, LegacyEvent::count());
        $this->assertSame(0, LegacySeat::count());
        $this->assertSame(1, LegacySeat::withTrashed()->count());

        // Re-created upstream (or restored) → comes back.
        $this->postWebhook([['resource' => 'events', 'id' => 3, 'action' => 'upsert',
            'data' => ['id' => 3, 'title' => 'E again', 'updated_at' => '2026-12-03 10:00:00']]])->assertOk();
        $this->assertSame('E again', LegacyEvent::where('legacy_id', 3)->value('title'));
    }

    public function test_unknown_resources_are_ignored(): void
    {
        $this->postWebhook([['resource' => 'users', 'id' => 1, 'action' => 'upsert', 'data' => ['id' => 1]]])
            ->assertOk()->assertJson(['ignored' => 1]);
    }

    public function test_backfill_pages_through_records_and_sets_watermark(): void
    {
        Http::fake([
            self::BASE.'/api/bridge/v1/records/brn_submissions?after_id=0*' => Http::response([
                'data' => [['id' => 1, 'email' => 'a@x.test', 'status' => 'pending', 'updated_at' => '2026-12-01 10:00:00']],
                'next_after_id' => 1, 'has_more' => true, 'server_time' => '2026-12-08 12:00:00',
            ]),
            self::BASE.'/api/bridge/v1/records/brn_submissions?after_id=1*' => Http::response([
                'data' => [['id' => 2, 'email' => 'b@x.test', 'status' => 'approved', 'tier' => 'gold', 'updated_at' => '2026-12-01 10:00:00']],
                'next_after_id' => null, 'has_more' => false, 'server_time' => '2026-12-08 12:00:05',
            ]),
        ]);

        $this->artisan('legacy:backfill', ['resource' => ['brn_submissions']])->assertSuccessful();

        $this->assertSame(2, LegacyBrnSubmission::count());
        $this->assertSame('gold', LegacyBrnSubmission::where('legacy_id', 2)->value('tier'));
        $this->assertSame('2026-12-08 12:00:00', LegacySyncState::where('resource', 'brn_submissions')->value('watermark'));

        Http::assertSent(function (ClientRequest $request) {
            $parts = parse_url($request->url());
            $path = $parts['path'].(isset($parts['query']) ? '?'.$parts['query'] : '');

            return BridgeSignature::verify(
                self::SECRET,
                $request->header(BridgeSignature::TIMESTAMP_HEADER)[0] ?? null,
                $request->header(BridgeSignature::SIGNATURE_HEADER)[0] ?? null,
                'GET', $path, '', 300,
            );
        });
    }

    public function test_reconcile_applies_changes_and_deletions_since_watermark_with_overlap(): void
    {
        LegacySyncState::for('consultation_applications')->update(['watermark' => '2026-12-08 12:00:00']);
        LegacyConsultationApplication::create(['legacy_id' => 9, 'name' => 'Gone']);

        Http::fake([
            self::BASE.'/api/bridge/v1/changes/consultation_applications*' => Http::response([
                'data' => [['id' => 5, 'name' => 'Kemi', 'status' => 'paid', 'updated_at' => '2026-12-08 12:03:00']],
                'deleted' => [9],
                'next_cursor' => null, 'has_more' => false, 'server_time' => '2026-12-08 12:10:00',
            ]),
        ]);

        $result = app(LegacySyncService::class)->reconcile('consultation_applications');

        $this->assertSame(['written' => 1, 'deleted' => 1, 'backfilled' => false], $result);
        $this->assertSame('2026-12-08 12:10:00', LegacySyncState::where('resource', 'consultation_applications')->value('watermark'));
        Http::assertSent(fn (ClientRequest $r) => str_contains(urldecode($r->url()), 'since=2026-12-08 11:55:00'));
    }

    public function test_prune_missing_soft_deletes_rows_absent_upstream(): void
    {
        LegacyContactSubmission::create(['legacy_id' => 1]);
        LegacyContactSubmission::create(['legacy_id' => 2]);

        Http::fake([self::BASE.'/api/bridge/v1/ids/contact_submissions' => Http::response(['data' => [1], 'server_time' => 'x'])]);

        $this->assertSame(1, app(LegacySyncService::class)->pruneMissing('contact_submissions'));
        $this->assertSame([1], LegacyContactSubmission::pluck('legacy_id')->all());
    }

    public function test_a_resource_the_website_does_not_offer_yet_is_not_a_sync_issue(): void
    {
        LegacySyncState::for('quiz_drafts')->update(['last_error' => 'Unknown resource.', 'last_error_at' => now()]);
        Http::fake([
            self::BASE.'/api/bridge/v1/records/quiz_drafts*' => Http::response(['message' => 'Unknown resource.'], 404),
            self::BASE.'/api/bridge/v1/records/blogs*' => Http::response(['message' => 'Not found.'], 404),
        ]);

        $this->artisan('legacy:reconcile', ['resource' => ['quiz_drafts']])
            ->expectsOutputToContain('not on the website yet')
            ->assertSuccessful();
        $this->assertNull(LegacySyncState::where('resource', 'quiz_drafts')->value('last_error'));

        // Any other 404 (wrong URL, …) is still an issue.
        $this->artisan('legacy:reconcile', ['resource' => ['blogs']])->assertFailed();
        $this->assertSame('Not found.', LegacySyncState::where('resource', 'blogs')->value('last_error'));
    }

    public function test_reconcile_records_errors_when_old_site_is_down(): void
    {
        LegacySyncState::for('blogs')->update(['watermark' => '2026-12-08 12:00:00']);
        Http::fake([self::BASE.'/*' => Http::response(['message' => 'boom'], 500)]);

        $this->artisan('legacy:reconcile', ['resource' => ['blogs']])->assertFailed();

        $this->assertSame('boom', LegacySyncState::where('resource', 'blogs')->value('last_error'));
    }

    public function test_sync_status_requires_auth_and_reports_resources(): void
    {
        $this->getJson('/api/v1/legacy/sync-status')->assertUnauthorized();

        $this->seed(RoleSeeder::class);
        $user = User::factory()->create();
        $user->assignRole(Roles::STAFF);
        LegacyContactSubmission::create(['legacy_id' => 1]);
        LegacySyncState::for('contact_submissions')->update(['last_webhook_at' => now()]);

        $this->actingAs($user, 'sanctum')->getJson('/api/v1/legacy/sync-status')
            ->assertOk()
            ->assertJsonPath('data.enabled', true)
            ->assertJsonPath('data.has_errors', false)
            ->assertJsonCount(22, 'data.resources')
            ->assertJsonFragment(['resource' => 'contact_submissions', 'records' => 1]);
    }
}
