<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\EmailAutomation\EmailSequence;
use App\Models\EmailAutomation\EmailSequenceEnrollment;
use App\Models\EmailAutomation\EmailSequenceSend;
use App\Models\EmailAutomation\EmailSuppression;
use App\Services\EmailAutomation\EmailSequenceService;
use App\Services\EmailAutomation\SequenceRenderer;
use App\Services\EmailAutomation\SuppressionList;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

/**
 * Email Automation (/email-automation): sequences, who is in them, and the
 * suppression list. Admins and supervisors.
 */
class EmailSequenceController extends Controller
{
    public function __construct(
        private readonly EmailSequenceService $sequences,
        private readonly SuppressionList $suppressions,
    ) {}

    public function index(): JsonResponse
    {
        $list = EmailSequence::query()->where('organization_id', $this->sequences->orgId())
            ->withCount('steps')->with('sender:id,name,email')->latest('id')->get();
        $stats = $this->stats($list->pluck('id')->all());

        return $this->ok([
            'sequences' => $list->map(fn (EmailSequence $s) => $this->summary($s, $stats[$s->id] ?? []))->values(),
            'totals' => [
                'active' => $list->where('status', 'active')->count(),
                'inAutomation' => array_sum(array_column($stats, 'active')),
                'sent30d' => EmailSequenceSend::query()->where('status', 'sent')->where('sent_at', '>=', now()->subDays(30))
                    ->whereHas('enrollment', fn ($q) => $q->whereIn('email_sequence_id', $list->pluck('id')))->count(),
                'suppressed' => EmailSuppression::query()->where('organization_id', $this->sequences->orgId())->count(),
            ],
            'options' => [
                'types' => EmailSequence::TYPES,
                'tones' => EmailSequence::TONES,
                'triggers' => EmailSequence::TRIGGERS,
                'variables' => SequenceRenderer::VARIABLES,
            ],
        ]);
    }

    public function show(int $sequence): JsonResponse
    {
        $s = $this->sequences->find($sequence)->load(['steps', 'sender:id,name,email']);
        $stats = $this->stats([$s->id])[$s->id] ?? [];
        $enrollments = $s->enrollments()->with('lead:id,name,company_name')->latest('id')->limit(200)->get()
            ->map(fn (EmailSequenceEnrollment $e) => [
                'id' => $e->id, 'leadId' => $e->crm_lead_id, 'leadName' => $e->lead?->name, 'company' => $e->lead?->company_name,
                'email' => $e->email, 'status' => $e->status, 'exitReason' => $e->exit_reason, 'nextPosition' => $e->next_position,
                'nextSendAt' => $e->next_send_at?->toIso8601String(), 'enrolledAt' => $e->enrolled_at->toIso8601String(),
                'lastSentAt' => $e->last_sent_at?->toIso8601String(),
            ]);

        return $this->ok($this->summary($s, $stats) + [
            'steps' => $s->steps->map(fn ($st) => ['id' => $st->id, 'position' => $st->position, 'delayHours' => $st->delay_hours,
                'subject' => $st->subject, 'bodyText' => $st->body_text])->values(),
            'enrollments' => $enrollments,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $s = $this->sequences->create($request->user(), $request->all());

        return $this->ok(['id' => $s->id], 'Sequence created', 201);
    }

    public function update(Request $request, int $sequence): JsonResponse
    {
        $this->sequences->update($this->sequences->find($sequence), $request->all());

        return $this->ok(['id' => $sequence], 'Sequence saved');
    }

    public function status(Request $request, int $sequence): JsonResponse
    {
        $s = $this->sequences->setStatus($this->sequences->find($sequence), (string) $request->input('status'));

        return $this->ok(['id' => $s->id, 'status' => $s->status], $s->status === 'active' ? 'Sequence started' : 'Sequence paused');
    }

    public function destroy(int $sequence): JsonResponse
    {
        $this->sequences->delete($this->sequences->find($sequence));

        return $this->ok(null, 'Sequence deleted');
    }

    public function enroll(Request $request, int $sequence): JsonResponse
    {
        $data = $request->validate(['lead_ids' => ['required', 'array', 'min:1', 'max:1000'], 'lead_ids.*' => ['integer']]);
        $result = $this->sequences->enroll($request->user(), $this->sequences->find($sequence), $data['lead_ids']);

        return $this->ok($result, $result['enrolled'].' added to the sequence');
    }

    public function removeEnrollment(int $sequence, int $enrollment): JsonResponse
    {
        $this->sequences->removeEnrollment($this->sequences->find($sequence), $enrollment);

        return $this->ok(null, 'Removed from the sequence');
    }

    public function suppressions(Request $request): JsonResponse
    {
        $q = trim((string) $request->query('q', ''));
        $rows = EmailSuppression::query()->where('organization_id', $this->sequences->orgId())
            ->when($q !== '', fn ($w) => $w->where('email', 'like', '%'.str_replace(['%', '_'], ['\%', '\_'], mb_strtolower($q)).'%'))
            ->latest('id')->paginate(50);

        return $this->ok([
            'items' => collect($rows->items())->map(fn (EmailSuppression $s) => ['id' => $s->id, 'email' => $s->email, 'reason' => $s->reason,
                'source' => $s->source, 'createdAt' => $s->created_at?->toIso8601String()])->values(),
            'pagination' => ['page' => $rows->currentPage(), 'lastPage' => $rows->lastPage(), 'total' => $rows->total()],
        ]);
    }

    public function suppress(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'email:rfc', 'max:255'], 'reason' => ['sometimes', Rule::in(SuppressionList::REASONS)]]);
        $row = $this->suppressions->add($this->sequences->orgId(), $data['email'], $data['reason'] ?? 'manual', 'Added by '.$request->user()->name, $request->user()->id);

