<?php

namespace App\Services\EmailAutomation;

use App\Models\Crm\CrmLead;
use App\Models\CrmEmailMessage;
use App\Models\EmailAutomation\EmailSequence;
use App\Models\EmailAutomation\EmailSequenceEnrollment;
use App\Models\EmailAutomation\EmailSequenceSend;
use App\Models\User;
use App\Services\Crm\CrmEmailService;
use App\Support\OrgContext;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Sends the sequence emails that are due (email-sequences:run, every five
 * minutes). For each due enrolment, in order:
 *
 * 1. stop it if the address is suppressed, the lead was lost, or (stop on
 *    reply) the lead has emailed us since enrolling;
 * 2. hold it to the send window and the per-person frequency cap
 *    (Settings → Email automation);
 * 3. send the next step from the sequence's sender mailbox, through the CRM
 *    email stack, so it appears in the lead's email thread;
 * 4. schedule the next step, or finish.
 *
 * Trigger sequences (new lead / qualified lead) first pick up the leads that
 * matched since the sequence was started.
 */
class EmailSequenceRunner
{
    public function __construct(
        private readonly EmailSequenceService $sequences,
        private readonly SuppressionList $suppressions,
        private readonly SequenceRenderer $renderer,
        private readonly CrmEmailService $mail,
    ) {}

    /** @return array{enrolled: int, sent: int, deferred: int, exited: int, failed: int} */
    public function run(): array
    {
        $counts = ['enrolled' => 0, 'sent' => 0, 'deferred' => 0, 'exited' => 0, 'failed' => 0];
        $counts['enrolled'] = $this->enrollTriggered();

        $due = EmailSequenceEnrollment::query()->where('status', 'active')
            ->where('next_send_at', '<=', now())
            ->whereHas('sequence', fn ($q) => $q->where('status', 'active'))
            ->with(['sequence.steps', 'sequence.sender', 'lead.assignee'])
            ->orderBy('next_send_at')->limit(max(1, (int) config('email_automation.max_sends_per_run', 100)))->get();

        foreach ($due as $enrollment) {
            $counts[$this->process($enrollment)]++;
        }

        return $counts;
    }

    /** @return 'sent'|'deferred'|'exited'|'failed' */
    private function process(EmailSequenceEnrollment $enrollment): string
    {
        $sequence = $enrollment->sequence;
        $lead = $enrollment->lead;
        $step = $sequence->steps->firstWhere('position', $enrollment->next_position);

        if ($lead === null || $step === null) {
            return $this->finish($enrollment, $step === null ? 'completed' : 'exited', $step === null ? null : 'lead_deleted');
        }
        if ($this->suppressions->isSuppressed($sequence->organization_id, $enrollment->email)) {
            return $this->finish($enrollment, 'exited', 'suppressed');
        }
        if ($lead->lost_at !== null) {
            return $this->finish($enrollment, 'exited', 'lead_lost');
        }
        if ($sequence->stop_on_reply && $this->repliedSince($lead, $enrollment->enrolled_at)) {
            return $this->finish($enrollment, 'exited', 'replied');
        }

        $at = $this->earliestAllowed($enrollment);
        if ($at->gt(CarbonImmutable::now())) {
            $enrollment->update(['next_send_at' => $at]);

            return 'deferred';
        }

        $sender = $sequence->sender;
        try {
            if (! $sender instanceof User || ! $sender->isActive()) {
                throw new \RuntimeException('The sequence\'s sender is no longer an active team member.');
            }
            $message = $this->send($sequence, $lead, $sender, $enrollment, $step->subject, $step->body_text);
        } catch (Throwable $e) {
            $error = $e instanceof ValidationException ? collect($e->errors())->flatten()->first() : $e->getMessage();
            EmailSequenceSend::query()->create([
                'email_sequence_enrollment_id' => $enrollment->id, 'email_sequence_step_id' => $step->id,
                'email' => $enrollment->email, 'status' => 'failed', 'error' => mb_substr((string) $error, 0, 300), 'sent_at' => now(),
            ]);
            Log::warning('Sequence email not sent.', ['enrollment' => $enrollment->id, 'error' => $error]);
            $this->finish($enrollment, 'exited', 'send_failed');

            return 'failed';
        }

        EmailSequenceSend::query()->create([
            'email_sequence_enrollment_id' => $enrollment->id, 'email_sequence_step_id' => $step->id,
            'crm_email_message_id' => $message->id, 'email' => $enrollment->email, 'status' => 'sent', 'sent_at' => now(),
        ]);
        $next = $sequence->steps->firstWhere('position', $enrollment->next_position + 1);
        $enrollment->update([
            'last_sent_at' => now(),
            'next_position' => $enrollment->next_position + 1,
            'next_send_at' => $next ? now()->addHours($next->delay_hours) : null,
            'status' => $next ? 'active' : 'completed',
            'finished_at' => $next ? null : now(),
        ]);

        return 'sent';
    }

