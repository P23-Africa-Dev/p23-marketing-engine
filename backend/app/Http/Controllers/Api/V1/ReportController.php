<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Reports\ReportRun;
use App\Models\Reports\SavedReport;
use App\Services\Reports\ReportCatalog;
use App\Services\Reports\ReportService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Reports (/reports): the catalogue, saved and scheduled reports, and the
 * history of generated files. Admins and supervisors.
 */
class ReportController extends Controller
{
    public function __construct(private readonly ReportService $reports) {}

    public function index(): JsonResponse
    {
        $org = $this->reports->orgId();
        $saved = SavedReport::query()->where('organization_id', $org)->with('owner:id,name')->orderBy('name')->get();
        $runs = ReportRun::query()->where('organization_id', $org)->with('user:id,name')->latest('id')->limit(50)->get();

        return $this->ok([
            'catalog' => collect(ReportCatalog::kinds())->map(fn ($k, $key) => ['kind' => $key] + $k)->values(),
            'saved' => $saved->map(fn (SavedReport $r) => $this->savedJson($r))->values(),
            'runs' => $runs->map(fn (ReportRun $r) => $this->runJson($r))->values(),
            'scheduleTimezone' => (string) config('reporting.schedule_timezone', 'Africa/Lagos'),
            'historyDays' => (int) config('reporting.report_history_days', 90),
        ]);
    }

    public function generate(Request $request): JsonResponse
    {
        $data = $request->validate(['kind' => ['required', 'string'], 'range' => ['required', 'string'], 'options' => ['sometimes', 'array']]);
        $run = $this->reports->run($request->user(), $data['kind'], $data['range'], $data['options'] ?? []);

        return $this->ok($this->runJson($run), $run->status === 'ready' ? 'Report ready' : 'The report could not be generated', $run->status === 'ready' ? 201 : 500);
    }

    public function store(Request $request): JsonResponse
    {
        $report = $this->reports->save($request->user(), $request->all());

        return $this->ok($this->savedJson($report->load('owner:id,name')), 'Report saved', 201);
    }

    public function update(Request $request, int $report): JsonResponse
    {
        $saved = $this->reports->save($request->user(), $request->all(), $this->findSaved($report));

        return $this->ok($this->savedJson($saved->load('owner:id,name')), 'Report saved');
    }

    public function destroy(int $report): JsonResponse
    {
        $this->findSaved($report)->delete();

        return $this->ok(null, 'Report deleted');
    }

    public function runSaved(Request $request, int $report): JsonResponse
    {
        $saved = $this->findSaved($report);
        $run = $this->reports->run($request->user(), $saved->kind, $saved->range, (array) $saved->options, 'manual', $saved);

        return $this->ok($this->runJson($run), $run->status === 'ready' ? 'Report ready' : 'The report could not be generated', $run->status === 'ready' ? 201 : 500);
    }

    public function download(int $run): JsonResponse|StreamedResponse
    {
        $row = ReportRun::query()->where('organization_id', $this->reports->orgId())->findOrFail($run);
        $csv = $this->reports->contents($row);
        if ($csv === null) {
            return response()->json(['success' => false, 'message' => 'This file is no longer available. Generate the report again.', 'errors' => null, 'data' => null], 410);
        }

        return response()->streamDownload(fn () => print ($csv), (string) $row->filename,
            ['Content-Type' => 'text/csv; charset=UTF-8', 'Cache-Control' => 'no-store']);
    }

    private function findSaved(int $id): SavedReport
    {
        return SavedReport::query()->where('organization_id', $this->reports->orgId())->findOrFail($id);
    }

    /** @return array<string, mixed> */
    private function savedJson(SavedReport $r): array
    {
        return [
            'id' => $r->id, 'name' => $r->name, 'kind' => $r->kind, 'range' => $r->range, 'options' => (object) ($r->options ?? []),
            'schedule' => $r->schedule, 'scheduleDay' => $r->schedule_day, 'scheduleHour' => $r->schedule_hour,
            'recipients' => $r->recipients ?? [], 'owner' => $r->owner ? ['id' => $r->owner->id, 'name' => $r->owner->name] : null,
            'nextRunAt' => $r->next_run_at?->toIso8601String(), 'lastRunAt' => $r->last_run_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private function runJson(ReportRun $r): array
    {
        return [
            'id' => $r->id, 'savedReportId' => $r->saved_report_id, 'name' => $r->name, 'kind' => $r->kind, 'range' => $r->range,
            'trigger' => $r->trigger, 'status' => $r->status, 'filename' => $r->filename, 'bytes' => $r->bytes,
            'emailedTo' => $r->emailed_to ?? [], 'error' => $r->error, 'by' => $r->user?->name,
            'createdAt' => $r->created_at?->toIso8601String(),
        ];
    }

    private function ok(mixed $data, string $message = '', int $status = 200): JsonResponse
    {
        return response()->json(['success' => $status < 400, 'message' => $message, 'errors' => null, 'data' => $data], $status);
    }
}