        return $this->ok(['id' => $row->id], 'Address suppressed', 201);
    }

    public function unsuppress(int $suppression): JsonResponse
    {
        EmailSuppression::query()->where('organization_id', $this->sequences->orgId())->findOrFail($suppression)->delete();

        return $this->ok(null, 'Address removed from the list');
    }

    /**
     * @param  list<int>  $ids
     * @return array<int, array<string, int>>
     */
    private function stats(array $ids): array
    {
        if ($ids === []) {
            return [];
        }
        $out = [];
        EmailSequenceEnrollment::query()->whereIn('email_sequence_id', $ids)
            ->selectRaw('email_sequence_id, status, exit_reason, COUNT(*) AS n')->groupBy('email_sequence_id', 'status', 'exit_reason')->get()
            ->each(function ($r) use (&$out) {
                $s = &$out[$r->email_sequence_id];
                $s['enrolled'] = ($s['enrolled'] ?? 0) + $r->n;
                $s[$r->status] = ($s[$r->status] ?? 0) + $r->n;
                if ($r->exit_reason) {
                    $s[$r->exit_reason] = ($s[$r->exit_reason] ?? 0) + $r->n;
                }
            });
        DB::table('email_sequence_sends')->join('email_sequence_enrollments', 'email_sequence_enrollments.id', '=', 'email_sequence_sends.email_sequence_enrollment_id')
            ->whereIn('email_sequence_enrollments.email_sequence_id', $ids)
            ->selectRaw('email_sequence_enrollments.email_sequence_id AS sid, email_sequence_sends.status, COUNT(*) AS n, COUNT(DISTINCT email_sequence_sends.email_sequence_enrollment_id) AS people')
            ->groupBy('email_sequence_enrollments.email_sequence_id', 'email_sequence_sends.status')->get()
            ->each(function ($r) use (&$out) {
                $out[$r->sid][$r->status === 'sent' ? 'sent' : 'failedSends'] = (int) $r->n;
                if ($r->status === 'sent') {
                    $out[$r->sid]['reached'] = (int) $r->people;
                }
            });

        return $out;
    }

    /** @param array<string, int> $stats */
    private function summary(EmailSequence $s, array $stats): array
    {
        $reached = (int) ($stats['reached'] ?? 0);
        $replied = (int) ($stats['replied'] ?? 0);

        return [
            'id' => $s->id, 'name' => $s->name, 'automationType' => $s->automation_type, 'tone' => $s->tone, 'engine' => $s->engine,
            'trigger' => $s->trigger, 'status' => $s->status, 'stopOnReply' => $s->stop_on_reply,
            'sender' => $s->sender ? ['id' => $s->sender->id, 'name' => $s->sender->name, 'email' => $s->sender->email] : null,
            'stepsCount' => (int) ($s->steps_count ?? $s->steps()->count()),
            'activatedAt' => $s->activated_at?->toIso8601String(),
            'createdAt' => $s->created_at?->toIso8601String(),
            'stats' => [
                'enrolled' => (int) ($stats['enrolled'] ?? 0),
                'active' => (int) ($stats['active'] ?? 0),
                'completed' => (int) ($stats['completed'] ?? 0),
                'sent' => (int) ($stats['sent'] ?? 0),
                'reached' => $reached,
                'replied' => $replied,
                'unsubscribed' => (int) ($stats['unsubscribed'] ?? 0),
                'failed' => (int) ($stats['send_failed'] ?? 0),
                'replyRate' => $reached > 0 ? round(100 * $replied / $reached, 1) : null,
            ],
        ];
    }

    private function ok(mixed $data, string $message = '', int $status = 200): JsonResponse
    {
        return response()->json(['success' => true, 'message' => $message, 'errors' => null, 'data' => $data], $status);
    }
}
