<?php

namespace Tests\Feature\Legacy;

use App\Models\Legacy\LegacyBrnSubmission;
use App\Models\Legacy\LegacyContactSubmission;
use App\Models\User;
use App\Support\Roles;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as ClientRequest;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class ContactAndBrnApiTest extends TestCase
{
    use RefreshDatabase;

    private const BASE = 'https://old.test';

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);

        config([
            'legacy.enabled' => true,
            'legacy.secret' => 'secret',
            'legacy.base_url' => self::BASE,
        ]);
    }

    private function user(string $role): User
    {
        $user = User::factory()->create(['email' => "{$role}@p23africa.com", 'name' => ucfirst($role)]);
        $user->assignRole($role);

        return $user;
    }

    private function contact(int $legacyId, array $attributes = []): LegacyContactSubmission
    {
        return LegacyContactSubmission::create(array_merge([
            'legacy_id' => $legacyId,
            'name' => "Contact {$legacyId}",
            'email' => "c{$legacyId}@example.test",
            'company_name' => 'Agro Ltd',
            'status' => 'submitted',
            'services' => ['Market Entry'],
            'message' => 'Hello',
            'legacy_created_at' => now()->subDays($legacyId),
        ], $attributes));
    }

    private function brn(int $legacyId, array $attributes = []): LegacyBrnSubmission
    {
        return LegacyBrnSubmission::create(array_merge([
            'legacy_id' => $legacyId,
            'full_name' => "Founder {$legacyId}",
            'email' => "f{$legacyId}@example.test",
            'company_name' => 'Noel Co',
            'status' => 'pending',
            'legacy_created_at' => now()->subDays($legacyId),
        ], $attributes));
    }

    // ---- Access -------------------------------------------------------------

    public function test_staff_cannot_access_contacts_or_brn(): void
    {
        $staff = $this->user(Roles::STAFF);

        $this->actingAs($staff, 'sanctum')->getJson('/api/v1/legacy/contacts')->assertForbidden()->assertJsonPath('code', 'forbidden');
        $this->actingAs($staff, 'sanctum')->getJson('/api/v1/legacy/brn')->assertForbidden();
    }

    public function test_supervisor_can_read_contacts_but_not_delete(): void
    {
        $this->contact(1);
        $supervisor = $this->user(Roles::SUPERVISOR);

        $this->actingAs($supervisor, 'sanctum')->getJson('/api/v1/legacy/contacts')->assertOk();
        $this->actingAs($supervisor, 'sanctum')->deleteJson('/api/v1/legacy/contacts/1')->assertForbidden();
    }

    // ---- Contacts -----------------------------------------------------------

    public function test_contacts_list_filters_search_and_paginates(): void
    {
        $this->contact(1, ['name' => 'Ada Obi']);
        $this->contact(2, ['status' => 'draft']);
        $this->contact(3, ['services' => ['Distributor Development']]);
        $this->contact(4, ['legacy_created_at' => now()->subYear()]);
        $admin = $this->user(Roles::ADMIN);

        $this->actingAs($admin, 'sanctum')->getJson('/api/v1/legacy/contacts?per_page=2')
            ->assertOk()
            ->assertJsonPath('meta.total', 4)
            ->assertJsonPath('meta.per_page', 2)
            ->assertJsonPath('data.0.id', 1) // newest first
            ->assertJsonMissingPath('data.0.project_details'); // detail-only field

        $this->actingAs($admin, 'sanctum')->getJson('/api/v1/legacy/contacts?status=draft')
            ->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.id', 2);

        $this->actingAs($admin, 'sanctum')->getJson('/api/v1/legacy/contacts?search=ada')
            ->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.name', 'Ada Obi');

        $this->actingAs($admin, 'sanctum')->getJson('/api/v1/legacy/contacts?service=Distributor%20Development')
            ->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.id', 3);

        $this->actingAs($admin, 'sanctum')->getJson('/api/v1/legacy/contacts?date_from='.now()->subMonth()->toDateString())
            ->assertJsonPath('meta.total', 3);

        $this->actingAs($admin, 'sanctum')->getJson('/api/v1/legacy/contacts?status=bogus')->assertStatus(422);
    }

    public function test_contact_detail_and_stats(): void
    {
        $this->contact(5, ['project_details' => ['industry' => 'Agritech'], 'phone' => '123']);
        $this->contact(6, ['status' => 'draft', 'services' => ['Funding']]);
        $admin = $this->user(Roles::ADMIN);

        $this->actingAs($admin, 'sanctum')->getJson('/api/v1/legacy/contacts/5')
            ->assertOk()
            ->assertJsonPath('data.id', 5)
            ->assertJsonPath('data.project_details.industry', 'Agritech')
            ->assertJsonPath('data.completion_percentage', 100);

        $this->actingAs($admin, 'sanctum')->getJson('/api/v1/legacy/contacts/999')->assertNotFound();

        $this->actingAs($admin, 'sanctum')->getJson('/api/v1/legacy/contacts/stats')
            ->assertOk()
            ->assertJsonPath('data.total_contacts', 2)
            ->assertJsonPath('data.total_drafts', 1)
            ->assertJsonPath('data.services', ['Funding', 'Market Entry']);
    }

    public function test_contact_export_streams_csv_with_old_columns(): void
    {
        $this->contact(1, ['name' => 'Ada, "the" founder', 'budget_range' => 12000]);
        $admin = $this->user(Roles::ADMIN);

        $response = $this->actingAs($admin, 'sanctum')->get('/api/v1/legacy/contacts/export?status=submitted');

        $response->assertOk()->assertHeader('content-type', 'text/csv; charset=UTF-8');
        $csv = $response->streamedContent();
        $this->assertStringContainsString('ID,Name,"Company Name",Email', $csv);
        $this->assertStringContainsString('"Ada, ""the"" founder"', $csv);
        $this->assertStringContainsString('"$12,000"', $csv);
    }

    public function test_admin_delete_goes_through_bridge_as_the_user_and_updates_mirror(): void
    {
        $this->contact(1);
        Http::fake([self::BASE.'/api/bridge/v1/contacts/1' => Http::response(['deleted' => [1]])]);
        $admin = $this->user(Roles::ADMIN);

        $this->actingAs($admin, 'sanctum')->deleteJson('/api/v1/legacy/contacts/1')->assertOk();

        $this->assertSame(0, LegacyContactSubmission::count());
        Http::assertSent(fn (ClientRequest $r) => $r->method() === 'DELETE'
            && json_decode($r->header('X-Acting-User')[0], true)['email'] === 'admin@p23africa.com');
    }

    public function test_bulk_delete_only_removes_what_the_old_site_deleted(): void
    {
        $this->contact(1);
        $this->contact(2);
        $this->contact(3);
        Http::fake([self::BASE.'/api/bridge/v1/contacts/bulk-delete' => Http::response(['deleted' => [1, 2]])]);

        $this->actingAs($this->user(Roles::ADMIN), 'sanctum')
            ->postJson('/api/v1/legacy/contacts/bulk-delete', ['ids' => [1, 2, 3]])
            ->assertOk()
            ->assertJsonPath('data.deleted', [1, 2]);

        $this->assertSame([3], LegacyContactSubmission::pluck('legacy_id')->all());
        Http::assertSent(fn (ClientRequest $r) => $r['ids'] === [1, 2, 3]);
    }

    public function test_bridge_failure_returns_502_and_changes_nothing(): void
    {
        $this->contact(1);
        Http::fake([self::BASE.'/*' => Http::response(['message' => 'Server error'], 500)]);

        $this->actingAs($this->user(Roles::ADMIN), 'sanctum')->deleteJson('/api/v1/legacy/contacts/1')
            ->assertStatus(502)
            ->assertJsonPath('code', 'legacy_bridge_error');

        $this->assertSame(1, LegacyContactSubmission::count());
    }

    public function test_bridge_not_configured_returns_503(): void
    {
        $this->contact(1);
        config(['legacy.enabled' => false]);

        $this->actingAs($this->user(Roles::ADMIN), 'sanctum')->deleteJson('/api/v1/legacy/contacts/1')->assertStatus(503);
    }

    // ---- BRN ----------------------------------------------------------------

    public function test_brn_list_filters_and_stats(): void
    {
        $this->brn(1);
        $this->brn(2, ['status' => null]);
        $this->brn(3, ['status' => 'approved', 'tier' => 'gold']);
        $this->brn(4, ['status' => 'declined', 'company_name' => 'Zebra Ltd']);
        $supervisor = $this->user(Roles::SUPERVISOR);

        $this->actingAs($supervisor, 'sanctum')->getJson('/api/v1/legacy/brn?status=pending')
            ->assertOk()->assertJsonPath('meta.total', 2);

        $this->actingAs($supervisor, 'sanctum')->getJson('/api/v1/legacy/brn?search=zebra')
            ->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.id', 4);

        $this->actingAs($supervisor, 'sanctum')->getJson('/api/v1/legacy/brn/3')
            ->assertJsonPath('data.tier_display', 'Gold Member');

        $this->actingAs($supervisor, 'sanctum')->getJson('/api/v1/legacy/brn/stats')
            ->assertJsonPath('data.total', 4)
            ->assertJsonPath('data.pending', 2)
            ->assertJsonPath('data.by_tier.gold', 1);
    }

    public function test_brn_approve_runs_on_old_site_and_mirrors_result(): void
    {
        $this->brn(7);
        Http::fake([self::BASE.'/api/bridge/v1/brn/7/approve' => Http::response([
            'data' => ['id' => 7, 'full_name' => 'Founder 7', 'email' => 'f7@example.test', 'status' => 'approved', 'tier' => 'platinum', 'updated_at' => now()->format('Y-m-d H:i:s')],
            'email_sent' => true,
        ])]);

        $this->actingAs($this->user(Roles::SUPERVISOR), 'sanctum')
            ->postJson('/api/v1/legacy/brn/7/approve', ['tier' => 'platinum'])
            ->assertOk()
            ->assertJsonPath('email_sent', true)
            ->assertJsonPath('data.status', 'approved')
            ->assertJsonPath('data.tier', 'platinum')
            ->assertJsonPath('message', 'Approved as Platinum member. Email sent.');

        $this->assertSame('platinum', LegacyBrnSubmission::where('legacy_id', 7)->value('tier'));
        Http::assertSent(fn (ClientRequest $r) => $r['tier'] === 'platinum');
    }

    public function test_brn_approve_validates_tier_before_calling_bridge(): void
    {
        $this->brn(7);
        Http::fake();

        $this->actingAs($this->user(Roles::ADMIN), 'sanctum')
            ->postJson('/api/v1/legacy/brn/7/approve', ['tier' => 'diamond'])
            ->assertStatus(422)->assertJsonValidationErrors('tier');

        Http::assertNothingSent();
    }

    public function test_brn_decline_reports_email_failure(): void
    {
        $this->brn(8);
        Http::fake([self::BASE.'/api/bridge/v1/brn/8/decline' => Http::response([
            'data' => ['id' => 8, 'status' => 'declined', 'updated_at' => now()->format('Y-m-d H:i:s')],
            'email_sent' => false,
        ])]);

        $this->actingAs($this->user(Roles::ADMIN), 'sanctum')->postJson('/api/v1/legacy/brn/8/decline')
            ->assertOk()
            ->assertJsonPath('email_sent', false)
            ->assertJsonPath('data.status', 'declined');
    }

    public function test_brn_delete(): void
    {
        $this->brn(9);
        Http::fake([self::BASE.'/api/bridge/v1/brn/9' => Http::response(['deleted' => [9]])]);

        $this->actingAs($this->user(Roles::SUPERVISOR), 'sanctum')->deleteJson('/api/v1/legacy/brn/9')->assertOk();

        $this->assertSame(0, LegacyBrnSubmission::count());
    }
}
