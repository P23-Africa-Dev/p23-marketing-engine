<?php

namespace App\Http\Controllers\Api\Legacy;

use App\Http\Controllers\Controller;
use App\Http\Resources\Legacy\EventResource;
use App\Legacy\BridgeFile;
use App\Legacy\LegacyActionRunner;
use App\Models\Legacy\LegacyEvent;
use App\Models\Legacy\LegacyEventClick;
use App\Models\Legacy\LegacyEventClickLog;
use App\Models\Legacy\LegacyEventFeedback;
use App\Models\Legacy\LegacyEventUpdateHistory;
use App\Models\Legacy\LegacySeat;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Content › Events (mirrors /admin/events). Reads from the mirror; creating,
 * editing, deleting and attendee emails run on the old site via the bridge.
 */
class EventController extends Controller
{
    public const BOOKING_FIELDS = [
        ['field' => 'name', 'label' => 'Full Name', 'required' => true],
        ['field' => 'email', 'label' => 'Email Address', 'required' => true],
        ['field' => 'phone', 'label' => 'Phone Number', 'required' => false],
        ['field' => 'job_title', 'label' => 'Job Title', 'required' => false],
        ['field' => 'organization', 'label' => 'Organization', 'required' => false],
        ['field' => 'location', 'label' => 'Location', 'required' => false],
        ['field' => 'industry', 'label' => 'Industry', 'required' => false],
        ['field' => 'expectations', 'label' => 'Expectations', 'required' => false],
        ['field' => 'referral_source', 'label' => 'How did you hear about us?', 'required' => false],
    ];

    private const TRANSLATABLE = ['title', 'subtitle', 'description', 'venue'];

