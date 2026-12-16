<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\Dashboard\DashboardActivityFeed;
use App\Services\Dashboard\ExecutiveDashboardExport;
use App\Services\Dashboard\ExecutiveDashboardService;
use App\Support\Reporting\MetricDefinitions;
use App\Support\Reporting\ReportingPeriod;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Executive dashboard (/dashboard): GET /api/v1/dashboard/executive, its CSV
 * export, and the full activity feed behind "See all". Envelope:
 * { success, message, errors, data }. Contract: docs/dashboard.md.
 */
class DashboardController extends Controller
{
    /** Response format version (bump when fields change; part of the cache key). */
    private const SHAPE = 'gbp1';

    public function __construct(
        private readonly ExecutiveDashboardService $dashboard,
        private readonly DashboardActivityFeed $feed,
        private readonly ExecutiveDashboardExport $export,
    ) {}

    public function executive(Request $request): JsonResponse
    {
        if ($error = $this->invalid($request)) {
            return $error;
        }
        [$range, $revPeriod] = $this->periods($request);

        return response()->json([
            'success' => true, 'message' => '', 'errors' => null,
            'data' => $this->data($request->user(), $range, $revPeriod),
        ]);
    }

    public function export(Request $request): JsonResponse|StreamedResponse
    {
        if ($error = $this->invalid($request)) {
            return $error;
        }
        [$range, $revPeriod] = $this->periods($request);
        $data = $this->data($request->user(), $range, $revPeriod);
        $filename = 'p23-executive-growth-report-'.$range.'-'.CarbonImmutable::parse($data['generatedAt'])->format('Y-m-d').'.csv';

        return response()->streamDownload(function () use ($data) {
            echo $this->export->csv($data);
        }, $filename, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Cache-Control' => 'no-store',
        ]);
    }

    /** The full Recent Activity feed: ?range=30d&category=Deal&page=1&per_page=25 */
    public function activity(Request $request): JsonResponse
    {
        $errors = [];
        $range = (string) $request->query('range', '30d');
        if (! ReportingPeriod::isValid($range)) {
            $errors['range'] = ['Expected 7d, 30d, 90d or 1y'];
        }
        $category = $request->query('category');
        if ($category !== null && $category !== '' && ! in_array($category, DashboardActivityFeed::CATEGORIES, true)) {
            $errors['category'] = ['Expected Lead, Opportunity, Deal or Programme'];
        }
        if ($errors !== []) {
            return $this->fail($errors);
        }
        $perPage = max(5, min(100, (int) $request->query('per_page', 25)));
        $page = max(1, (int) $request->query('page', 1));
        $period = ReportingPeriod::fromKey($range);

        $all = $this->feed->events($request->user(), $period->start, $period->end, $category ?: null, 2000);
        $items = $all->slice(($page - 1) * $perPage, $perPage)
            ->map(fn ($e) => $this->dashboard->activityItem($e, $period->end))->values()->all();

        return response()->json(['success' => true, 'message' => '', 'errors' => null, 'data' => [
            'range' => $period->key,
            'period' => ['start' => $period->start->toIso8601String(), 'end' => $period->end->toIso8601String(), 'label' => $period->description()],
            'items' => $items,
            'pagination' => ['page' => $page, 'perPage' => $perPage, 'total' => $all->count(), 'lastPage' => max(1, (int) ceil($all->count() / $perPage))],
            'definition' => MetricDefinitions::all()['activity'],
        ]]);
    }

    /** @return array<string, mixed> */
    private function data(User $user, string $range, string $revPeriod): array
    {
        $build = fn () => $this->dashboard->build($user, $range, $revPeriod) + ['definitions' => MetricDefinitions::all()];
        $seconds = (int) config('reporting.cache_seconds', 60);
        if ($seconds <= 0) {
            return $build();
        }
        // SHAPE changes whenever the response format does, so a deploy never serves a stale shape.
        $key = sprintf('dashboard:executive:%s:%d:%s:%s:%s:v%d', self::SHAPE, $user->id, $user->primaryRole(), $range, $revPeriod, (int) Cache::get('reporting:version', 0));

        return Cache::remember($key, $seconds, $build);
    }

    /** @return array{0: string, 1: string} */
    private function periods(Request $request): array
    {
        return [strtolower((string) $request->query('range', '30d')), strtoupper((string) $request->query('revPeriod', '30D'))];
    }

    private function invalid(Request $request): ?JsonResponse
    {
        $errors = [];
        if (! ReportingPeriod::isValid((string) $request->query('range', '30d')) || ! preg_match('/^(7d|30d|90d|1y)$/', (string) $request->query('range', '30d'))) {
            $errors['range'] = ['Expected 7d, 30d, 90d or 1y'];
        }
        if (! preg_match('/^(7D|30D|90D|1Y)$/', (string) $request->query('revPeriod', '30D'))) {
            $errors['revPeriod'] = ['Expected 7D, 30D, 90D or 1Y'];
        }

        return $errors === [] ? null : $this->fail($errors);
    }

    /** @param array<string, list<string>> $errors */
    private function fail(array $errors): JsonResponse
    {
        return response()->json(['success' => false, 'message' => 'Invalid period', 'errors' => $errors, 'data' => null], 422);
    }
}
