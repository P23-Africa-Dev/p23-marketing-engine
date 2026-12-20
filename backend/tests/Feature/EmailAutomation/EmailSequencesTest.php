<?php

namespace Tests\Feature\EmailAutomation;

use App\Models\Crm\CrmLead;
use App\Models\CrmEmailMessage;
use App\Models\EmailAutomation\EmailSequence;
use App\Models\EmailAutomation\EmailSequenceEnrollment;
use App\Models\EmailAutomation\EmailSuppression;
use App\Models\User;
use App\Services\Crm\CrmEmailService;
use App\Services\Crm\CrmLeadService;
use App\Services\EmailAutomation\EmailSequenceRunner;
use App\Services\EmailAutomation\SuppressionList;
use App\Support\OrgContext;
use App\Support\Roles;
use Carbon\CarbonImmutable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Tests\Feature\Customers\CustomersTestCase;

/** Email Automation: sequences, enrolment, the runner's guardrails, unsubscribe. */
class EmailSequencesTest extends CustomersTestCase
{
    private User $admin;

    /** @var list<array<string, mixed>> what the runner asked the CRM mail stack to send */
    private array $sent = [];

    protected function setUp(): void
    {
        parent::setUp();
        // Wednesday 11:00 in Lagos: inside the default send window.
        $this->at('2026-12-16 10:00:00');
        OrgContext::set(OrgContext::workspace());
        app(CrmLeadService::class)->ensureDefaults();
        $this->admin = $this->user();
        $this->mock(CrmEmailService::class, function ($mock) {
            $mock->shouldReceive('queueSend')->andReturnUsing(function (User $sender, CrmLead $lead, array $data) {
                $this->sent[] = ['sender' => $sender->id, 'lead' => $lead->id] + $data;
                $message = new CrmEmailMessage;
                $message->id = count($this->sent);

                return $message;
            });
        });
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        CarbonImmutable::setTestNow();
        parent::tearDown();
    }

    private function at(string $utc): void
    {
        Carbon::setTestNow($utc);
        CarbonImmutable::setTestNow($utc);
    }

    private function lead(array $attributes = []): CrmLead
    {
        static $n = 0;
        $n++;
        $lead = new CrmLead;
        $lead->forceFill(array_merge([
            'organization_id' => OrgContext::workspace()->id, 'company_id' => OrgContext::workspace()->id,
            'name' => "Amina Bello {$n}", 'email' => "amina{$n}@example.com", 'company_name' => 'Kano Foods',
            'source' => 'website', 'capture_method' => 'website_form', 'status' => 'new', 'created_by_user_id' => $this->admin->id,
        ], $attributes))->save();

        return $lead;
    }

    private function createSequence(array $overrides = []): int
    {
        $this->as($this->admin);

        return $this->postJson('/api/v1/email-sequences', array_merge([
            'name' => 'Market entry nurture',
            'steps' => [
                ['delay_hours' => 0, 'subject' => 'Hi {{first_name}}', 'body_text' => 'Hello {{first_name|there}} at {{company_name}}.'],
                ['delay_hours' => 72, 'subject' => 'Following up', 'body_text' => 'Any thoughts?'],
            ],
        ], $overrides))->assertCreated()->json('data.id');
    }

    private function run_(): array
    {
        return app(EmailSequenceRunner::class)->run();
    }

    public function test_a_sequence_is_created_started_and_sends_each_step_on_schedule(): void
    {
        $id = $this->createSequence();
        $this->postJson("/api/v1/email-sequences/{$id}/status", ['status' => 'active'])->assertOk();

        $lead = $this->lead();
        $noEmail = $this->lead(['email' => null, 'company_email' => null]);
        $result = $this->postJson("/api/v1/email-sequences/{$id}/enroll", ['lead_ids' => [$lead->id, $noEmail->id]])->assertOk()->json('data');
        $this->assertSame(1, $result['enrolled']);
        $this->assertSame(1, $result['skipped']['no_email']);
        $this->postJson("/api/v1/email-sequences/{$id}/enroll", ['lead_ids' => [$lead->id]])->assertJsonPath('data.skipped.already_enrolled', 1);

        $this->assertSame(1, $this->run_()['sent']);
        $this->assertSame('Hi Amina', $this->sent[0]['subject']);
        $this->assertStringContainsString('Hello Amina at Kano Foods.', $this->sent[0]['body_text']);
        $this->assertStringContainsString('/api/v1/email/unsubscribe?', $this->sent[0]['body_text']);
        $this->assertSame($this->admin->id, $this->sent[0]['sender']);

        // Step 2 is 72h later.
        $this->assertSame(0, $this->run_()['sent']);
        $this->at('2026-12-19 10:00:00'); // Saturday: held until Monday's window.
        $this->assertSame(1, $this->run_()['deferred']);
        $enrollment = EmailSequenceEnrollment::query()->first();
        $this->assertSame('2026-12-21 08:00:00', $enrollment->next_send_at->format('Y-m-d H:i:s')); // 09:00 Lagos

        $this->at('2026-12-21 08:05:00');
        $this->assertSame(1, $this->run_()['sent']);
        $this->assertSame('completed', $enrollment->fresh()->status);

        $show = $this->getJson("/api/v1/email-sequences/{$id}")->assertOk()->json('data');
        $this->assertSame(2, $show['stats']['sent']);
        $this->assertSame(1, $show['stats']['completed']);
        $this->assertCount(2, $show['steps']);
    }

