<?php

namespace Tests\Feature\Legacy;

use App\Legacy\BridgeSignature;
use App\Models\Crm\CrmLead;
use App\Models\Customers\Customer;
use App\Models\Customers\LegacyLink;
use App\Models\Legacy\LegacyQuizSubmission;
use App\Models\Legacy\LegacySyncState;
use App\Services\Analytics\LeadVisitMatcher;
use App\Services\Customers\LegacyIntakeService;
use App\Support\Roles;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Tests\Feature\Customers\CustomersTestCase;

/**
 * The website's finished readiness assessments (resource "quiz_submissions"):
 * webhook sync into the mirror, intake into the CRM, link to the visit, API.
 */
class QuizSubmissionSyncTest extends CustomersTestCase
{
    private const SECRET = 'shared-test-secret';

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();

        config([
            'legacy.enabled' => true,
            'legacy.secret' => self::SECRET,
            'legacy.base_url' => 'https://old.test',
        ]);
    }

    /**
     * A row exactly as the website's bridge sends it (raw columns, JSON as stored).
     *
     * @param  array<string, mixed>  $overrides
     * @return array<string, mixed>
     */
    private function quizRow(int $id, array $overrides = []): array
    {
        return array_merge([
            'id' => $id,
            'draft_key' => '9b1c3c56-1f7e-4d0b-9a55-2f3b8c6c1a01',
            'full_name' => 'Kwame Boateng',
            'email' => 'kwame@goldcoastfoods.com',
            'phone' => '+233 24 555 0101',
            'company_name' => 'Gold Coast Foods',
            'website' => 'https://goldcoastfoods.com',
            'role' => 'Founder',
            'industry' => 'Food & Beverage',
            'target_markets' => '["Nigeria","Kenya","South Africa","Egypt"]',
            'expansion_plans' => 'Launch distribution in Lagos next year.',
            'answers' => '{"q1_1":3,"q1_2":2,"q2_1":2,"q2_2":2,"q3_1":1,"q3_2":2,"q4_1":2,"q4_2":2,"q5_1":3,"q5_2":2,"q6_1":2,"q6_2":2,"q7_1":2,"q7_2":1}',
            'cat5_na' => 0,
            'total_score' => 28,
            'max_score' => 42,
            'percentage' => 67,
            'tier_id' => 'tier3',
            'tier_name' => 'Almost Market-Ready',
            'biggest_risk_category' => 'Competitive position (3/6)',
            'category_scores' => '[{"id":3,"title":"Competitive position","score":3,"band":"amber","headline":"Some gaps","nextStep":"Map competitors"}]',
            'locale' => 'en',
            'ip_address' => '41.66.1.2',
            'user_agent' => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
            'visitor_id' => 'v_abc123',
            'visit_session_id' => 'vs_xyz789',
            'created_at' => '2026-11-20 10:00:00',
            'updated_at' => '2026-11-20 10:00:00',
        ], $overrides);
    }

    /**
     * @param  list<array<string, mixed>>  $changes
     */
    private function postWebhook(array $changes)
    {
        $body = json_encode(['changes' => $changes]);
        $headers = BridgeSignature::headers(self::SECRET, 'POST', '/api/v1/legacy/webhooks/ingest', $body);

        return $this->call('POST', '/api/v1/legacy/webhooks/ingest', [], [], [], $this->transformHeadersToServerVars($headers + [
            'Content-Type' => 'application/json',
            'Accept' => 'application/json',
        ]), $body);
    }

    private function push(int $id, array $overrides = []): void
    {
        $this->postWebhook([
            ['event_id' => 'q'.$id.uniqid(), 'resource' => 'quiz_submissions', 'id' => $id, 'action' => 'upsert', 'data' => $this->quizRow($id, $overrides)],
        ])->assertOk()->assertJson(['ignored' => 0]);
    }

    // ---- sync mapping ---------------------------------------------------------

    public function test_webhook_mirrors_a_quiz_submission_with_typed_columns(): void
    {
        $this->postWebhook([
            ['event_id' => 'e1', 'resource' => 'quiz_submissions', 'id' => 5, 'action' => 'upsert', 'data' => $this->quizRow(5)],
        ])->assertOk()->assertJson(['ok' => true, 'applied' => 1, 'ignored' => 0]);

        $q = LegacyQuizSubmission::query()->where('legacy_id', 5)->firstOrFail();

        $this->assertSame('Kwame Boateng', $q->full_name);
        $this->assertSame('kwame@goldcoastfoods.com', $q->email);
        $this->assertSame(['Nigeria', 'Kenya', 'South Africa', 'Egypt'], $q->target_markets);
        $this->assertSame(3, $q->answers['q1_1']);
        $this->assertFalse($q->cat5_na);
        $this->assertSame(28, $q->total_score);
        $this->assertSame(42, $q->max_score);
        $this->assertSame(67, $q->percentage);
        $this->assertSame('tier3', $q->tier_id);
        $this->assertSame('Almost Market-Ready', $q->tier_name);
        $this->assertSame('Competitive position (3/6)', $q->biggest_risk_category);
        $this->assertSame('Competitive position', $q->category_scores[0]['title']);
        $this->assertSame('v_abc123', $q->visitor_id);
        $this->assertSame('vs_xyz789', $q->visit_session_id);
        $this->assertSame('9b1c3c56-1f7e-4d0b-9a55-2f3b8c6c1a01', $q->draft_key);
        $this->assertSame('2026-11-20 10:00:00', $q->legacy_created_at->format('Y-m-d H:i:s'));
        $this->assertSame('Gold Coast Foods', $q->payload['company_name']);
        $this->assertNotNull(LegacySyncState::where('resource', 'quiz_submissions')->value('last_webhook_at'));
    }

    public function test_category_five_not_applicable_scores_out_of_36(): void
    {
        $this->push(6, ['cat5_na' => true, 'total_score' => 30, 'max_score' => 36, 'percentage' => 83, 'tier_id' => 'tier4', 'tier_name' => 'Ready to Execute']);

        $q = LegacyQuizSubmission::query()->where('legacy_id', 6)->firstOrFail();
        $this->assertTrue($q->cat5_na);
        $this->assertSame('30/36 (83%)', $q->scoreLabel());
    }

    public function test_updates_apply_and_deletes_soft_delete(): void
    {
        $this->push(7);
        $this->push(7, ['company_name' => 'Gold Coast Foods Ltd', 'updated_at' => '2026-11-21 09:00:00']);
        $this->assertSame('Gold Coast Foods Ltd', LegacyQuizSubmission::query()->where('legacy_id', 7)->value('company_name'));

        $this->postWebhook([['resource' => 'quiz_submissions', 'id' => 7, 'action' => 'delete']])
            ->assertOk()->assertJson(['deleted' => 1]);

        $this->assertSame(0, LegacyQuizSubmission::query()->count());
        $this->assertSame(1, LegacyQuizSubmission::withTrashed()->count());
    }

    // ---- intake: CRM lead + contact -----------------------------------------

    public function test_assessment_becomes_a_crm_lead_with_score_tier_and_risk(): void
    {
        $this->push(8);

        $lead = CrmLead::query()->sole();
        $this->assertSame('Kwame Boateng', $lead->name);
        $this->assertSame('kwame@goldcoastfoods.com', $lead->email);
        $this->assertSame('Gold Coast Foods', $lead->company_name);
        $this->assertSame('Founder', $lead->position);
        $this->assertSame('website', $lead->source);
        $this->assertSame('quiz_form', $lead->capture_method);
        $this->assertSame('website_assessment', $lead->origin);
        $this->assertSame('b2b_market_entry', $lead->engine);
        $this->assertSame('high', $lead->priority);
        $this->assertFalse((bool) $lead->is_hot);
        $this->assertSame('Nigeria, Kenya, South Africa', $lead->location);
        $this->assertSame('2026-11-20 10:00:00', $lead->acquired_at->format('Y-m-d H:i:s'));

        $assessment = $lead->meta['readiness_assessment'];
        $this->assertSame(28, $assessment['total_score']);
        $this->assertSame(42, $assessment['max_score']);
        $this->assertSame(67, $assessment['percentage']);
        $this->assertSame('Almost Market-Ready', $assessment['tier_name']);
        $this->assertSame('Competitive position (3/6)', $assessment['biggest_risk_category']);
        $this->assertSame(['resource' => 'quiz_submissions', 'id' => 8], $lead->meta['legacy']);
        $this->assertArrayNotHasKey('ip_address', $lead->meta);
        $this->assertStringContainsString('28/42 (67%)', $lead->summary);

        $activity = $lead->activities()->where('type', 'enquiry')->sole();
        $this->assertSame('Readiness assessment completed', $activity->title);
        $this->assertSame('Score 28/42 (67%) · Almost Market-Ready · Biggest risk: Competitive position (3/6)', $activity->description);

        $link = LegacyLink::query()->where('legacy_resource', 'quiz_submissions')->sole();
        $this->assertSame('created', $link->outcome);
        $this->assertSame($lead->id, $link->crm_lead_id);

        // Re-delivery of the same assessment changes nothing.
        $this->push(8, ['updated_at' => '2026-11-21 10:00:00']);
        $this->assertSame(1, CrmLead::query()->count());
        $this->assertSame(1, $lead->activities()->count());
    }

    public function test_tier_sets_priority_and_top_tier_is_hot(): void
    {
        $this->push(9, ['email' => 'low@one.com', 'phone' => null, 'tier_id' => 'tier1', 'tier_name' => 'Early Exploration', 'percentage' => 20]);
        $this->push(10, ['email' => 'mid@two.com', 'phone' => null, 'tier_id' => 'tier2', 'tier_name' => 'Building Momentum', 'percentage' => 50]);
        $this->push(11, ['email' => 'top@three.com', 'phone' => null, 'tier_id' => 'tier4', 'tier_name' => 'Ready to Execute', 'percentage' => 90]);

        $this->assertSame('low', CrmLead::query()->where('email', 'low@one.com')->value('priority'));
        $this->assertSame('medium', CrmLead::query()->where('email', 'mid@two.com')->value('priority'));
        $top = CrmLead::query()->where('email', 'top@three.com')->sole();
        $this->assertSame('high', $top->priority);
        $this->assertTrue($top->is_hot);
        $this->assertStringContainsString('Ready to Execute', $top->hot_trigger_reason);
    }

    public function test_assessment_from_a_known_lead_merges_and_shows_the_latest_score(): void
    {
        $this->as($this->user());
        $existing = $this->createLead(['email' => 'kwame@goldcoastfoods.com', 'phone' => null, 'company_name' => 'Gold Coast Foods']);

        $this->push(12);
        $this->push(13, ['total_score' => 35, 'percentage' => 83, 'tier_id' => 'tier4', 'tier_name' => 'Ready to Execute',
            'created_at' => '2026-11-25 10:00:00', 'updated_at' => '2026-11-25 10:00:00']);

        $this->assertSame(1, CrmLead::query()->count());
        $lead = CrmLead::query()->find($existing['id']);
        $this->assertSame(35, $lead->meta['readiness_assessment']['total_score']);
        $this->assertSame('Ready to Execute', $lead->meta['readiness_assessment']['tier_name']);
        $this->assertTrue($lead->is_hot);
        $this->assertSame(2, $lead->activities()->where('title', 'like', 'New website enquiry: Readiness assessment%')->count());
        $this->assertSame(['merged', 'merged'], LegacyLink::query()->where('legacy_resource', 'quiz_submissions')->orderBy('legacy_id')->pluck('outcome')->all());

        // An older assessment arriving late never replaces the newer score.
        $this->push(14, ['total_score' => 10, 'percentage' => 24, 'tier_id' => 'tier1', 'tier_name' => 'Early Exploration',
            'created_at' => '2026-11-01 10:00:00', 'updated_at' => '2026-11-01 10:00:00']);
        $this->assertSame(35, $lead->fresh()->meta['readiness_assessment']['total_score']);
    }

    public function test_assessment_from_an_existing_customer_links_to_that_customer(): void
    {
        $this->as($this->user());
        $won = $this->createLead(['email' => 'ceo@goldcoastfoods.com', 'company_name' => 'Gold Coast Foods', 'website' => 'goldcoastfoods.com']);
        $this->winLead($won['id']);
        $customer = Customer::query()->sole();

        $this->push(15);

        $lead = CrmLead::query()->where('email', 'kwame@goldcoastfoods.com')->sole();
        $this->assertSame($customer->id, $lead->customer_id);
        $this->assertSame($customer->id, LegacyLink::query()->where('legacy_resource', 'quiz_submissions')->value('customer_id'));
    }

    public function test_assessment_without_email_is_skipped_and_intake_can_be_switched_off(): void
    {
        $this->push(16, ['email' => null]);
        $this->assertSame(0, CrmLead::query()->count());
        $this->assertSame('skipped', LegacyLink::query()->where('legacy_resource', 'quiz_submissions')->value('outcome'));

        config(['customers.intake.resources' => ['contact_submissions']]);
        $this->assertNotContains('quiz_submissions', app(LegacyIntakeService::class)->enabledResources());
        $this->push(17, ['email' => 'later@example.com']);
        $this->assertSame(0, CrmLead::query()->count());
        $this->assertSame(1, LegacyQuizSubmission::query()->where('legacy_id', 17)->count());
    }

    // ---- visit link -----------------------------------------------------------

    public function test_lead_is_tied_to_the_visit_session_that_sent_the_assessment(): void
    {
        DB::table('web_sessions')->insert([
            'session_key' => 's:vs_xyz789', 'visitor_key' => 'v_abc123',
            'started_at' => '2026-11-20 09:40:00', 'ended_at' => '2026-11-20 10:01:00',
            'entry_route' => 'Quiz_Start_Page', 'referrer_host' => 'linkedin.com', 'source' => 'social', 'platform' => 'linkedin',
            'page_views' => 3, 'routes' => json_encode(['Quiz_Start_Page']), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->push(18);

        $lead = CrmLead::query()->sole();
        $visit = app(LeadVisitMatcher::class)->match($lead);
        $this->assertSame('session', $visit['matched_by']);
        $this->assertSame('linkedin', $visit['platform']);
        $this->assertSame('Quiz_Start_Page', $visit['landing_route']);

        app(LeadVisitMatcher::class)->run(all: true);
        $this->assertSame('s:vs_xyz789', $lead->fresh()->meta['web_visit']['session_key']);
    }

    // ---- API ------------------------------------------------------------------

    public function test_reviewers_can_list_and_open_assessments_staff_cannot(): void
    {
        $this->push(19);
        $this->push(20, ['email' => 'amina@example.com', 'full_name' => 'Amina Yusuf', 'tier_id' => 'tier1', 'tier_name' => 'Early Exploration',
            'total_score' => 9, 'percentage' => 21, 'biggest_risk_category' => 'Customer demand (0/6)']);

        $this->as($this->user(Roles::STAFF, 'Staff'));
        $this->getJson('/api/v1/legacy/assessments')->assertForbidden();

        $this->as($this->user(Roles::SUPERVISOR, 'Sup'));
        $this->getJson('/api/v1/legacy/assessments')->assertOk()
            ->assertJsonPath('meta.total', 2)
            ->assertJsonFragment(['id' => 19, 'total_score' => 28, 'max_score' => 42, 'percentage' => 67,
                'tier_name' => 'Almost Market-Ready', 'biggest_risk_category' => 'Competitive position (3/6)']);

        $this->getJson('/api/v1/legacy/assessments?tier=tier1')->assertOk()
            ->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.full_name', 'Amina Yusuf');
        $this->getJson('/api/v1/legacy/assessments?search=goldcoast')->assertOk()->assertJsonPath('meta.total', 1);

        $this->getJson('/api/v1/legacy/assessments/19')->assertOk()
            ->assertJsonPath('data.category_scores.0.next_step', 'Map competitors')
            ->assertJsonPath('data.visit_session_id', 'vs_xyz789');

        $this->getJson('/api/v1/legacy/assessments/stats')->assertOk()
            ->assertJsonPath('data.total', 2)
            ->assertJsonPath('data.by_tier.0.count', 1)
            ->assertJsonPath('data.by_tier.2.count', 1);

        $this->getJson('/api/v1/customers/legacy-links?resource=quiz_submissions&ids=19,20')->assertOk()
            ->assertJsonPath('data.items.19.outcome', 'created');
    }
}
