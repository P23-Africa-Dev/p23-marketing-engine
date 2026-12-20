<?php

namespace App\Services\EmailAutomation;

use App\Models\Crm\CrmLead;
use App\Models\EmailAutomation\EmailSequence;
use App\Models\EmailAutomation\EmailSequenceEnrollment;
use App\Models\User;
use App\Services\Crm\CrmLeadService;
use App\Support\CustomerEngines;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Create and change sequences, start and pause them, and put leads into them. */
class EmailSequenceService
{
    public const MAX_STEPS = 10;

    public function __construct(
        private readonly CrmLeadService $crm,
        private readonly SuppressionList $suppressions,
    ) {}

    public function orgId(): int
    {
        return (int) $this->crm->org()->id;
    }

    public function find(int $id): EmailSequence
    {
        return EmailSequence::query()->where('organization_id', $this->orgId())->findOrFail($id);
    }

    /** @param array<string, mixed> $input */
    public function create(User $user, array $input): EmailSequence
    {
        $data = $this->validate($input, null);

        return DB::transaction(function () use ($user, $data) {
            $sequence = EmailSequence::query()->create(collect($data)->except('steps')->all() + [
                'organization_id' => $this->orgId(),
                'status' => 'draft',
                'sender_user_id' => $data['sender_user_id'] ?? $user->id,
                'created_by_user_id' => $user->id,
            ]);
            $this->replaceSteps($sequence, $data['steps']);

            return $sequence;
        });
    }

    /** @param array<string, mixed> $input */
    public function update(EmailSequence $sequence, array $input): EmailSequence
    {
        $data = $this->validate($input, $sequence);

        return DB::transaction(function () use ($sequence, $data) {
            $sequence->update(collect($data)->except('steps')->all());
            if (array_key_exists('steps', $data)) {
                $this->replaceSteps($sequence, $data['steps']);
            }

            return $sequence->refresh();
        });
    }

    public function setStatus(EmailSequence $sequence, string $status): EmailSequence
    {
        if (! in_array($status, ['active', 'paused'], true)) {
            throw ValidationException::withMessages(['status' => ['Expected active or paused.']]);
        }
        if ($status === 'active') {
            if ($sequence->steps()->count() === 0) {
                throw ValidationException::withMessages(['steps' => ['Add at least one email before starting the sequence.']]);
            }
            if ($sequence->sender_user_id === null) {
                throw ValidationException::withMessages(['sender_user_id' => ['Choose whose mailbox the emails are sent from.']]);
            }
        }
        $sequence->update(['status' => $status, 'activated_at' => $status === 'active' ? ($sequence->activated_at ?? now()) : $sequence->activated_at]);

        return $sequence;
    }

    public function delete(EmailSequence $sequence): void
    {
        $sequence->delete();
    }

    /**
     * Put leads into the sequence. Leads without an email, on the suppression
     * list, already in it, or lost are skipped (and counted).
     *
     * @param  list<int>  $leadIds
     * @return array{enrolled: int, skipped: array<string, int>}
     */
    public function enroll(User $user, EmailSequence $sequence, array $leadIds): array
    {
        $leads = $this->crm->visibleLeads($user)->whereIn('crm_leads.id', $leadIds)->get();

        return $this->enrollLeads($sequence, $leads->all());
    }

    /**
     * @param  list<CrmLead>  $leads
     * @return array{enrolled: int, skipped: array<string, int>}
     */
    public function enrollLeads(EmailSequence $sequence, array $leads): array
    {
        $first = $sequence->steps()->first();
        $skipped = ['no_email' => 0, 'suppressed' => 0, 'already_enrolled' => 0, 'lost' => 0];
        $enrolled = 0;
        $existing = $sequence->enrollments()->pluck('crm_lead_id')->flip();

        foreach ($leads as $lead) {
            $email = SuppressionList::normalize((string) ($lead->email ?: $lead->company_email));
            $reason = match (true) {
                ! filter_var($email, FILTER_VALIDATE_EMAIL) => 'no_email',
                $existing->has($lead->id) => 'already_enrolled',
                $lead->lost_at !== null => 'lost',
                $this->suppressions->isSuppressed($sequence->organization_id, $email) => 'suppressed',
                default => null,
            };
            if ($reason !== null) {
                $skipped[$reason]++;

                continue;
            }
            EmailSequenceEnrollment::query()->create([
                'email_sequence_id' => $sequence->id, 'crm_lead_id' => $lead->id, 'email' => $email, 'status' => 'active',
                'next_position' => 1, 'next_send_at' => now()->addHours((int) ($first?->delay_hours ?? 0)), 'enrolled_at' => now(),
            ]);
            $existing->put($lead->id, true);
            $enrolled++;
        }

        return ['enrolled' => $enrolled, 'skipped' => $skipped];
    }

    public function removeEnrollment(EmailSequence $sequence, int $enrollmentId): void
    {
        $sequence->enrollments()->where('id', $enrollmentId)->where('status', 'active')->firstOrFail()
            ->update(['status' => 'exited', 'exit_reason' => 'removed', 'next_send_at' => null, 'finished_at' => now()]);
    }

    /** @param list<array<string, mixed>> $steps */
    private function replaceSteps(EmailSequence $sequence, array $steps): void
    {
        $sequence->steps()->delete();
        foreach (array_values($steps) as $i => $step) {
            $sequence->steps()->create([
                'position' => $i + 1,
                'delay_hours' => (int) $step['delay_hours'],
                'subject' => trim((string) $step['subject']),
                'body_text' => trim((string) $step['body_text']),
            ]);
        }
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    private function validate(array $input, ?EmailSequence $existing): array
    {
        $required = $existing ? 'sometimes' : 'required';

        return Validator::make($input, [
            'name' => [$required, 'string', 'max:150'],
            'automation_type' => ['sometimes', Rule::in(EmailSequence::TYPES)],
            'tone' => ['sometimes', 'nullable', Rule::in(EmailSequence::TONES)],
            'engine' => ['sometimes', 'nullable', Rule::in(CustomerEngines::slugs())],
            'trigger' => ['sometimes', Rule::in(EmailSequence::TRIGGERS)],
            'stop_on_reply' => ['sometimes', 'boolean'],
            'sender_user_id' => ['sometimes', 'nullable', 'integer', Rule::exists('users', 'id')],
            'steps' => [$required, 'array', 'min:1', 'max:'.self::MAX_STEPS],
            'steps.*.delay_hours' => ['required', 'integer', 'min:0', 'max:2160'],
            'steps.*.subject' => ['required', 'string', 'max:200'],
            'steps.*.body_text' => ['required', 'string', 'max:10000'],
        ], [
            'steps.min' => 'Add at least one email.',
            'steps.*.delay_hours.max' => 'Wait at most 90 days between emails.',
        ])->validate();
    }
}