    public function test_replies_lost_leads_suppression_and_the_frequency_cap_hold_or_stop_emails(): void
    {
        $a = $this->createSequence(['name' => 'A']);
        $b = $this->createSequence(['name' => 'B']);
        foreach ([$a, $b] as $id) {
            $this->postJson("/api/v1/email-sequences/{$id}/status", ['status' => 'active'])->assertOk();
        }
        $shared = $this->lead();
        $replier = $this->lead();
        $lost = $this->lead();
        $suppressed = $this->lead();
        app(SuppressionList::class)->add(OrgContext::workspace()->id, strtoupper($suppressed->email), 'manual');

        $this->postJson("/api/v1/email-sequences/{$a}/enroll", ['lead_ids' => [$shared->id, $replier->id, $lost->id, $suppressed->id]])
            ->assertJsonPath('data.enrolled', 3)->assertJsonPath('data.skipped.suppressed', 1);
        $this->postJson("/api/v1/email-sequences/{$b}/enroll", ['lead_ids' => [$shared->id]])->assertJsonPath('data.enrolled', 1);

        $this->travel(1)->minutes();
        $thread = DB::table('crm_email_threads')->insertGetId(['company_id' => OrgContext::workspace()->id, 'lead_id' => $replier->id,
            'gmail_thread_id' => 't1', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('crm_email_messages')->insert(['company_id' => OrgContext::workspace()->id, 'thread_id' => $thread, 'lead_id' => $replier->id,
            'gmail_message_id' => 'm1', 'direction' => 'received', 'received_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        $lost->forceFill(['lost_at' => now()])->save();

        $counts = $this->run_();
        // shared gets A's first email; B's is held by the 48h cap; replier and lost leave.
        $this->assertSame(1, $counts['sent']);
        $this->assertSame(1, $counts['deferred']);
        $this->assertSame(2, $counts['exited']);
        $this->assertSame('replied', EmailSequenceEnrollment::query()->where('crm_lead_id', $replier->id)->value('exit_reason'));
        $this->assertSame('lead_lost', EmailSequenceEnrollment::query()->where('crm_lead_id', $lost->id)->value('exit_reason'));
        $held = EmailSequenceEnrollment::query()->where('email_sequence_id', $b)->first();
        $this->assertSame('2026-12-18 10:01:00', $held->next_send_at->format('Y-m-d H:i:s'));
    }

    public function test_the_unsubscribe_link_asks_then_suppresses_and_stops_every_sequence(): void
    {
        $id = $this->createSequence();
        $this->postJson("/api/v1/email-sequences/{$id}/status", ['status' => 'active']);
        $lead = $this->lead();
        $this->postJson("/api/v1/email-sequences/{$id}/enroll", ['lead_ids' => [$lead->id]]);
        $this->run_();

        preg_match('#(https?://\S+/api/v1/email/unsubscribe\?\S+)#', $this->sent[0]['body_text'], $m);
        $url = $m[1];

        $this->get($url)->assertOk()->assertSee('Stop automated emails');
        $this->assertSame(0, EmailSuppression::query()->count());
        $this->get(str_replace('e=', 'e=x', $url))->assertForbidden();

        $this->post($url)->assertOk()->assertSee('You are unsubscribed');
        $this->assertSame('unsubscribe', EmailSuppression::query()->value('reason'));
        $this->assertSame('unsubscribed', EmailSequenceEnrollment::query()->value('exit_reason'));

        $this->getJson('/api/v1/email-sequences/suppressions')->assertOk()->assertJsonPath('data.items.0.email', $lead->email);
    }

    public function test_trigger_sequences_enrol_new_leads_and_validation_and_roles_apply(): void
    {
        $id = $this->createSequence(['trigger' => 'lead_created']);
        $this->lead(); // before the sequence started: not enrolled
        $this->travel(1)->minutes();
        $this->postJson("/api/v1/email-sequences/{$id}/status", ['status' => 'active'])->assertOk();
        $this->travel(1)->minutes();
        $this->lead();
        $this->assertSame(1, $this->run_()['enrolled']);

        $this->postJson('/api/v1/email-sequences', ['name' => 'Empty', 'steps' => []])->assertStatus(422)->assertJsonValidationErrors('steps');
        $this->putJson("/api/v1/email-sequences/{$id}", ['steps' => [['delay_hours' => 5000, 'subject' => 'x', 'body_text' => 'y']]])
            ->assertStatus(422)->assertJsonValidationErrors('steps.0.delay_hours');
        $this->postJson("/api/v1/email-sequences/{$id}/status", ['status' => 'archived'])->assertStatus(422);
        $this->getJson('/api/v1/email-sequences')->assertOk()->assertJsonPath('data.totals.active', 1);

        $this->as($this->user(Roles::STAFF, 'Sam'));
        $this->getJson('/api/v1/email-sequences')->assertForbidden();
    }

    public function test_the_send_window_moves_late_and_weekend_emails_to_the_next_window(): void
    {
        $this->assertSame('2026-12-16 10:00', EmailSequenceRunner::inWindow(CarbonImmutable::parse('2026-12-16 10:00', 'UTC'))->format('Y-m-d H:i'));
        // 17:30 Lagos Wednesday → 09:00 Lagos Thursday.
        $this->assertSame('2026-12-17 08:00', EmailSequenceRunner::inWindow(CarbonImmutable::parse('2026-12-16 16:30', 'UTC'))->format('Y-m-d H:i'));
        config(['email_automation.send_window.weekdays_only' => false]);
        $this->assertSame('2026-12-19 10:00', EmailSequenceRunner::inWindow(CarbonImmutable::parse('2026-12-19 10:00', 'UTC'))->format('Y-m-d H:i'));
        $this->assertTrue(EmailSequence::query()->doesntExist());
    }
}