    private function send(EmailSequence $sequence, CrmLead $lead, User $sender, EmailSequenceEnrollment $enrollment, string $subject, string $body): CrmEmailMessage
    {
        $text = $this->renderer->render($body, $lead);
        $url = $this->suppressions->unsubscribeUrl($sequence->organization_id, $enrollment->email);
        $footer = 'Don\'t want these emails? Unsubscribe: '.$url;
        $html = '<p>'.nl2br(e($text)).'</p><p style="color:#64748b;font-size:12px">Don\'t want these emails? <a href="'.e($url).'">Unsubscribe</a>.</p>';

        OrgContext::set(OrgContext::workspace());

        return $this->mail->queueSend($sender, $lead, [
            'to' => [$enrollment->email],
            'subject' => $this->renderer->render($subject, $lead),
            'body_text' => $text."\n\n—\n".$footer,
            'body_html' => $html,
        ]);
    }

    private function repliedSince(CrmLead $lead, $since): bool
    {
        return CrmEmailMessage::query()->where('lead_id', $lead->id)->where('direction', 'received')
            ->where(fn ($q) => $q->where('received_at', '>=', $since)->orWhere(fn ($q) => $q->whereNull('received_at')->where('created_at', '>=', $since)))
            ->exists();
    }

    /** The first moment the frequency cap and send window allow this email. */
    private function earliestAllowed(EmailSequenceEnrollment $enrollment): CarbonImmutable
    {
        $at = CarbonImmutable::now();
        $cap = (int) config('email_automation.frequency_cap_hours', 48);
        if ($cap > 0) {
            $last = EmailSequenceSend::query()->where('email', $enrollment->email)->where('status', 'sent')->max('sent_at');
            if ($last && CarbonImmutable::parse($last)->addHours($cap)->gt($at)) {
                $at = CarbonImmutable::parse($last)->addHours($cap);
            }
        }

        return self::inWindow($at);
    }

    /** $at if it is inside the send window, else the start of the next window (returned in UTC). */
    public static function inWindow(CarbonImmutable $at): CarbonImmutable
    {
        $tz = (string) config('email_automation.send_window.timezone', 'Africa/Lagos');
        $start = max(0, min(23, (int) config('email_automation.send_window.start_hour', 9)));
        $end = max($start + 1, min(24, (int) config('email_automation.send_window.end_hour', 17)));
        $weekdays = (bool) config('email_automation.send_window.weekdays_only', true);

        $local = $at->setTimezone($tz);
        for ($i = 0; $i < 8; $i++) {
            $open = $local->startOfDay()->addHours($start);
            $close = $local->startOfDay()->addHours($end);
            $dayOk = ! $weekdays || ! $local->isWeekend();
            if ($dayOk && $local->lt($close)) {
                return ($local->lt($open) ? $open : $local)->setTimezone('UTC');
            }
            $local = $local->addDay()->startOfDay();
        }

        return $at->setTimezone('UTC');
    }

    private function finish(EmailSequenceEnrollment $enrollment, string $status, ?string $reason): string
    {
        $enrollment->update(['status' => $status, 'exit_reason' => $reason, 'next_send_at' => null, 'finished_at' => now()]);

        return $status === 'completed' ? 'sent' : 'exited';
    }

    /** Trigger sequences: enrol the leads that arrived (or qualified) since the sequence was started. */
    private function enrollTriggered(): int
    {
        $count = 0;
        EmailSequence::query()->where('status', 'active')->whereIn('trigger', ['lead_created', 'lead_qualified'])
            ->whereNotNull('activated_at')->with('steps')->get()
            ->each(function (EmailSequence $sequence) use (&$count) {
                $column = $sequence->trigger === 'lead_created' ? 'created_at' : 'qualified_at';
                $leads = CrmLead::query()->withoutGlobalScopes()
                    ->where('organization_id', $sequence->organization_id)
                    ->where($column, '>=', $sequence->activated_at)
                    ->when($sequence->engine, fn ($q) => $q->where('engine', $sequence->engine))
                    ->whereNotIn('id', $sequence->enrollments()->select('crm_lead_id'))
                    ->limit(500)->get();
                $count += $this->sequences->enrollLeads($sequence, $leads->all())['enrolled'];
            });

        return $count;
    }
}
