<?php

namespace App\Http\Controllers\Api\Legacy;

use App\Http\Controllers\Controller;
use App\Legacy\LegacyActionRunner;
use App\Models\Legacy\LegacyChatMessage;
use App\Models\Legacy\LegacyConsultationApplication;
use App\Models\Legacy\LegacyConsultationPayment;
use App\Models\Legacy\LegacyScheduledSession;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

/**
 * Applications › Consultations (mirrors /admin/consultations).
 * Replies, payment help, scheduling (Google Meet) and deletes run on the old site.
 */
class ConsultationController extends Controller
{
    public const STAGES = ['pending', 'payment_assistance', 'paid', 'scheduled'];

    public function index(Request $request): JsonResponse
    {
        $request->validate([
            'stage' => ['nullable', 'in:'.implode(',', self::STAGES)],
            'search' => ['nullable', 'string', 'max:200'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $query = LegacyConsultationApplication::query()
            ->withExists(['scheduledSessions as has_session'])
            ->withExists(['payments as has_successful_payment' => fn (Builder $q) => $q->where('status', 'successful')])
            ->withCount(['chatMessages as unread_messages_count' => fn (Builder $q) => $q->where('sender_type', 'user')->where(fn (Builder $w) => $w->where('is_read', false)->orWhereNull('is_read'))])
            ->when($request->filled('stage'), fn (Builder $q) => $this->applyStage($q, $request->string('stage')->toString()))
            ->when($request->filled('search'), function (Builder $q) use ($request) {
                $term = '%'.addcslashes($request->string('search')->trim()->toString(), '%_\\').'%';
                $q->where(fn (Builder $w) => $w->where('name', 'like', $term)->orWhere('email', 'like', $term)->orWhere('company', 'like', $term));
            })
            ->orderByDesc('legacy_created_at')->orderByDesc('legacy_id');

        $page = $query->paginate(min(100, max(1, (int) $request->integer('per_page', 15))))->withQueryString();

        return response()->json([
            'data' => collect($page->items())->map(fn ($a) => $this->summary($a))->all(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $page->total()],
        ]);
    }

    public function stats(): JsonResponse
    {
        $count = fn (?string $stage = null) => LegacyConsultationApplication::query()
            ->when($stage, fn (Builder $q) => $this->applyStage($q, $stage))->count();

        return response()->json(['data' => [
            'total' => $count(),
            'pending' => $count('pending'),
            'payment_assistance' => $count('payment_assistance'),
            'paid' => $count('paid'),
            'scheduled' => $count('scheduled'),
            'today' => LegacyConsultationApplication::query()->where('legacy_created_at', '>=', now()->startOfDay())->count(),
            'last_30_days' => LegacyConsultationApplication::query()->where('legacy_created_at', '>=', now()->subDays(30))->count(),
            'unread_messages' => LegacyChatMessage::query()->where('sender_type', 'user')->where(fn (Builder $w) => $w->where('is_read', false)->orWhereNull('is_read'))->count(),
        ]]);
    }

    public function show(int $consultation): JsonResponse
    {
        return response()->json(['data' => $this->detail($consultation)]);
    }

    public function reply(Request $request, int $consultation, LegacyActionRunner $runner): JsonResponse
    {
        $this->find($consultation);
        $message = $request->validate(['message' => ['required', 'string', 'min:1', 'max:1000']])['message'];

        $response = $runner->run($request->user(), 'consultation_applications', 'POST', "consultations/{$consultation}/reply", ['message' => $message]);
        $emailSent = (bool) ($response['email_sent'] ?? false);

        return response()->json([
            'message' => $emailSent ? 'Reply sent.' : 'Reply saved, but the email to the client failed — please follow up manually.',
            'email_sent' => $emailSent,
            'data' => $this->detail($consultation),
        ]);
    }

    public function markMessageRead(Request $request, int $consultation, int $message, LegacyActionRunner $runner): JsonResponse
    {
        LegacyChatMessage::query()->where('legacy_id', $message)->where('consultation_application_id', $consultation)->firstOrFail();
        $runner->run($request->user(), 'chat_messages', 'POST', "chat-messages/{$message}/read");

        return response()->json(['message' => 'Message marked as read.', 'data' => $this->detail($consultation)]);
    }

    public function paymentInstructions(Request $request, int $consultation, LegacyActionRunner $runner): JsonResponse
    {
        $this->find($consultation);
        $instructions = $request->validate(['instructions' => ['required', 'string', 'min:10', 'max:5000']])['instructions'];

        $response = $runner->run($request->user(), 'consultation_applications', 'POST', "consultations/{$consultation}/payment-instructions", ['instructions' => $instructions]);
        $emailSent = (bool) ($response['email_sent'] ?? false);

        return response()->json([
            'message' => $emailSent ? 'Payment instructions emailed to the client.' : 'Saved the note, but the email failed to send.',
            'email_sent' => $emailSent,
            'data' => $this->detail($consultation),
        ]);
    }

    public function markPaid(Request $request, int $consultation, LegacyActionRunner $runner): JsonResponse
    {
        $this->find($consultation);
        $data = $request->validate([
            'reference' => ['nullable', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        $response = $runner->run($request->user(), 'consultation_applications', 'POST', "consultations/{$consultation}/mark-paid", array_filter($data));

        return response()->json([
            'message' => ($response['created'] ?? false)
                ? 'Assisted payment recorded. You can now schedule the consultation.'
                : 'This booking already has a successful payment and is marked paid.',
            'data' => $this->detail($consultation),
        ]);
    }

    public function schedule(Request $request, int $consultation, LegacyActionRunner $runner): JsonResponse
    {
        $this->find($consultation);
        $data = $request->validate([
            'session_date' => ['required', 'date_format:Y-m-d'],
            'session_time' => ['required', 'date_format:H:i'],
            'timezone' => ['required', 'timezone:all'],
        ]);

        $response = $runner->run($request->user(), 'consultation_applications', 'POST', "consultations/{$consultation}/schedule", $data);

        $message = 'Google Meet created and scheduling emails sent.';
        if (! ($response['client_email_sent'] ?? true)) {
            $message = 'Google Meet created, but the email to the client failed — please share the link manually.';
        }

        return response()->json([
            'message' => $message,
            'meet_link' => $response['meet_link'] ?? null,
            'data' => $this->detail($consultation),
        ]);
    }

    public function destroy(Request $request, int $consultation, LegacyActionRunner $runner): JsonResponse
    {
        $this->find($consultation);
        $runner->run($request->user(), 'consultation_applications', 'DELETE', "consultations/{$consultation}");

        return response()->json(['message' => 'Consultation application deleted.']);
    }

    public function bulkDestroy(Request $request, LegacyActionRunner $runner): JsonResponse
    {
        $validated = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:500'],
            'ids.*' => ['integer', 'distinct'],
        ]);

        $response = $runner->run($request->user(), 'consultation_applications', 'POST', 'consultations/bulk-delete', ['ids' => $validated['ids']]);
        $deleted = $response['deleted'] ?? [];

        return response()->json(['message' => 'Deleted '.count($deleted).' application(s).', 'data' => ['deleted' => $deleted]]);
    }

    /**
     * Same buckets as the old dashboard's status filter.
     *
     * @param  Builder<LegacyConsultationApplication>  $q
     */
    private function applyStage(Builder $q, string $stage): void
    {
        $successful = fn (Builder $p) => $p->where('status', 'successful');

        match ($stage) {
            'pending' => $q->whereIn('status', ['pending', 'payment_pending'])->whereDoesntHave('payments', $successful),
            'payment_assistance' => $q->where('status', 'payment_assistance'),
            'paid' => $q->where(fn (Builder $w) => $w->where('status', 'paid')->orWhereHas('payments', $successful))->whereDoesntHave('scheduledSessions'),
            'scheduled' => $q->whereHas('scheduledSessions'),
            default => null,
        };
    }

    private function stageOf(LegacyConsultationApplication $a, bool $hasSession, bool $hasPayment): string
    {
        return match (true) {
            $hasSession => 'scheduled',
            $a->status === 'paid' || $hasPayment => 'paid',
            $a->status === 'payment_assistance' => 'payment_assistance',
            default => 'pending',
        };
    }

    /**
     * @return array<string, mixed>
     */
    private function summary(LegacyConsultationApplication $a): array
    {
        return [
            'id' => $a->legacy_id,
            'name' => $a->name,
            'email' => $a->email,
            'phone' => $a->phone,
            'company' => $a->company,
            'industry' => $a->industry,
            'status' => $a->status,
            'stage' => $this->stageOf($a, (bool) $a->has_session, (bool) $a->has_successful_payment),
            'unread_messages_count' => (int) ($a->unread_messages_count ?? 0),
            'payment_assistance_requested_at' => $a->payment_assistance_requested_at?->toIso8601String(),
            'submitted_at' => $a->submitted_at?->toIso8601String(),
            'created_at' => $a->legacy_created_at?->toIso8601String(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function detail(int $legacyId): array
    {
        $a = $this->find($legacyId);
        $payments = LegacyConsultationPayment::query()->where('consultation_application_id', $legacyId)->orderByDesc('legacy_created_at')->get();
        $sessions = LegacyScheduledSession::query()->where('consultation_application_id', $legacyId)->orderByDesc('legacy_created_at')->get();
        $chat = LegacyChatMessage::query()->where('consultation_application_id', $legacyId)->orderBy('sent_at')->orderBy('legacy_id')->get();

        $hasPayment = $payments->contains(fn ($p) => $p->status === 'successful');

        return array_merge($this->summary($a), [
            'stage' => $this->stageOf($a, $sessions->isNotEmpty(), $hasPayment),
            'unread_messages_count' => $chat->filter(fn ($m) => $m->sender_type === 'user' && ! $m->is_read)->count(),
            'website_or_handle' => $a->website_or_handle,
            'business_description' => $a->business_description,
            'selected_goals' => $a->selected_goals ?? [],
            'selected_challenges' => $a->selected_challenges ?? [],
            'desired_outcomes' => $a->desired_outcomes,
            'payment_assistance_note' => $a->payment_assistance_note,
            'payment_assistance_admin_note' => $a->payment_assistance_admin_note,
            'locale' => $a->locale,
            'payments' => $payments->map(fn ($p) => [
                'id' => $p->legacy_id,
                'method' => $p->payment_method,
                'reference' => $p->payment_reference,
                'amount' => $p->amount !== null ? (float) $p->amount : null,
                'currency' => $p->currency,
                'status' => $p->status,
                'notes' => is_array($p->payment_data) ? ($p->payment_data['notes'] ?? null) : null,
                'paid_at' => $p->paid_at ? Carbon::parse($p->paid_at)->toIso8601String() : null,
            ])->values()->all(),
            'sessions' => $sessions->map(fn ($s) => [
                'id' => $s->legacy_id,
                'session_date' => $s->session_date ? Carbon::parse($s->session_date)->toDateString() : null,
                'session_time' => $s->session_time ? substr((string) $s->session_time, 0, 5) : null,
                'timezone' => $s->timezone,
                'meet_link' => $s->google_meet_link ?: $s->meet_link,
                'calendar_link' => $s->calendar_html_link,
                'status' => $s->status,
            ])->values()->all(),
            'messages' => $chat->map(fn ($m) => [
                'id' => $m->legacy_id,
                'sender_type' => $m->sender_type,
                'sender_name' => $m->sender_name,
                'sender_email' => $m->sender_email,
                'message' => $m->message,
                'is_read' => (bool) $m->is_read,
                'sent_at' => $m->sent_at ? Carbon::parse($m->sent_at)->toIso8601String() : $m->legacy_created_at?->toIso8601String(),
            ])->values()->all(),
        ]);
    }

    private function find(int $legacyId): LegacyConsultationApplication
    {
        return LegacyConsultationApplication::query()->where('legacy_id', $legacyId)->firstOrFail();
    }
}
