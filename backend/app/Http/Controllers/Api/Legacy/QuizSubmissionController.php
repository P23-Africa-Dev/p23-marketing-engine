<?php

namespace App\Http\Controllers\Api\Legacy;

use App\Http\Controllers\Controller;
use App\Http\Resources\Legacy\QuizSubmissionResource;
use App\Models\Legacy\LegacyQuizSubmission;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Applications › Readiness assessments: finished African Market Entry
 * Readiness Assessments from the website. Read-only (the website has no
 * bridge actions for them); each one also becomes a CRM lead via the intake.
 */
class QuizSubmissionController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $this->validateFilters($request);

        $perPage = min(100, max(1, (int) $request->integer('per_page', 20)));

        return QuizSubmissionResource::collection($this->filtered($request)->paginate($perPage)->withQueryString());
    }

    public function stats(): JsonResponse
    {
        $base = fn () => LegacyQuizSubmission::query();

        return response()->json(['data' => [
            'total' => $base()->count(),
            'today' => $base()->where('legacy_created_at', '>=', now()->startOfDay())->count(),
            'this_week' => $base()->whereBetween('legacy_created_at', [now()->startOfWeek(), now()->endOfWeek()])->count(),
            'this_month' => $base()->where('legacy_created_at', '>=', now()->startOfMonth())->count(),
            'average_percentage' => ($avg = $base()->whereNotNull('percentage')->avg('percentage')) !== null ? (int) round((float) $avg) : null,
            'by_tier' => collect(LegacyQuizSubmission::TIERS)->map(fn (string $name, string $id) => [
                'id' => $id,
                'name' => $name,
                'count' => $base()->where('tier_id', $id)->count(),
            ])->values(),
        ]]);
    }

    public function show(int $assessment): QuizSubmissionResource
    {
        return new QuizSubmissionResource(LegacyQuizSubmission::query()->where('legacy_id', $assessment)->firstOrFail());
    }

    public function export(Request $request): StreamedResponse
    {
        $this->validateFilters($request);
        $query = $this->filtered($request);

        return response()->streamDownload(function () use ($query) {
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF"); // UTF-8 BOM so Excel shows accents correctly
            fputcsv($out, ['ID', 'Name', 'Email', 'Phone', 'Company', 'Website', 'Role', 'Industry', 'Target Markets',
                'Score', 'Max Score', 'Percentage', 'Tier', 'Biggest Risk', 'Category 5 N/A', 'Expansion Plans', 'Locale', 'Submitted At']);

            $query->chunk(500, function ($rows) use ($out) {
                foreach ($rows as $q) {
                    fputcsv($out, [
                        $q->legacy_id,
                        $q->full_name,
                        $q->email,
                        $q->phone,
                        $q->company_name,
                        $q->website,
                        $q->role,
                        $q->industry,
                        implode(', ', $q->markets()),
                        $q->total_score,
                        $q->max_score,
                        $q->percentage !== null ? $q->percentage.'%' : '',
                        $q->tier_name,
                        $q->biggest_risk_category,
                        $q->cat5_na ? 'Yes' : 'No',
                        $q->expansion_plans,
                        $q->locale,
                        $q->legacy_created_at?->format('Y-m-d H:i:s'),
                    ]);
                }
            });

            fclose($out);
        }, 'readiness-assessments-'.now()->format('Y-m-d-His').'.csv', ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    private function validateFilters(Request $request): void
    {
        $request->validate([
            'tier' => ['nullable', 'in:'.implode(',', array_keys(LegacyQuizSubmission::TIERS))],
            'search' => ['nullable', 'string', 'max:200'],
            'date_from' => ['nullable', 'date'],
            'date_to' => ['nullable', 'date', 'after_or_equal:date_from'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);
    }

    /**
     * @return Builder<LegacyQuizSubmission>
     */
    private function filtered(Request $request): Builder
    {
        return LegacyQuizSubmission::query()
            ->when($request->filled('tier'), fn (Builder $q) => $q->where('tier_id', $request->string('tier')))
            ->when($request->filled('search'), function (Builder $q) use ($request) {
                $term = '%'.addcslashes($request->string('search')->trim()->toString(), '%_\\').'%';
                $q->where(fn (Builder $w) => $w
                    ->where('full_name', 'like', $term)
                    ->orWhere('email', 'like', $term)
                    ->orWhere('company_name', 'like', $term)
                    ->orWhere('industry', 'like', $term)
                    ->orWhere('role', 'like', $term)
                    ->orWhere('biggest_risk_category', 'like', $term));
            })
            ->when($request->filled('date_from'), fn (Builder $q) => $q->where('legacy_created_at', '>=', $request->date('date_from')->startOfDay()))
            ->when($request->filled('date_to'), fn (Builder $q) => $q->where('legacy_created_at', '<=', $request->date('date_to')->endOfDay()))
            ->orderByDesc('legacy_created_at')
            ->orderByDesc('legacy_id');
    }
}
