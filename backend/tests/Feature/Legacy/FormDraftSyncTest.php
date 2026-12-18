<?php

namespace Tests\Feature\Legacy;

use App\Legacy\BridgeSignature;
use App\Models\Crm\CrmLead;
use App\Models\Customers\LegacyLink;
use App\Models\Legacy\LegacyContactDraft;
use App\Models\Legacy\LegacyQuizDraft;
use App\Services\Customers\LegacyIntakeService;
use App\Support\Roles;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;
use Tests\Feature\Customers\CustomersTestCase;

/**
 * The website's unfinished forms ("quiz_drafts", "contact_drafts"): mirrored
 * as saved, and a CRM lead once abandoned with an email.
 */
class FormDraftSyncTest extends CustomersTestCase
{
    private const SECRET = 'shared-test-secret';

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        Carbon::setTestNow('2026-12-18 12:00:00');
        config(['legacy.enabled' => true, 'legacy.secret' => self::SECRET, 'legacy.base_url' => 'https://old.test']);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    /** @param  array<string, mixed>  $o */
    private function quizDraft(int $id, array $o = []): array
    {
        return array_merge([
            'id' => $id, 'draft_key' => 'd0c5a0e2-0000-4000-8000-00000000000'.$id, 'status' => 'in_progress', 'reached_step' => 4,
            'submit_failed' => 0, 'cat5_na' => 0,
            'answers' => '{"profile":{"full_name":"Ama Mensah","email":"ama@kente.co","company_name":"Kente Co","website":"https://kente.co","role":"CEO","industry":"Textiles","target_markets":["Ghana","Kenya"],"expansion_plans":"Open a Nairobi office."},"questions":{"q1_1":3,"q1_2":2,"q2_1":1,"q2_2":2,"q3_1":2,"q3_2":1}}',
            'full_name' => 'Ama Mensah', 'email' => 'ama@kente.co', 'phone' => '+233 20 111 2222', 'company_name' => 'Kente Co',
            'quiz_submission_id' => null, 'visitor_id' => 'v_ama', 'visit_session_id' => 'vs_ama', 'ip_address' => '41.1.1.1',
            'locale' => 'en', 'last_activity_at' => '2026-12-17 09:00:00', 'submitted_at' => null,
            'created_at' => '2026-12-17 08:50:00', 'updated_at' => '2026-12-17 09:00:00',
        ], $o);
    }

    /** @param  array<string, mixed>  $o */
    private function contactDraft(int $id, array $o = []): array
    {
        return array_merge([
            'id' => $id, 'draft_key' => 'c0c5a0e2-0000-4000-8000-00000000000'.$id, 'status' => 'in_progress', 'reached_step' => 2, 'send_failed' => 0,
            'answers' => '{"company_website":"https://lagosbuild.ng","role":"COO","industry":"Construction","selected_services":["Market entry strategy"],"message":"Expand to Ghana","expansion_markets":["Ghana"]}',
            'name' => 'Tunde Bakare', 'email' => 'tunde@lagosbuild.ng', 'phone' => '8031234567', 'country_code' => '+234', 'company_name' => 'Lagos Build',
            'contact_submission_id' => null, 'ip_address' => '102.1.1.1', 'locale' => 'en',
            'last_activity_at' => '2026-12-17 08:00:00', 'submitted_at' => null,
            'created_at' => '2026-12-17 07:55:00', 'updated_at' => '2026-12-17 08:00:00',
        ], $o);
    }

    /** @param  list<array<string, mixed>>  $changes */
    private function postWebhook(array $changes)
    {
        $body = json_encode(['changes' => $changes]);
        $headers = BridgeSignature::headers(self::SECRET, 'POST', '/api/v1/legacy/webhooks/ingest', $body);

        return $this->call('POST', '/api/v1/legacy/webhooks/ingest', [], [], [], $this->transformHeadersToServerVars($headers + [
            'Content-Type' => 'application/json', 'Accept' => 'application/json',
        ]), $body);
    }

    private function push(string $resource, array $row): void
    {
        $this->postWebhook([['event_id' => uniqid('e', true), 'resource' => $resource, 'id' => $row['id'], 'action' => 'upsert', 'data' => $row]])
            ->assertOk()->assertJson(['ignored' => 0]);
    }

    private function abandoned(): void
    {
        $this->artisan('legacy:abandoned-drafts')->assertSuccessful();
    }