    public function index(Request $request): AnonymousResourceCollection
    {
        $request->validate([
            'period' => ['nullable', 'in:upcoming,past'],
            'visibility' => ['nullable', 'in:public,private'],
            'display' => ['nullable', 'in:open_to_all,event_only,brn_only'],
            'search' => ['nullable', 'string', 'max:200'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $today = now()->toDateString();
        $perPage = min(100, max(1, (int) $request->integer('per_page', 12)));

        $query = LegacyEvent::query()
            ->withCount(['seats', 'feedback'])
            ->when($request->filled('visibility'), fn (Builder $q) => $q->where('visibility', $request->string('visibility')))
            ->when($request->filled('display'), fn (Builder $q) => $q->where('display', $request->string('display')))
            ->when($request->string('period')->toString() === 'upcoming', fn (Builder $q) => $q->where('event_date', '>=', $today))
            ->when($request->string('period')->toString() === 'past', fn (Builder $q) => $q->where('event_date', '<', $today))
            ->when($request->filled('search'), function (Builder $q) use ($request) {
                $term = '%'.addcslashes($request->string('search')->trim()->toString(), '%_\\').'%';
                $q->where(fn (Builder $w) => $w->where('title', 'like', $term)->orWhere('subtitle', 'like', $term)->orWhere('venue', 'like', $term));
            })
            // Same order as the old dashboard: upcoming first (soonest first), then past.
            ->orderByRaw('CASE WHEN event_date >= ? THEN 0 ELSE 1 END', [$today])
            ->orderByRaw('CASE WHEN event_date >= ? THEN event_date END ASC', [$today])
            ->orderByDesc('event_date')
            ->orderBy('event_time');

        return EventResource::collection($query->paginate($perPage)->withQueryString());
    }

    public function stats(): JsonResponse
    {
        $today = now()->toDateString();

        return response()->json(['data' => [
            'total' => LegacyEvent::query()->count(),
            'upcoming' => LegacyEvent::query()->where('event_date', '>=', $today)->count(),
            'past' => LegacyEvent::query()->where('event_date', '<', $today)->count(),
            'bookings' => LegacySeat::query()->count(),
            'feedback' => LegacyEventFeedback::query()->count(),
        ]]);
    }

    public function bookingFields(): JsonResponse
    {
        return response()->json(['data' => self::BOOKING_FIELDS]);
    }

    public function show(int $event): EventResource
    {
        return new EventResource($this->find($event)->loadCount(['seats', 'feedback']));
    }

    public function bookings(Request $request, int $event): JsonResponse
    {
        $this->find($event);
        $request->validate(['search' => ['nullable', 'string', 'max:200'], 'per_page' => ['nullable', 'integer', 'min:1', 'max:200']]);

        $page = $this->seatQuery($request, $event)->paginate(min(200, max(1, (int) $request->integer('per_page', 25))))->withQueryString();

        return response()->json([
            'data' => collect($page->items())->map(fn (LegacySeat $s) => $this->seatArray($s))->all(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $page->total()],
        ]);
    }

    public function exportBookings(Request $request, int $event): StreamedResponse
    {
        $model = $this->find($event);
        $query = $this->seatQuery($request, $event);

        return response()->streamDownload(function () use ($query) {
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF");
            fputcsv($out, ['Seat Code', 'Name', 'Email', 'Phone', 'Job Title', 'Organization', 'Location', 'Industry', 'Expectations', 'Referral Source', 'Booked At']);
            $query->chunk(500, function ($seats) use ($out) {
                foreach ($seats as $s) {
                    fputcsv($out, [$s->seat_code, $s->name, $s->email, $s->phone, $s->job_title, $s->organization, $s->location, $s->industry, $s->expectations, $s->referral_source, $s->legacy_created_at?->format('Y-m-d H:i:s')]);
                }
            });
            fclose($out);
        }, 'event-'.($model->slug ?: $event).'-bookings-'.now()->format('Y-m-d').'.csv', ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    public function feedback(int $event): JsonResponse
    {
        $this->find($event);

        $rows = LegacyEventFeedback::query()->where('event_id', $event)->orderByDesc('legacy_created_at')->get();
        $ratings = $rows->pluck('rating')->filter(fn ($r) => is_numeric($r))->map(fn ($r) => (float) $r);

        return response()->json([
            'data' => $rows->map(fn (LegacyEventFeedback $f) => [
                'id' => $f->legacy_id,
                'email' => $f->email,
                'rating' => $f->rating,
                'comments' => $f->comments,
                'created_at' => $f->legacy_created_at?->toIso8601String(),
            ])->all(),
            'meta' => ['count' => $rows->count(), 'average_rating' => $ratings->isNotEmpty() ? round($ratings->avg(), 2) : null],
        ]);
    }

    /**
     * Unique devices (by device identifier) + every click including revisits.
     */
    public function clicks(Request $request, int $event): JsonResponse
    {
        $this->find($event);
        $filter = $request->validate(['filter' => ['nullable', 'in:all,today,7days,30days']])['filter'] ?? 'all';

        $scope = function (Builder $q) use ($filter) {
            match ($filter) {
                'today' => $q->where('legacy_created_at', '>=', now()->startOfDay()),
                '7days' => $q->where('legacy_created_at', '>=', now()->subDays(7)),
                '30days' => $q->where('legacy_created_at', '>=', now()->subDays(30)),
                default => null,
            };
        };

        $unique = LegacyEventClick::query()->where('event_id', $event)->tap($scope)
            ->select('device_type', DB::raw('COUNT(DISTINCT device_identifier) as total'))
            ->groupBy('device_type')->pluck('total', 'device_type');

        return response()->json(['data' => [
            'filter' => $filter,
            'unique_clicks' => (int) LegacyEventClick::query()->where('event_id', $event)->tap($scope)->distinct()->count('device_identifier'),
            'mobile_clicks' => (int) ($unique['Mobile'] ?? 0),
            'desktop_clicks' => (int) ($unique['Desktop'] ?? 0),
            'all_clicks' => LegacyEventClickLog::query()->where('event_id', $event)->tap($scope)->count(),
        ]]);
    }

    public function updateHistory(int $event): JsonResponse
    {
        $this->find($event);

        return response()->json(['data' => LegacyEventUpdateHistory::query()->where('event_id', $event)
            ->orderByDesc('legacy_created_at')->limit(50)->get()
            ->map(fn ($h) => [
                'id' => $h->legacy_id,
                'changed_fields' => $h->changed_fields ?? [],
                'old_values' => (object) ($h->old_values ?? []),
                'new_values' => (object) ($h->new_values ?? []),
                'notifications_requested' => (bool) $h->notifications_requested,
                'notified_attendees_count' => (int) $h->notified_attendees_count,
                'created_at' => $h->legacy_created_at?->toIso8601String(),
            ])->all()]);
    }

    public function store(Request $request, LegacyActionRunner $runner): JsonResponse
    {
        $data = $this->validated($request, creating: true);
        $response = $runner->run($request->user(), 'events', 'POST', 'events', $data);

        return response()->json([
            'message' => 'Event created.',
            'data' => $this->freshResource($request, (int) ($response['data']['id'] ?? 0)),
        ], 201);
    }

    public function update(Request $request, int $event, LegacyActionRunner $runner): JsonResponse
    {
        $this->find($event);
        $data = $this->validated($request, creating: false);
        $response = $runner->run($request->user(), 'events', 'POST', "events/{$event}", $data);

        $notified = (int) ($response['notified'] ?? 0);
        $message = 'Event updated.';
        if ($data['notify_attendees']) {
            $message .= empty($response['changed_fields'])
                ? ' No attendee-facing changes were detected, so no update emails were sent.'
                : " Update emails sent to {$notified} attendee(s).";
        }

        return response()->json(['message' => $message, 'notified' => $notified, 'data' => $this->freshResource($request, $event)]);
    }

    public function destroy(Request $request, int $event, LegacyActionRunner $runner): JsonResponse
    {
        $this->find($event);
        $runner->run($request->user(), 'events', 'DELETE', "events/{$event}");

        return response()->json(['message' => 'Event deleted.']);
    }

    public function sendReminder(Request $request, int $event, LegacyActionRunner $runner): JsonResponse
    {
        $this->find($event);
        $type = $request->validate(['type' => ['required', 'in:24hr,15min']])['type'];
        $response = $runner->run($request->user(), 'events', 'POST', "events/{$event}/send-reminder", ['type' => $type]);

        return response()->json([
            'message' => $this->emailSummary('reminder', $response),
            'data' => $this->freshResource($request, $event),
        ]);
    }

    public function sendFeedback(Request $request, int $event, LegacyActionRunner $runner): JsonResponse
    {
        $this->find($event);
        $response = $runner->run($request->user(), 'events', 'POST', "events/{$event}/send-feedback");

        return response()->json(['message' => $this->emailSummary('feedback request', $response)]);
    }

    /**
     * @return array<string, mixed>
     */
    private function validated(Request $request, bool $creating): array
    {
        $fields = array_column(self::BOOKING_FIELDS, 'field');

        $data = $request->validate([
            'title' => ['required', 'string', 'max:255'],
            'subtitle' => ['nullable', 'string', 'max:255'],
            'description' => ['required', 'string'],
            'link' => ['nullable', 'url'],
            'event_date' => $creating ? ['required', 'date', 'after_or_equal:today'] : ['required', 'date'],
            'event_time' => ['required', 'date_format:H:i'],
            'venue' => ['required', 'string', 'max:255'],
            'visibility' => $creating ? ['required', 'in:public,private'] : ['prohibited'],
            'display' => ['required', 'in:open_to_all,event_only,brn_only'],
            'booking_fields' => ['nullable', 'array'],
            'booking_fields.*' => ['string', 'in:'.implode(',', $fields)],
            'image' => ['nullable', 'image', 'mimes:jpeg,png,jpg,gif', 'max:2048'],
            'remove_image' => ['nullable', 'boolean'],
            'notify_attendees' => ['nullable', 'boolean'],
            'translations' => ['nullable'],
        ], [
            'event_date.after_or_equal' => 'Event date cannot be in the past.',
            'link.url' => 'Please enter a valid URL (e.g., https://example.com).',
            'image.max' => 'Image size cannot exceed 2MB.',
        ]);

        $payload = collect($data)->only(['title', 'subtitle', 'description', 'link', 'event_date', 'event_time', 'venue', 'visibility', 'display'])->all();
        $payload['booking_fields'] = array_values(array_unique(array_merge(['name', 'email'], $data['booking_fields'] ?? [])));
        $payload['translations'] = BridgeFile::translations($request->input('translations'), self::TRANSLATABLE);
        $payload['image'] = BridgeFile::encode($request->file('image'));

        if (! $creating) {
            $payload['remove_image'] = $request->boolean('remove_image');
            $payload['notify_attendees'] = $request->boolean('notify_attendees');
        }

        return array_filter($payload, fn ($v) => $v !== null);
    }

    /**
     * @param  array<string, mixed>  $response
     */
    private function emailSummary(string $kind, array $response): string
    {
        $sent = (int) ($response['sent'] ?? 0);
        $failed = (int) ($response['failed'] ?? 0);

        return $failed > 0
            ? "Sent {$sent} {$kind} email(s), {$failed} failed."
            : "Sent {$sent} {$kind} email(s).";
    }

    /**
     * @return array<string, mixed>|null
     */
    private function freshResource(Request $request, int $legacyId): ?array
    {
        $event = LegacyEvent::query()->where('legacy_id', $legacyId)->withCount(['seats', 'feedback'])->first();

        return $event ? (new EventResource($event))->toArray($request) : null;
    }

    /**
     * @return Builder<LegacySeat>
     */
    private function seatQuery(Request $request, int $event): Builder
    {
        return LegacySeat::query()->where('event_id', $event)
            ->when($request->filled('search'), function (Builder $q) use ($request) {
                $term = '%'.addcslashes($request->string('search')->trim()->toString(), '%_\\').'%';
                $q->where(fn (Builder $w) => $w->where('name', 'like', $term)->orWhere('email', 'like', $term)
                    ->orWhere('organization', 'like', $term)->orWhere('seat_code', 'like', $term));
            })
            ->orderByDesc('legacy_created_at')->orderByDesc('legacy_id');
    }

    /**
     * @return array<string, mixed>
     */
    private function seatArray(LegacySeat $s): array
    {
        return [
            'id' => $s->legacy_id,
            'seat_code' => $s->seat_code,
            'name' => $s->name,
            'email' => $s->email,
            'phone' => $s->phone,
            'job_title' => $s->job_title,
            'organization' => $s->organization,
            'location' => $s->location,
            'industry' => $s->industry,
            'expectations' => $s->expectations,
            'referral_source' => $s->referral_source,
            'created_at' => $s->legacy_created_at?->toIso8601String(),
        ];
    }

    private function find(int $legacyId): LegacyEvent
    {
        return LegacyEvent::query()->where('legacy_id', $legacyId)->firstOrFail();
    }
}
