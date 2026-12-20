<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Services\Analytics\AnalyticsData;
use App\Services\Campaigns\CampaignExport;
use App\Services\Campaigns\CampaignReportService;
use App\Services\Campaigns\CampaignService;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Campaigns (/campaigns): GET /api/v1/campaigns?range=all&attribution=last,
 * its CSV export, and create / change / delete. Admins and supervisors.
 */
class CampaignController extends Controller
{
    public function __construct(
        private readonly CampaignReportService $report,
        private readonly CampaignService $campaigns,
        private readonly CampaignExport $export,
    ) {}

    public function index(Request $request): JsonResponse
    {
        if ($error = $this->invalid($request)) {
            return $error;
        }

        return $this->ok($this->report->build($request->user(), ...$this->params($request)));
    }

    public function export(Request $request): JsonResponse|StreamedResponse
    {
        if ($error = $this->invalid($request)) {
            return $error;
        }
        $data = $this->report->build($request->user(), ...$this->params($request));
        $filename = 'p23-campaigns-'.$data['meta']['range'].'-'.CarbonImmutable::parse($data['meta']['generatedAt'])->format('Y-m-d').'.csv';

        return response()->streamDownload(fn () => print ($this->export->csv($data)), $filename,
            ['Content-Type' => 'text/csv; charset=UTF-8', 'Cache-Control' => 'no-store']);
    }

    public function store(Request $request): JsonResponse
    {
        $campaign = $this->campaigns->create($request->user(), $request->all());

        return $this->ok(['id' => $campaign->id], 'Campaign added', 201);
    }

    public function update(Request $request, int $campaign): JsonResponse
    {
        $updated = $this->campaigns->update($this->campaigns->find($campaign), $request->all());

        return $this->ok(['id' => $updated->id], 'Campaign saved');
    }

    public function destroy(int $campaign): JsonResponse
    {
        $this->campaigns->delete($this->campaigns->find($campaign));

        return $this->ok(null, 'Campaign deleted');
    }

    /** @return array{0: string, 1: string} */
    private function params(Request $request): array
    {
        return [strtolower((string) $request->query('range', 'all')), strtolower((string) $request->query('attribution', 'last'))];
    }

    private function invalid(Request $request): ?JsonResponse
    {
        [$range, $attribution] = $this->params($request);
        $errors = [];
        if (! in_array($range, AnalyticsData::RANGES, true)) {
            $errors['range'] = ['Expected 7d, 30d, 90d, 1y or all'];
        }
        if (! in_array($attribution, CampaignReportService::ATTRIBUTIONS, true)) {
            $errors['attribution'] = ['Expected first or last'];
        }

        return $errors === [] ? null
            : response()->json(['success' => false, 'message' => 'Invalid filters', 'errors' => $errors, 'data' => null], 422);
    }

    private function ok(mixed $data, string $message = '', int $status = 200): JsonResponse
    {
        return response()->json(['success' => true, 'message' => $message, 'errors' => null, 'data' => $data], $status);
    }
}