    public function test_both_drafts_are_mirrored_and_deletes_soft_delete(): void
    {
        $this->push('quiz_drafts', $this->quizDraft(1));
        $this->push('contact_drafts', $this->contactDraft(2));

        $q = LegacyQuizDraft::where('legacy_id', 1)->firstOrFail();
        $this->assertSame(4, $q->reached_step);
        $this->assertSame('Kente Co', $q->profile()['company_name']);
        $this->assertSame(6, $q->answeredQuestions());
        $this->assertSame('v_ama', $q->visitor_id);
        $c = LegacyContactDraft::where('legacy_id', 2)->firstOrFail();
        $this->assertSame('Expand to Ghana', $c->answers['message']);

        $this->postWebhook([['event_id' => 'del', 'resource' => 'contact_drafts', 'id' => 2, 'action' => 'delete', 'data' => null]])->assertOk();
        $this->assertSoftDeleted('legacy_contact_drafts', ['legacy_id' => 2]);
    }

    public function test_a_draft_still_being_filled_in_waits(): void
    {
        $this->push('quiz_drafts', $this->quizDraft(1, ['last_activity_at' => '2026-12-18 11:30:00', 'updated_at' => '2026-12-18 11:30:00']));
        $this->abandoned();
        $this->assertSame(0, CrmLead::count());
        $this->assertSame(0, LegacyLink::count());
    }

    public function test_an_abandoned_assessment_becomes_one_low_priority_unfinished_lead(): void
    {
        $this->push('quiz_drafts', $this->quizDraft(1));
        // The upsert already ran intake: abandoned 27 hours ago.
        $lead = CrmLead::where('email', 'ama@kente.co')->firstOrFail();
        $this->assertSame('website_form_draft', $lead->capture_method);
        $this->assertSame('website_unfinished', $lead->origin);
        $this->assertSame('low', $lead->priority);
        $this->assertFalse((bool) $lead->is_hot);
        $this->assertSame('Kente Co', $lead->company_name);
        $this->assertSame('CEO', $lead->position);
        $this->assertSame('Ghana, Kenya', $lead->location);
        $this->assertStringContainsString('Stopped at step 4 of 8, 6 of 14 questions answered', $lead->summary);
        $this->assertSame(4, $lead->meta['unfinished_form']['reached_step']);
        $this->assertSame('Left the readiness assessment unfinished', $lead->activities()->latest('id')->value('title'));

        $this->abandoned();
        $this->push('quiz_drafts', $this->quizDraft(1, ['reached_step' => 5, 'updated_at' => '2026-12-17 09:05:00']));
        $this->assertSame(1, CrmLead::count());
    }

    public function test_the_delay_is_a_setting(): void
    {
        config(['customers.intake.draft_abandon_hours' => 48]);
        $this->push('contact_drafts', $this->contactDraft(2));
        $this->assertSame(0, CrmLead::count());

        Carbon::setTestNow('2026-12-19 09:00:00');
        $this->abandoned();
        $lead = CrmLead::where('email', 'tunde@lagosbuild.ng')->firstOrFail();
        $this->assertSame('+2348031234567', str_replace(' ', '', (string) $lead->phone));
        $this->assertStringContainsString('Services: Market entry strategy', $lead->summary);
        $this->assertStringContainsString('Stopped at step 2 of 3', $lead->summary);
        $this->assertSame(['Market entry strategy'], $lead->meta['interests']);
    }

    public function test_no_lead_when_submitted_or_finished_or_switched_off(): void
    {
        $this->push('quiz_drafts', $this->quizDraft(1, ['status' => 'submitted', 'submitted_at' => '2026-12-17 09:10:00']));
        // Finished with the same email after the draft started (not yet linked by the website).
        $this->push('quiz_submissions', [
            'id' => 9, 'draft_key' => null, 'full_name' => 'Kofi', 'email' => 'kofi@ex.com', 'company_name' => 'Ex', 'answers' => '{}',
            'total_score' => 20, 'max_score' => 42, 'percentage' => 48, 'tier_id' => 'tier2', 'tier_name' => 'Building Momentum',
            'category_scores' => '[]', 'created_at' => '2026-12-17 10:00:00', 'updated_at' => '2026-12-17 10:00:00',
        ]);
        $this->push('quiz_drafts', $this->quizDraft(3, ['email' => 'kofi@ex.com', 'full_name' => 'Kofi']));
        $this->assertSame(1, CrmLead::count()); // only the finished assessment's lead
        $this->assertSame('quiz_form', CrmLead::first()->capture_method);

        config(['customers.intake.resources' => ['quiz_submissions']]);
        $this->push('contact_drafts', $this->contactDraft(2));
        $this->abandoned();
        $this->assertSame(1, CrmLead::count());
    }

