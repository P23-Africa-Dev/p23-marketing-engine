<?php

namespace Tests\Feature\Crm;

use App\Models\Crm\CrmLead;
use App\Models\Crm\CrmReminder;
use App\Models\IcpProfile;
use App\Models\Lead;
use App\Models\SocialSignal;
use App\Models\User;
use App\Support\OrgContext;
use App\Support\Roles;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CrmApiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
    }

    private function user(string $role = Roles::ADMIN, string $name = 'Ada'): User
    {
        $user = User::factory()->create(['name' => $name]);
        $user->assignRole($role);

        return $user;
    }

    private function as(User $user): self
    {
        Sanctum::actingAs($user);

        return $this;
    }

    private function createLead(array $payload = []): array
    {
        return $this->postJson('/api/v1/crm/leads', array_merge([
            'name' => 'Adaeze Nwosu',
            'email' => 'Adaeze@LagosFintech.io',
            'phone' => '+234 801 234 5678',
            'company_name' => 'Lagos FinTech Group',
            'budget_amount' => 5000,
            'budget_currency' => 'usd',
        ], $payload))->assertCreated()->json('data.lead');
    }

    public function test_requires_authentication(): void
    {
        $this->getJson('/api/v1/crm/leads')->assertUnauthorized();
    }

    public function test_default_pipeline_and_six_stages_are_seeded_lazily(): void
    {
        $this->as($this->user());

        $this->getJson('/api/v1/crm/pipelines')->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonCount(1, 'data.items')
            ->assertJsonPath('data.items.0.is_default', true);

        $slugs = collect($this->getJson('/api/v1/crm/labels')->json('data.items'))->pluck('slug')->all();
        $this->assertSame(['new', 'contacted', 'qualified', 'proposal_sent', 'converted', 'lost'], $slugs);
    }

    public function test_create_list_show_and_envelope(): void
    {
        $this->as($this->user());
        $lead = $this->createLead(['contacts' => [['name' => 'Second Person', 'email' => 'two@lagosfintech.io']]]);

        $this->assertSame('adaeze@lagosfintech.io', $lead['email']);
        $this->assertSame('new', $lead['status']);
        $this->assertSame('USD', $lead['budget_currency']);
        $this->assertSame(5000.0, (float) $lead['budget_amount']);
        $this->assertSame('Second Person', $lead['contacts'][0]['name']);

        $this->getJson('/api/v1/crm/leads?search=fintech')->assertOk()
            ->assertJsonPath('data.pagination.total', 1)
            ->assertJsonPath('data.items.0.id', $lead['id']);

        // Search reaches secondary contacts.
        $this->getJson('/api/v1/crm/leads?search=two@lagos')->assertJsonPath('data.pagination.total', 1);
        $this->getJson('/api/v1/crm/leads?search=nobody')->assertJsonPath('data.pagination.total', 0);

        $this->getJson("/api/v1/crm/leads/{$lead['id']}")->assertOk()
            ->assertJsonPath('data.lead.name', 'Adaeze Nwosu')
            ->assertJsonStructure(['success', 'message', 'errors', 'data' => ['lead' => ['notes', 'activities', 'pipeline', 'creator']]]);
    }

    public function test_stage_move_logs_activity_and_stamps_conversion(): void
    {
        $this->as($this->user());
        $lead = $this->createLead();

        $this->patchJson("/api/v1/crm/leads/{$lead['id']}/native", ['status' => 'converted'])->assertOk()
            ->assertJsonPath('data.lead.status', 'converted');

        $model = CrmLead::query()->find($lead['id']);
        $this->assertNotNull($model->converted_at);
        $this->assertDatabaseHas('crm_lead_activities', ['crm_lead_id' => $lead['id'], 'type' => 'stage_change']);

        $this->patchJson("/api/v1/crm/leads/{$lead['id']}/native", ['status' => 'lost'])->assertOk();
        $model->refresh();
        $this->assertNull($model->converted_at);
        $this->assertNotNull($model->lost_at);
        $this->assertSame('eligible', $model->recovery_status);

        $this->patchJson("/api/v1/crm/leads/{$lead['id']}/native", ['status' => 'not_a_stage'])->assertStatus(422);
    }

    public function test_pipeline_summary_counts_by_stage(): void
    {
        $this->as($this->user());
        $this->createLead();
        $second = $this->createLead(['email' => 'b@example.com', 'phone' => null]);
        $this->patchJson("/api/v1/crm/leads/{$second['id']}/native", ['status' => 'qualified'])->assertOk();

        $stages = collect($this->getJson('/api/v1/crm/leads/pipeline')->assertOk()->json('data.stages'))->keyBy('status');
        $this->assertSame(1, $stages['new']['count']);
        $this->assertSame(1, $stages['qualified']['count']);
        $this->assertSame(2, $this->getJson('/api/v1/crm/leads/pipeline')->json('data.total'));
    }

    public function test_staff_only_see_their_own_leads_and_cannot_manage_settings(): void
    {
        $admin = $this->user(Roles::ADMIN, 'Admin');
        $staff = $this->user(Roles::STAFF, 'Staff');

        $this->as($admin);
        $adminLead = $this->createLead();

        $this->as($staff);
        $staffLead = $this->createLead(['name' => 'Staff Lead', 'email' => 'staff-lead@example.com', 'phone' => null]);
        $this->assertSame($staff->id, $staffLead['assigned_to_user_id']);

        $ids = collect($this->getJson('/api/v1/crm/leads')->json('data.items'))->pluck('id')->all();
        $this->assertSame([$staffLead['id']], $ids);
        $this->getJson("/api/v1/crm/leads/{$adminLead['id']}")->assertNotFound();
        $this->postJson('/api/v1/crm/pipelines', ['name' => 'Partners'])->assertForbidden();

        $this->as($admin);
        $this->assertCount(2, $this->getJson('/api/v1/crm/leads')->json('data.items'));
        $this->postJson('/api/v1/crm/pipelines', ['name' => 'Partners'])->assertCreated();
    }

    public function test_check_duplicate_matches_email_then_phone(): void
    {
        $this->as($this->user());
        $lead = $this->createLead();

        $this->getJson('/api/v1/crm/leads/check-duplicate?email=ADAEZE@lagosfintech.io')->assertOk()
            ->assertJsonPath('data.exists', true)
            ->assertJsonPath('data.match_field', 'email')
            ->assertJsonPath('data.lead.id', $lead['id']);

        $this->getJson('/api/v1/crm/leads/check-duplicate?phone=08012345678')
            ->assertJsonPath('data.exists', true)
            ->assertJsonPath('data.match_field', 'phone');

        $this->getJson('/api/v1/crm/leads/check-duplicate?email=new@example.com')
            ->assertJsonPath('data.exists', false);
    }

    public function test_bulk_update_moves_stage_for_many_leads(): void
    {
        $this->as($this->user());
        $a = $this->createLead();
        $b = $this->createLead(['email' => 'b@example.com', 'phone' => null]);

        $this->patchJson('/api/v1/crm/leads/bulk', ['lead_ids' => [$a['id'], $b['id']], 'status' => 'contacted'])
            ->assertOk()->assertJsonPath('data.updated_count', 2);

        $this->assertSame(2, CrmLead::query()->where('status', 'contacted')->count());
    }

    public function test_timeline_follow_up_creates_reminder_and_shows_on_automation_dashboard(): void
    {
        $this->as($this->user());
        $lead = $this->createLead();

        $this->postJson("/api/v1/crm/leads/{$lead['id']}/timeline", [
            'type' => 'follow_up', 'summary' => 'Send the proposal', 'due_at' => now()->subHour()->toIso8601String(),
        ])->assertCreated()->assertJsonPath('data.event.type', 'follow_up');

        $this->postJson("/api/v1/crm/leads/{$lead['id']}/notes", ['note' => 'Met at the expo'])->assertCreated();

        $items = $this->getJson("/api/v1/crm/leads/{$lead['id']}/timeline")->assertOk()->json('data.items');
        $this->assertContains('Met at the expo', array_column($items, 'summary'));

        $dashboard = $this->getJson('/api/v1/crm/automation/dashboard')->assertOk()->json('data');
        $this->assertSame(1, $dashboard['counts']['overdue_reminders']);
        $reminderId = $dashboard['reminders'][0]['id'];

        $this->postJson("/api/v1/crm/automation/reminders/{$reminderId}/complete")->assertOk();
        $this->assertNotNull(CrmReminder::query()->find($reminderId)->completed_at);
    }

    public function test_quote_request_marks_lead_hot_and_claim_assigns_owner(): void
    {
        $admin = $this->user();
        $rep = $this->user(Roles::STAFF, 'Rep');
        $this->as($admin);
        $lead = $this->createLead();

        $this->postJson("/api/v1/crm/leads/{$lead['id']}/activities", [
            'type' => 'email', 'title' => 'Asked for a quote',
        ])->assertCreated();

        $this->assertTrue(CrmLead::query()->find($lead['id'])->is_hot);
        $this->getJson('/api/v1/crm/automation/dashboard')->assertJsonPath('data.counts.hot_leads', 1);

        $this->postJson("/api/v1/crm/automation/hot-leads/{$lead['id']}/claim", ['owner_id' => $rep->id])
            ->assertOk()->assertJsonPath('data.owner_id', $rep->id);
    }

    public function test_automation_settings_round_trip_and_rbac(): void
    {
        $this->as($this->user());
        $this->getJson('/api/v1/crm/automation/settings')->assertOk()->assertJsonPath('data.inactivity_threshold_days', 7);
        $this->putJson('/api/v1/crm/automation/settings', ['inactivity_threshold_days' => 14, 'hot_triggers' => ['quote_requested' => false]])
            ->assertOk()
            ->assertJsonPath('data.inactivity_threshold_days', 14)
            ->assertJsonPath('data.hot_triggers.quote_requested', false)
            ->assertJsonPath('data.hot_triggers.meeting_requested', true);

        $this->as($this->user(Roles::STAFF, 'Staff'));
        $this->putJson('/api/v1/crm/automation/settings', ['inactivity_threshold_days' => 3])->assertForbidden();
    }

    public function test_analytics_dashboard_shape(): void
    {
        $this->as($this->user());
        $lead = $this->createLead();
        $this->patchJson("/api/v1/crm/leads/{$lead['id']}/native", ['status' => 'converted'])->assertOk();

        $data = $this->getJson('/api/v1/crm/analytics/dashboard?preset=30d')->assertOk()->json('data');
        $kpis = collect($data['kpis'])->keyBy('key');
        $this->assertSame(1, $kpis['total']['count']);
        $this->assertSame(1, $kpis['converted']['count']);
        $this->assertCount(6, $data['pipeline_distribution']);
        $this->assertArrayHasKey('completion_rate_pct', $data['automation_roi']);
        $this->assertSame(1, $data['rep_leaderboard'][0]['conversions']);

        $this->getJson('/api/v1/crm/leads/analytics')->assertOk()->assertJsonPath('data.total_leads', 1);
    }

    public function test_analytics_figures_open_the_same_leads_and_are_explained(): void
    {
        $rep = $this->user(Roles::STAFF, 'Rep');
        $this->as($this->user());
        foreach (['new', 'contacted', 'qualified', 'qualified', 'converted', 'lost'] as $i => $stage) {
            $lead = $this->createLead(['email' => "lead{$i}@example.com", 'name' => "Lead {$i}"] + ($i < 2 ? ['assigned_to_user_id' => $rep->id] : []));
            $this->patchJson("/api/v1/crm/leads/{$lead['id']}/native", ['status' => $stage])->assertOk();
        }

        $data = $this->getJson('/api/v1/crm/analytics/dashboard?preset=30d')->assertOk()->json('data');
        $range = ['created_from' => $data['range']['from'].' 00:00:00', 'created_to' => $data['range']['to'].' 23:59:59'];
        $total = fn (array $q) => $this->getJson('/api/v1/crm/leads?'.http_build_query($range + $q))->assertOk()->json('data.pagination.total');

        foreach ($data['funnel'] as $bar) {
            $this->assertSame($bar['count'], $total(['reached' => $bar['stage']]), "funnel {$bar['stage']}");
        }
        $this->assertSame([5, 4, 3, 1, 1], array_column($data['funnel'], 'count')); // new→converted; the lost lead is left out
        foreach ($data['pipeline_distribution'] as $slice) {
            $this->assertSame($slice['count'], $total(['status' => $slice['stage']]), "stage {$slice['stage']}");
        }
        foreach ($data['kpis'] as $kpi) {
            $this->assertSame($kpi['count'], $total(array_filter(['status' => $kpi['stage']])), "kpi {$kpi['key']}");
        }
        foreach ($data['source_breakdown'] as $source) {
            $this->assertSame($source['volume'], $total(['source' => $source['source']]), "source {$source['source']}");
        }
        $repRow = collect($data['rep_leaderboard'])->firstWhere('rep_id', $rep->id);
        $this->assertSame($repRow['assigned_leads'], $total(['assigned_to_user_id' => $rep->id]));

        $this->assertStringContainsString('more than 7 days', $data['definitions']['crmAnalytics.automation.inactive']['how']);
        $this->assertArrayHasKey('crmAnalytics.funnel', $data['definitions']);
        $this->assertSame(0, $total(['reached' => 'no-such-stage']));
    }

    public function test_import_preview_and_policies_with_fuzzy_stage_matching(): void
    {
        $this->as($this->user());
        $this->createLead();
        $pipeline = $this->getJson('/api/v1/crm/pipelines')->json('data.items.0.id');

        $rows = [
            ['name' => 'Existing', 'email' => 'adaeze@lagosfintech.io', 'status' => 'Qualified'],
            ['name' => 'Fresh Co', 'email' => 'fresh@example.com', 'status' => 'Proposal Sent', 'budget_amount' => '1,200'],
            ['name' => 'Broken', 'email' => 'not-an-email'],
            ['name' => 'Typo', 'status' => 'Qualifed'],
        ];

        $preview = $this->postJson('/api/v1/crm/leads/import/preview', ['pipeline_id' => $pipeline, 'rows' => $rows])
            ->assertOk()->json('data');
        $this->assertSame(1, $preview['duplicate_count']);
        $this->assertCount(2, $preview['error_rows']);
        $this->assertStringContainsString('Did you mean "Qualified"', implode(' ', $preview['error_rows'][1]['errors']));

        $result = $this->postJson('/api/v1/crm/leads/import', ['pipeline_id' => $pipeline, 'rows' => $rows, 'duplicate_policy' => 'skip'])
            ->assertOk()->json('data');
        $this->assertSame(1, $result['imported_count']);
        $this->assertSame(1, $result['skipped_count']);
        $this->assertSame('proposal_sent', CrmLead::query()->where('email', 'fresh@example.com')->value('status'));
        $this->assertSame(1200.0, (float) CrmLead::query()->where('email', 'fresh@example.com')->value('budget_amount'));

        $update = $this->postJson('/api/v1/crm/leads/import', ['pipeline_id' => $pipeline, 'rows' => [$rows[0]], 'duplicate_policy' => 'update'])
            ->assertOk()->json('data');
        $this->assertSame(1, $update['updated_count']);
        $this->assertSame('qualified', CrmLead::query()->where('email', 'adaeze@lagosfintech.io')->value('status'));
    }

    public function test_export_streams_csv_with_formula_guard(): void
    {
        $this->as($this->user());
        $this->createLead(['name' => '=HYPERLINK("x")']);

        $response = $this->get('/api/v1/crm/leads/export?format=csv')->assertOk();
        $csv = $response->streamedContent();

        $this->assertStringStartsWith("\xEF\xBB\xBF", $csv);
        $this->assertStringContainsString('"Lead ID",Name,Email', $csv);
        $this->assertStringContainsString("'=HYPERLINK", $csv);
    }

    public function test_label_delete_requires_force_and_reassigns(): void
    {
        $this->as($this->user());
        $lead = $this->createLead();
        $this->patchJson("/api/v1/crm/leads/{$lead['id']}/native", ['status' => 'contacted'])->assertOk();
        $labelId = collect($this->getJson('/api/v1/crm/labels')->json('data.items'))->firstWhere('slug', 'contacted')['id'];

        $this->postJson("/api/v1/crm/labels/{$labelId}/delete")->assertStatus(422);
        $this->postJson("/api/v1/crm/labels/{$labelId}/delete", ['force' => true])->assertOk()
            ->assertJsonPath('data.deleted_leads_count', 1)
            ->assertJsonPath('data.reassigned_to_label_slug', 'new');
        $this->assertSame('new', CrmLead::query()->find($lead['id'])->status);
    }

    public function test_duplicate_queue_lists_real_collisions_and_resolves_them(): void
    {
        $this->as($this->user());
        $this->getJson('/api/v1/crm/duplicates')->assertOk()->assertExactJson([
            'success' => true, 'message' => '', 'errors' => null, 'data' => [],
        ]);

        $original = $this->createLead(['name' => 'Adaeze Nwosu', 'email' => 'adaeze@lagosfintech.io', 'phone' => '+2348012345678']);
        $this->postJson("/api/v1/crm/leads/{$original['id']}/notes", ['note' => 'Original note'])->assertCreated();
        $byPhone = $this->createLead(['name' => 'Adaeze N.', 'email' => 'a.nwosu@lagosfintech.io', 'phone' => '0801 234 5678', 'position' => 'Operations Lead']);
        $byEmail = $this->createLead(['name' => 'Other', 'email' => 'other@example.com', 'phone' => null]);
        $twin = $this->createLead(['name' => 'Other Twin', 'email' => 'OTHER@example.com', 'phone' => null]);
        $this->postJson("/api/v1/crm/leads/{$byPhone['id']}/notes", ['note' => 'Incoming note'])->assertCreated();

        $reviews = collect($this->getJson('/api/v1/crm/duplicates')->assertOk()->json('data'));
        $this->assertCount(2, $reviews);
        $phoneReview = $reviews->firstWhere('match_field', 'phone');
        $emailReview = $reviews->firstWhere('match_field', 'email');
        $this->assertSame($original['id'], $phoneReview['existing_lead_id']);
        $this->assertSame('Adaeze N.', $phoneReview['candidate_lead']['name']);
        $this->assertStringContainsString('Exact phone number match', $phoneReview['match_reason']);
        $this->assertSame($byEmail['id'], $emailReview['existing_lead_id']);

        // Keep both: the pair is resolved and never comes back.
        $this->postJson("/api/v1/crm/duplicates/{$emailReview['id']}/keep-both")->assertOk()
            ->assertJsonPath('data.id', $twin['id']);

        // Merge: the newer lead folds into the existing one and is archived.
        $this->postJson("/api/v1/crm/duplicates/{$phoneReview['id']}/merge")->assertOk()
            ->assertJsonPath('data.id', $original['id'])
            ->assertJsonPath('data.position', 'Operations Lead');

        $this->assertSoftDeleted('crm_leads', ['id' => $byPhone['id']]);
        $this->assertSame(2, CrmLead::query()->find($original['id'])->notes()->count());
        $this->assertDatabaseHas('crm_lead_activities', ['crm_lead_id' => $original['id'], 'type' => 'merge']);
        $this->getJson('/api/v1/crm/duplicates')->assertOk()->assertJsonCount(0, 'data');
        $this->postJson("/api/v1/crm/duplicates/{$phoneReview['id']}/merge")->assertNotFound();
    }

    public function test_discovery_lead_saves_to_crm_and_dedupes_by_email(): void
    {
        $user = $this->user();
        $this->as($user);
        $org = OrgContext::workspace();

        $first = Lead::query()->create([
            'organization_id' => $org->id, 'name' => 'Kemi Adeyemi', 'source' => 'serper', 'score' => 86,
            'stage' => 'new', 'save_status' => 'draft',
            'meta' => ['entity_type' => 'person', 'title' => 'CFO', 'company' => 'Paystack', 'email' => 'kemi@paystack.com',
                'linkedin_url' => 'https://linkedin.com/in/kemi', 'icp_relevance_reason' => 'CFO at a fintech in Lagos'],
        ]);
        $twin = Lead::query()->create([
            'organization_id' => $org->id, 'name' => 'Kemi A.', 'stage' => 'new', 'save_status' => 'draft',
            'meta' => ['email' => 'KEMI@paystack.com', 'phone' => '+2348000000001'],
        ]);

        $result = $this->postJson('/api/v1/crm/leads/from-discovery', ['lead_ids' => [$first->id, $twin->id]])
            ->assertOk()->json('data');

        $this->assertCount(2, $result['synced']);
        $this->assertFalse($result['synced'][0]['crm_duplicate']);
        $this->assertTrue($result['synced'][1]['crm_duplicate']);
        $this->assertSame($result['synced'][0]['crm_lead_id'], $result['synced'][1]['crm_lead_id']);
        $this->assertSame(1, CrmLead::query()->count());

        $crm = CrmLead::query()->first();
        $this->assertSame('smart_lead', $crm->capture_method);
        $this->assertSame('Paystack', $crm->company_name);
        $this->assertTrue($crm->is_hot);
        $this->assertSame('+2348000000001', $crm->phone, 'gap-only merge fills the missing phone');

        // Already saved: no second CRM lead.
        $this->postJson('/api/v1/crm/leads/from-discovery', ['lead_ids' => [$first->id]])
            ->assertJsonPath('data.synced.0.already_synced', true);

        $this->getJson('/api/v1/metrics')->assertOk()->assertJsonPath('data.leads_in_crm', 2);
        $this->getJson('/api/v1/crm/discovery-pending')->assertOk()->assertJsonPath('data.total', 0);

        // Deleting the CRM lead puts the discovery result back in review.
        $this->deleteJson("/api/v1/crm/leads/{$crm->id}")->assertOk();
        $this->assertSame('draft', $first->fresh()->save_status);
    }

    public function test_social_signal_saves_to_crm(): void
    {
        $this->as($this->user());
        $org = OrgContext::workspace();
        $icp = IcpProfile::query()->create([
            'organization_id' => $org->id, 'name' => 'Fintech', 'is_active' => true,
            'config' => IcpProfile::defaultConfig(),
        ]);
        $signal = SocialSignal::query()->create([
            'organization_id' => $org->id, 'icp_profile_id' => $icp->id, 'content_hash' => md5('post'),
            'platform' => 'linkedin', 'source_label' => 'LinkedIn', 'source_icon' => 'linkedin', 'post_text' => 'We are looking for a payroll vendor in Lagos',
            'post_url' => 'https://www.linkedin.com/posts/tolu-123', 'profile_name' => 'Tolu Bakare',
            'company_name' => 'Kuda', 'persona' => 'Head of People', 'score' => 82, 'status' => 'new',
            'meta' => ['contact' => ['email' => 'tolu@kuda.com']],
        ]);

        $result = $this->postJson('/api/v1/crm/leads/from-social-signal', ['signal_ids' => [$signal->id]])
            ->assertOk()->json('data.synced.0');

        $crm = CrmLead::query()->findOrFail($result['crm_lead_id']);
        $this->assertSame('social_listening', $crm->capture_method);
        $this->assertSame('tolu@kuda.com', $crm->email);
        $this->assertSame($signal->id, $crm->social_signal_id);
        $this->assertSame('synced', $signal->fresh()->status);

        $this->getJson("/api/v1/social-listening/signals/{$signal->id}")->assertOk()
            ->assertJsonPath('data.native_crm_saved', true);
    }
}
