<?php

namespace App\Http\Controllers\Api\Legacy;

use App\Http\Controllers\Controller;
use App\Http\Resources\Legacy\ContactSubmissionResource;
use App\Legacy\LegacyActionRunner;
use App\Models\Legacy\LegacyContactSubmission;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Content › Contact submissions (mirrors the old dashboard's /admin/contact).
 * Reads come from the mirror; deletes run on the old site via the bridge.
 */
class ContactSubmissionController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $this->validateFilters($request);

        $perPage = min(100, max(1, (int) $request->integer('per_page', 15)));

        return ContactSubmissionResource::collection(
            $this->filtered($request)->paginate($perPage)->withQueryString()
        );
    }

    public function stats(): JsonResponse
    {
        $base = fn () => LegacyContactSubmission::query();
        $today = now()->startOfDay();

        return response()->json(['data' => [
            'total_contacts' => $base()->count(),
            'total_submitted' => $base()->where('status', 'submitted')->count(),
            'total_drafts' => $base()->where('status', 'draft')->count(),
            'today_contacts' => $base()->where('legacy_created_at', '>=', $today)->count(),
            'today_drafts' => $base()->where('status', 'draft')->where('draft_created_at', '>=', $today)->count(),
            'this_week_contacts' => $base()->whereBetween('legacy_created_at', [now()->startOfWeek(), now()->endOfWeek()])->count(),
            'this_month_contacts' => $base()->where('legacy_created_at', '>=', now()->startOfMonth())->count(),
            'active_drafts' => $base()->where('status', 'draft')->where('last_activity_at', '>=', now()->subDay())->count(),
            'services' => $base()->whereNotNull('services')->pluck('services')->flatten()->filter()->unique()->sort()->values(),
        ]]);
    }

    public function show(int $contact): ContactSubmissionResource
    {
        return new ContactSubmissionResource($this->find($contact));
    }

    /**
     * Admin only (same rule as the old dashboard).
     */
    public function destroy(Request $request, int $contact, LegacyActionRunner $runner): JsonResponse
    {
        $this->find($contact);
        $runner->run($request->user(), 'contact_submissions', 'DELETE', "contacts/{$contact}");

        return response()->json(['message' => 'Contact submission deleted.']);
    }

    public function bulkDestroy(Request $request, LegacyActionRunner $runner): JsonResponse
    {
        $validated = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:500'],
            'ids.*' => ['integer', 'distinct'],
        ]);

        $response = $runner->run($request->user(), 'contact_submissions', 'POST', 'contacts/bulk-delete', ['ids' => $validated['ids']]);
        $deleted = $response['deleted'] ?? [];

        return response()->json([
            'message' => 'Deleted '.count($deleted).' contact submission(s).',
            'data' => ['deleted' => $deleted],
        ]);
    }

    /**
     * CSV with the same columns as the old dashboard export; honours filters.
     */
    public function export(Request $request): StreamedResponse
    {
        $this->validateFilters($request);
        $query = $this->filtered($request);

        return response()->streamDownload(function () use ($query) {
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF"); // UTF-8 BOM so Excel shows accents correctly
            fputcsv($out, ['ID', 'Name', 'Company Name', 'Email', 'Phone', 'Country Code', 'Budget Range', 'Services',
                'Message', 'IP Address', 'User Agent', 'Email Sent At', 'Submitted At', 'Status']);

            $query->chunk(500, function ($contacts) use ($out) {
                foreach ($contacts as $c) {
                    fputcsv($out, [
                        $c->legacy_id,
                        $c->name,
                        $c->company_name,
                        $c->email,
                        $c->phone,
                        $c->country_code,
                        $c->budget_range ? '$'.number_format((float) $c->budget_range) : '',
                        is_array($c->services) ? implode(', ', $c->services) : (string) $c->services,
                        $c->message,
                        $c->ip_address,
                        $c->user_agent,
                        $c->email_sent_at?->format('Y-m-d H:i:s'),
                        $c->legacy_created_at?->format('Y-m-d H:i:s'),
                        $c->status,
                    ]);
                }
            });

            fclose($out);
        }, 'contact-submissions-'.now()->format('Y-m-d-His').'.csv', ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    private function validateFilters(Request $request): void
    {
        $request->validate([
            'status' => ['nullable', 'in:draft,submitted'],
            'search' => ['nullable', 'string', 'max:200'],
            'date_from' => ['nullable', 'date'],
            'date_to' => ['nullable', 'date', 'after_or_equal:date_from'],
            'service' => ['nullable', 'string', 'max:200'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);
    }

    /**
     * @return Builder<LegacyContactSubmission>
     */
    private function filtered(Request $request): Builder
    {
        return LegacyContactSubmission::query()
            ->when($request->filled('status'), fn (Builder $q) => $q->where('status', $request->string('status')))
            ->when($request->filled('search'), function (Builder $q) use ($request) {
                $term = '%'.addcslashes($request->string('search')->trim()->toString(), '%_\\').'%';
                $q->where(fn (Builder $w) => $w
                    ->where('name', 'like', $term)
                    ->orWhere('company_name', 'like', $term)
                    ->orWhere('email', 'like', $term)
                    ->orWhere('phone', 'like', $term)
                    ->orWhere('country_code', 'like', $term)
                    ->orWhere('budget_range', 'like', $term)
                    ->orWhere('message', 'like', $term));
            })
            ->when($request->filled('date_from'), fn (Builder $q) => $q->where('legacy_created_at', '>=', $request->date('date_from')->startOfDay()))
            ->when($request->filled('date_to'), fn (Builder $q) => $q->where('legacy_created_at', '<=', $request->date('date_to')->endOfDay()))
            ->when($request->filled('service'), fn (Builder $q) => $q->whereJsonContains('services', $request->string('service')->toString()))
            ->orderByDesc('legacy_created_at')
            ->orderByDesc('legacy_id');
    }

    private function find(int $legacyId): LegacyContactSubmission
    {
        return LegacyContactSubmission::query()->where('legacy_id', $legacyId)->firstOrFail();
    }
}
