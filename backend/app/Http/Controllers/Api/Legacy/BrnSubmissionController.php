<?php

namespace App\Http\Controllers\Api\Legacy;

use App\Http\Controllers\Controller;
use App\Http\Resources\Legacy\BrnSubmissionResource;
use App\Legacy\LegacyActionRunner;
use App\Models\Legacy\LegacyBrnSubmission;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

/**
 * Applications › BRN (NOEL54) applications (mirrors /admin/brn).
 * Approve / decline / delete run on the old site, which sends the emails.
 */
class BrnSubmissionController extends Controller
{
    public const TIERS = ['silver', 'gold', 'platinum'];

    public function index(Request $request): AnonymousResourceCollection
    {
        $request->validate([
            'status' => ['nullable', 'in:pending,approved,declined'],
            'tier' => ['nullable', 'in:'.implode(',', self::TIERS)],
            'search' => ['nullable', 'string', 'max:200'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $perPage = min(100, max(1, (int) $request->integer('per_page', 20)));

        $query = LegacyBrnSubmission::query()
            ->when($request->filled('status'), function (Builder $q) use ($request) {
                // Old rows may have a null status, which the old UI shows as pending.
                $request->string('status')->toString() === 'pending'
                    ? $q->where(fn (Builder $w) => $w->where('status', 'pending')->orWhereNull('status'))
                    : $q->where('status', $request->string('status'));
            })
            ->when($request->filled('tier'), fn (Builder $q) => $q->where('tier', $request->string('tier')))
            ->when($request->filled('search'), function (Builder $q) use ($request) {
                $term = '%'.addcslashes($request->string('search')->trim()->toString(), '%_\\').'%';
                $q->where(fn (Builder $w) => $w
                    ->where('full_name', 'like', $term)
                    ->orWhere('name', 'like', $term)
                    ->orWhere('email', 'like', $term)
                    ->orWhere('company_name', 'like', $term)
                    ->orWhere('country', 'like', $term)
                    ->orWhere('industry', 'like', $term));
            })
            ->orderByDesc('legacy_created_at')
            ->orderByDesc('legacy_id');

        return BrnSubmissionResource::collection($query->paginate($perPage)->withQueryString());
    }

    public function stats(): JsonResponse
    {
        $base = fn () => LegacyBrnSubmission::query();

        return response()->json(['data' => [
            'total' => $base()->count(),
            'pending' => $base()->where(fn (Builder $w) => $w->where('status', 'pending')->orWhereNull('status'))->count(),
            'approved' => $base()->where('status', 'approved')->count(),
            'declined' => $base()->where('status', 'declined')->count(),
            'by_tier' => collect(self::TIERS)->mapWithKeys(fn (string $tier) => [
                $tier => $base()->where('status', 'approved')->where('tier', $tier)->count(),
            ]),
        ]]);
    }

    public function show(int $brn): BrnSubmissionResource
    {
        return new BrnSubmissionResource($this->find($brn));
    }

    public function approve(Request $request, int $brn, LegacyActionRunner $runner): JsonResponse
    {
        $validated = $request->validate(['tier' => ['required', 'in:'.implode(',', self::TIERS)]]);
        $this->find($brn);

        $response = $runner->run($request->user(), 'brn_submissions', 'POST', "brn/{$brn}/approve", ['tier' => $validated['tier']]);

        return $this->actionResponse($request, $brn, $response, 'Approved as '.ucfirst($validated['tier']).' member.');
    }

    public function decline(Request $request, int $brn, LegacyActionRunner $runner): JsonResponse
    {
        $this->find($brn);

        $response = $runner->run($request->user(), 'brn_submissions', 'POST', "brn/{$brn}/decline");

        return $this->actionResponse($request, $brn, $response, 'Application declined.');
    }

    public function destroy(Request $request, int $brn, LegacyActionRunner $runner): JsonResponse
    {
        $this->find($brn);
        $runner->run($request->user(), 'brn_submissions', 'DELETE', "brn/{$brn}");

        return response()->json(['message' => 'BRN application deleted.']);
    }

    /**
     * @param  array<string, mixed>  $response
     */
    private function actionResponse(Request $request, int $brn, array $response, string $message): JsonResponse
    {
        $emailSent = (bool) ($response['email_sent'] ?? false);

        return response()->json([
            'message' => $emailSent ? $message.' Email sent.' : $message.' The email could not be sent — please follow up manually.',
            'email_sent' => $emailSent,
            'data' => (new BrnSubmissionResource($this->find($brn)))->toArray($request),
        ]);
    }

    private function find(int $legacyId): LegacyBrnSubmission
    {
        return LegacyBrnSubmission::query()->where('legacy_id', $legacyId)->firstOrFail();
    }
}