    public function test_finishing_later_upgrades_the_same_lead(): void
    {
        $this->push('quiz_drafts', $this->quizDraft(1));
        $lead = CrmLead::where('email', 'ama@kente.co')->firstOrFail();

        $this->push('quiz_submissions', [
            'id' => 10, 'draft_key' => 'd0c5a0e2-0000-4000-8000-000000000001', 'full_name' => 'Ama Mensah', 'email' => 'ama@kente.co',
            'company_name' => 'Kente Co', 'answers' => '{}', 'total_score' => 36, 'max_score' => 42, 'percentage' => 86,
            'tier_id' => 'tier4', 'tier_name' => 'Ready to Execute', 'category_scores' => '[]',
            'created_at' => '2026-12-18 10:00:00', 'updated_at' => '2026-12-18 10:00:00',
        ]);

        $this->assertSame(1, CrmLead::count());
        $lead->refresh();
        $this->assertSame('quiz_form', $lead->capture_method);
        $this->assertSame('website_assessment', $lead->origin);
        $this->assertSame('high', $lead->priority);
        $this->assertStringStartsWith('Finished the form: ', (string) $lead->activities()->latest('id')->value('title'));
    }

    public function test_assessment_tiers_come_from_settings(): void
    {
        config(['customers.intake.assessment_hot_tiers' => ['tier3', 'tier4'], 'customers.intake.assessment_high_tiers' => ['tier4']]);
        $this->push('quiz_submissions', [
            'id' => 11, 'full_name' => 'Zola', 'email' => 'zola@ex.co.za', 'company_name' => 'Zola', 'answers' => '{}',
            'total_score' => 30, 'max_score' => 42, 'percentage' => 71, 'tier_id' => 'tier3', 'tier_name' => 'Almost Market-Ready',
            'category_scores' => '[]', 'created_at' => '2026-12-18 10:00:00', 'updated_at' => '2026-12-18 10:00:00',
        ]);
        $lead = CrmLead::where('email', 'zola@ex.co.za')->firstOrFail();
        $this->assertTrue((bool) $lead->is_hot);
        $this->assertSame('medium', $lead->priority);
    }

    public function test_dry_run_previews_drafts(): void
    {
        $this->push('quiz_drafts', $this->quizDraft(1, ['last_activity_at' => '2026-12-18 11:59:00']));
        $this->assertSame(['waiting' => 1], app(LegacyIntakeService::class)->process('quiz_drafts', null, null, true));
    }

    public function test_incomplete_lists_are_for_admins_and_supervisors(): void
    {
        $this->push('quiz_drafts', $this->quizDraft(1));
        $this->push('quiz_drafts', $this->quizDraft(2, ['status' => 'submitted', 'email' => 'x@y.co']));
        $this->push('contact_drafts', $this->contactDraft(3, ['email' => null, 'last_activity_at' => '2026-12-18 11:50:00']));

        $this->as($this->user(Roles::STAFF, 'Staff'));
        $this->getJson('/api/v1/legacy/assessments/incomplete')->assertForbidden();

        $this->as($this->user(Roles::SUPERVISOR, 'Sup'));
        $lead = CrmLead::where('email', 'ama@kente.co')->firstOrFail();
        $this->getJson('/api/v1/legacy/assessments/incomplete')->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.reachedStep', 4)
            ->assertJsonPath('data.0.totalSteps', 8)
            ->assertJsonPath('data.0.questionsAnswered', 6)
            ->assertJsonPath('data.0.lead.id', $lead->id);
        $this->getJson('/api/v1/legacy/assessments/incomplete?status=all')->assertOk()->assertJsonPath('meta.total', 2);
        $this->getJson('/api/v1/legacy/assessments/incomplete/1')->assertOk()->assertJsonPath('data.fields.1.value', 'CEO');
        $this->getJson('/api/v1/legacy/assessments/incomplete/stats')->assertOk()
            ->assertJsonPath('data.in_progress', 1)->assertJsonPath('data.became_leads', 1)->assertJsonPath('data.abandon_hours', 24);

        $this->getJson('/api/v1/legacy/contacts/incomplete')->assertOk()
            ->assertJsonPath('data.0.phone', '+234 8031234567')->assertJsonPath('data.0.lead', null);
        $this->getJson('/api/v1/legacy/contacts/incomplete/3')->assertOk()->assertJsonPath('data.fields.3.label', 'Services');
        $this->get('/api/v1/legacy/contacts/incomplete/export')->assertOk();
        $this->getJson('/api/v1/legacy/blogs/incomplete')->assertNotFound();
    }
}
