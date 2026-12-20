<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Services\Insights\InsightsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Insights (/insights): GET /api/v1/insights?range=90d, and the recent
 * "What changed" alerts the dashboard shows. Admins and supervisors.
 */
class InsightsController extends Controller
{
    public function __construct(private readonly InsightsService $insights) {}

    public function index(Request $request): JsonResponse
    {
        $range = strtolower((string) $request->query('range', '90d'));
        if (! in_array($range, InsightsService::RANGES, true)) {
            return response()->json(['success' => false, 'message' => 'Invalid filters', 'errors' => ['range' => ['Expected 30d, 90d or 1y']], 'data' => null], 422);
        }

        return $this->ok($this->insights->build($request->user(), $range));
    }

    public function anomalies(): JsonResponse
    {
        return $this->ok(['items' => $this->insights->anomalies(days: 7)]);
    }

    private function ok(mixed $data): JsonResponse
    {
        return response()->json(['success' => true, 'message' => '', 'errors' => null, 'data' => $data]);
    }
}
