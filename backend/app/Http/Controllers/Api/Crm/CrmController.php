<?php

namespace App\Http\Controllers\Api\Crm;

use App\Http\Controllers\Controller;
use App\Http\Resources\LeadResource;
use App\Models\Crm\CrmLead;
use App\Models\Lead;
use App\Services\Crm\CrmAutomationService;
use App\Services\Crm\CrmDuplicateService;
use App\Services\Crm\CrmLeadService;
use App\Support\CustomerEngines;
use App\Support\OrgContext;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Native CRM API in the envelope the dashboard expects:
 * { success, message, errors, data } (lib/api/native-crm.ts).
 */
class CrmController extends Controller
{
    public function __construct(
        private readonly CrmLeadService $crm,
        private readonly CrmAutomationService $automation,
    ) {}

    private function ok(mixed $data, int $status = 200, string $message = ''): JsonResponse
    {
        return response()->json(['success' => true, 'message' => $message, 'errors' => null, 'data' => $data], $status);
    }

    /**
     * @return array<string, mixed>
     */
    private function leadRules(bool $creating): array
    {
        return [
            'pipeline_id' => ['sometimes', 'nullable', 'integer'],
            'name' => [$creating ? 'required_without:contacts' : 'sometimes', 'nullable', 'string', 'max:255'],
            'email' => ['sometimes', 'nullable', 'email', 'max:255'],
            'phone' => ['sometimes', 'nullable', 'string', 'max:40'],
            'mobile' => ['sometimes', 'nullable', 'string', 'max:40'],
            'location' => ['sometimes', 'nullable', 'string', 'max:255'],
            'contacts' => ['sometimes', 'nullable', 'array', 'max:50'],
            'contacts.*.name' => ['required_with:contacts', 'nullable', 'string', 'max:255'],
            'contacts.*.email' => ['sometimes', 'nullable', 'email', 'max:255'],
            'contacts.*.phone' => ['sometimes', 'nullable', 'string', 'max:40'],
            'contacts.*.location' => ['sometimes', 'nullable', 'string', 'max:255'],
            'contacts.*.position' => ['sometimes', 'nullable', 'string', 'max:120'],
            'contacts.*.profile_urls' => ['sometimes', 'nullable', 'array'],
            'company_name' => ['sometimes', 'nullable', 'string', 'max:255'],
            'company_email' => ['sometimes', 'nullable', 'email', 'max:255'],
            'website' => ['sometimes', 'nullable', 'string', 'max:255'],
            'position' => ['sometimes', 'nullable', 'string', 'max:120'],
            'industry' => ['sometimes', 'nullable', 'string', 'max:120'],
            'profile_urls' => ['sometimes', 'nullable', 'array', 'max:20'],
            'profile_urls.*' => ['nullable', 'string', 'max:2048'],
            'source' => ['sometimes', 'nullable', 'string', 'max:120'],
            'channel' => ['sometimes', 'nullable', 'string', 'max:40'],
            'status' => ['sometimes', 'nullable', 'string', 'max:120'],
            'priority' => ['sometimes', 'nullable', Rule::in(CrmLead::PRIORITIES)],
            'budget_amount' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'budget_currency' => ['sometimes', 'nullable', 'string', 'size:3'],
            'budget' => ['sometimes', 'nullable', 'string', 'max:64'],
            'next_action' => ['sometimes', 'nullable', 'string', 'max:255'],
            'last_interaction' => ['sometimes', 'nullable', 'string', 'max:255'],
            'last_interaction_at' => ['sometimes', 'nullable', 'date'],
            'assigned_to_user_id' => ['sometimes', 'nullable', 'integer', 'exists:users,id'],
            'converted_at' => ['sometimes', 'nullable', 'date'],
            'engine' => ['sometimes', 'nullable', 'string', Rule::in(CustomerEngines::slugs())],
            'meta' => ['sometimes', 'nullable', 'array'],
            'primary_interest' => ['sometimes', 'nullable', 'array'],
            'interests' => ['sometimes', 'nullable', 'array'],
            'summary' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'custom_fields' => ['sometimes', 'nullable', 'array'],
            'company_id' => ['sometimes'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function listFilters(Request $request): array
    {
        return $request->validate([
            'status' => ['sometimes', 'nullable', 'string', 'max:120'],
            'priority' => ['sometimes', 'nullable', 'string', 'max:40'],
            'industry' => ['sometimes', 'nullable', 'string', 'max:120'],
            'pipeline_id' => ['sometimes', 'nullable'],
            'source' => ['sometimes', 'nullable', 'string', 'max:120'],
            'search' => ['sometimes', 'nullable', 'string', 'max:255'],
            'assigned_to_user_id' => ['sometimes', 'nullable'],
            'created_by_user_id' => ['sometimes', 'nullable'],
            'created_from' => ['sometimes', 'nullable', 'date'],
            'created_to' => ['sometimes', 'nullable', 'date'],
            'uncategorized' => ['sometimes'],
            'sort' => ['sometimes', 'nullable', 'string', 'max:40'],
            // The kanban board loads up to 200 leads in one request.
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:500'],
            'page' => ['sometimes', 'integer', 'min:1'],
            'lead_ids' => ['sometimes'],
            'capture_method' => ['sometimes', 'nullable', 'string', 'max:40'],
            'engine' => ['sometimes', 'nullable', 'string', Rule::in(array_merge(CustomerEngines::slugs(), ['all']))],
            'hot' => ['sometimes', 'boolean'],
            'acquired_from' => ['sometimes', 'nullable', 'date'],
            // Leads that reached this open stage or a later one (CRM Analytics funnel).
            'reached' => ['sometimes', 'nullable', 'string', 'max:120'],
        ]);
    }

    // --- Leads -----------------------------------------------------------

    public function index(Request $request): JsonResponse
    {
        $this->crm->ensureDefaults();
        $filters = $this->listFilters($request);
        $page = $this->crm->applySort($this->crm->filter($request->user(), $filters), $filters['sort'] ?? null)
            ->paginate((int) ($filters['per_page'] ?? 20))->withQueryString();

        return $this->ok([
            'items' => $page->getCollection()->map(fn (CrmLead $lead) => $this->crm->serialize($lead))->values(),
            'pagination' => [
                'next_page_url' => $page->nextPageUrl(), 'prev_page_url' => $page->previousPageUrl(),
                'per_page' => $page->perPage(), 'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(), 'total' => $page->total(),
            ],
        ]);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        return $this->ok(['lead' => $this->crm->serialize($this->crm->findVisible($request->user(), $id), true)]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate($this->leadRules(true));
        $lead = $this->crm->create($data, $request->user());

        return $this->ok(['lead' => $this->crm->serialize($lead, true)], 201, 'Lead created.');
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $lead = $this->crm->findVisible($request->user(), $id);
        $data = $request->validate($this->leadRules(false));
        $lead = $this->crm->update($lead, $data, $request->user());

        return $this->ok(['lead' => $this->crm->serialize($lead, true)], 200, 'Lead updated.');
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $this->crm->delete($this->crm->findVisible($request->user(), $id), $request->user());

        return $this->ok(['deleted_lead_id' => $id], 200, 'Lead deleted.');
    }

    public function bulkUpdate(Request $request): JsonResponse
    {
        $data = $request->validate([
            'lead_ids' => ['required', 'array', 'min:1', 'max:500'],
            'lead_ids.*' => ['integer'],
            'status' => ['sometimes', 'nullable', 'string', 'max:120'],
            'assigned_to_user_id' => ['sometimes', 'nullable', 'integer', 'exists:users,id'],
        ]);
        $changes = array_filter([
            'status' => $data['status'] ?? null,
            'assigned_to_user_id' => array_key_exists('assigned_to_user_id', $data) && $this->crm->canManage($request->user())
                ? $data['assigned_to_user_id'] : null,
        ], fn ($v) => $v !== null);

        return $this->ok(['updated_count' => $this->crm->bulkUpdate($data['lead_ids'], $changes, $request->user())]);
    }

    public function bulkDestroy(Request $request): JsonResponse
    {
        $data = $request->validate(['lead_ids' => ['required', 'array', 'min:1', 'max:500'], 'lead_ids.*' => ['integer']]);
        $deleted = 0;
        foreach ($this->crm->visibleLeads($request->user())->whereIn('id', $data['lead_ids'])->get() as $lead) {
            $this->crm->delete($lead, $request->user());
            $deleted++;
        }

        return $this->ok(['deleted_count' => $deleted]);
    }

    public function checkDuplicate(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['sometimes', 'nullable', 'string', 'max:255'],
            'phone' => ['sometimes', 'nullable', 'string', 'max:40'],
            'ignore_lead_id' => ['sometimes', 'nullable', 'integer'],
        ]);

        return $this->ok($this->crm->checkDuplicate($request->user(), $data['email'] ?? null, $data['phone'] ?? null, $data['ignore_lead_id'] ?? null));
    }

    public function board(Request $request): JsonResponse
    {
        $perStage = (int) ($request->validate(['per_stage' => ['sometimes', 'integer', 'min:1', 'max:100']])['per_stage'] ?? 20);

        return $this->ok($this->crm->board($request->user(), $this->listFilters($request), $perStage));
    }

    public function pipeline(Request $request): JsonResponse
    {
        return $this->ok($this->crm->pipelineSummary($request->user(), $this->listFilters($request)));
    }

    /** Every lead source (LeadOrigin), with how many visible leads came from each. */
    public function sources(Request $request): JsonResponse
    {
        return $this->ok($this->crm->leadSources($request->user()));
    }

    public function analytics(Request $request): JsonResponse
    {
        return $this->ok($this->crm->leadsAnalytics($request->user(), $this->listFilters($request)));
    }

    public function trend(Request $request): JsonResponse
    {
        $range = $request->validate([
            'period' => ['sometimes', 'in:week,month'],
            'date' => ['sometimes', 'date_format:Y-m-d'],
        ]);

        return $this->ok($this->crm->leadsTrend($request->user(), $this->listFilters($request), $range['period'] ?? 'week', $range['date'] ?? null));
    }

    public function uploads(Request $request): JsonResponse
    {
        return $this->ok($this->crm->agentUploadsOverview($request->user()));
    }

    public function assignees(): JsonResponse
    {
        return $this->ok(['items' => $this->crm->assignees()]);
    }

    // --- Notes, activities, timeline ------------------------------------

    public function storeNote(Request $request, int $id): JsonResponse
    {
        $lead = $this->crm->findVisible($request->user(), $id);
        $data = $request->validate(['note' => ['required', 'string', 'max:5000']]);
        $note = $this->crm->addNote($lead, $data['note'], $request->user());

        return $this->ok(['note' => [
            'id' => $note->id, 'lead_id' => $lead->id, 'company_id' => $lead->organization_id, 'note' => $note->note,
            'creator' => $this->crm->actor($note->creator), 'created_at' => $note->created_at?->toIso8601String(),
            'updated_at' => $note->updated_at?->toIso8601String(),
        ]], 201);
    }

    public function storeActivity(Request $request, int $id): JsonResponse
    {
        $lead = $this->crm->findVisible($request->user(), $id);
        $data = $request->validate([
            'type' => ['required', 'string', 'max:80'],
            'title' => ['sometimes', 'nullable', 'string', 'max:255'],
            'description' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'happened_at' => ['sometimes', 'nullable', 'date'],
            'meta' => ['sometimes', 'nullable', 'array'],
        ]);
        $activity = $this->crm->addActivity($lead, $data, $request->user());

        return $this->ok(['activity' => [
            'id' => $activity->id, 'lead_id' => $lead->id, 'company_id' => $lead->organization_id, 'type' => $activity->type,
            'title' => $activity->title, 'description' => $activity->description,
            'happened_at' => $activity->happened_at?->toIso8601String(), 'meta' => $activity->meta,
            'creator' => $this->crm->actor($activity->creator), 'created_at' => $activity->created_at?->toIso8601String(),
            'updated_at' => $activity->updated_at?->toIso8601String(),
        ]], 201);
    }

    public function timeline(Request $request, int $id): JsonResponse
    {
        return $this->ok(['items' => $this->crm->timeline($this->crm->findVisible($request->user(), $id))]);
    }

    public function storeTimeline(Request $request, int $id): JsonResponse
    {
        $lead = $this->crm->findVisible($request->user(), $id);
        $data = $request->validate([
            'type' => ['required', Rule::in(['note', 'call', 'email', 'follow_up', 'enquiry'])],
            'summary' => ['required', 'string', 'max:5000'],
            'due_at' => ['required_if:type,follow_up', 'nullable', 'date'],
            'metadata' => ['sometimes', 'nullable', 'array'],
        ]);

        $activity = $this->crm->addActivity($lead, [
            'type' => $data['type'],
            'description' => $data['summary'],
            'due_at' => $data['due_at'] ?? null,
            'meta' => $data['metadata'] ?? null,
        ], $request->user());

        return $this->ok(['event' => $this->crm->activityEvent($activity)], 201);
    }

    // --- Pipelines, preferences, labels ----------------------------------

    public function pipelines(): JsonResponse
    {
        $this->crm->ensureDefaults();

        return $this->ok(['items' => $this->crm->pipelines()->orderBy('sort_order')->orderBy('id')->get()->map->toApi()->values()]);
    }

    public function storePipeline(Request $request): JsonResponse
    {
        $this->crm->assertCanManage($request->user());
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'currency_code' => ['sometimes', 'string', 'size:3'],
            'engine' => ['sometimes', 'nullable', 'string', Rule::in(CustomerEngines::slugs())],
        ]);

        return $this->ok(['pipeline' => $this->crm->createPipeline($data)->toApi()], 201);
    }

    public function updatePipeline(Request $request, int $id): JsonResponse
    {
        $this->crm->assertCanManage($request->user());
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'currency_code' => ['sometimes', 'string', 'size:3'],
            'engine' => ['sometimes', 'nullable', 'string', Rule::in(CustomerEngines::slugs())],
            'sort_order' => ['sometimes', 'integer', 'min:0'],
        ]);

        return $this->ok(['pipeline' => $this->crm->updatePipeline($this->crm->pipelines()->findOrFail($id), $data)->toApi()]);
    }

    public function deletePipeline(Request $request, int $id): JsonResponse
    {
        $this->crm->assertCanManage($request->user());
        $data = $request->validate(['force' => ['sometimes', 'boolean'], 'reassign_to_pipeline_id' => ['sometimes', 'nullable', 'integer']]);

        return $this->ok($this->crm->deletePipeline($this->crm->pipelines()->findOrFail($id), (bool) ($data['force'] ?? false), $data['reassign_to_pipeline_id'] ?? null));
    }

    public function setDefaultPipeline(Request $request, int $id): JsonResponse
    {
        $this->crm->assertCanManage($request->user());

        return $this->ok(['pipeline' => $this->crm->setDefaultPipeline($this->crm->pipelines()->findOrFail($id))->toApi()]);
    }

    public function preferences(Request $request): JsonResponse
    {
        $this->crm->ensureDefaults();

        return $this->ok([
            'preferred_pipeline_id' => $this->crm->preferredPipelineId($request->user()),
            'company_default_pipeline_id' => $this->crm->pipelines()->where('is_default', true)->value('id'),
            'bulk_import_enabled' => $this->crm->bulkImportEnabled(),
        ]);
    }

    /** PUT /crm/settings — owners and admins switch bulk import on or off. */
    public function updateSettings(Request $request): JsonResponse
    {
        $data = $request->validate(['bulk_import_enabled' => ['sometimes', 'boolean']]);

        return $this->ok($this->crm->updateSettings($request->user(), $data), 200, 'CRM settings updated.');
    }

    public function setPreferredPipeline(Request $request): JsonResponse
    {
        $data = $request->validate(['pipeline_id' => ['required', 'integer']]);
        $this->crm->setPreferredPipeline($request->user(), $data['pipeline_id']);

        return $this->preferences($request);
    }

    public function labels(): JsonResponse
    {
        $this->crm->ensureDefaults();

        return $this->ok(['items' => $this->crm->labels()->orderBy('sort_order')->orderBy('id')->get()->map->toApi()->values()]);
    }

    public function storeLabel(Request $request): JsonResponse
    {
        $this->crm->assertCanManage($request->user());
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'color' => ['sometimes', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'is_won' => ['sometimes', 'boolean'],
        ]);

        return $this->ok(['label' => $this->crm->createLabel($data)->toApi()], 201);
    }

    public function updateLabel(Request $request, int $id): JsonResponse
    {
        $this->crm->assertCanManage($request->user());
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'color' => ['sometimes', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'is_won' => ['sometimes', 'boolean'],
        ]);

        return $this->ok(['label' => $this->crm->updateLabel($this->crm->labels()->findOrFail($id), $data)->toApi()]);
    }

    public function reorderLabels(Request $request): JsonResponse
    {
        $this->crm->assertCanManage($request->user());
        $data = $request->validate(['ordered_label_ids' => ['required', 'array', 'min:1'], 'ordered_label_ids.*' => ['integer', 'distinct']]);
        $this->crm->reorderLabels($data['ordered_label_ids']);

        return $this->labels();
    }

    public function deleteLabel(Request $request, int $id): JsonResponse
    {
        $this->crm->assertCanManage($request->user());
        $data = $request->validate(['force' => ['sometimes', 'boolean']]);

        return $this->ok($this->crm->deleteLabel($this->crm->labels()->findOrFail($id), (bool) ($data['force'] ?? false)));
    }

    // --- Import / export --------------------------------------------------

    /**
     * @return array<string, mixed>
     */
    private function importPayload(Request $request): array
    {
        return $request->validate([
            'pipeline_id' => ['required', 'integer'],
            'rows' => ['required', 'array', 'min:1', 'max:500'],
            'rows.*' => ['array'],
            'duplicate_policy' => ['sometimes', 'nullable', Rule::in(['create', 'skip', 'update'])],
            'row_offset' => ['sometimes', 'integer', 'min:0', 'max:1000000'],
        ]);
    }

    public function importPreview(Request $request): JsonResponse
    {
        $data = $this->importPayload($request);

        return $this->ok($this->crm->import($data['rows'], $data['pipeline_id'], $data['duplicate_policy'] ?? 'skip', $request->user(), true, $data['row_offset'] ?? 0));
    }

    public function import(Request $request): JsonResponse
    {
        $data = $this->importPayload($request);

        return $this->ok($this->crm->import($data['rows'], $data['pipeline_id'], $data['duplicate_policy'] ?? 'skip', $request->user(), false, $data['row_offset'] ?? 0));
    }

    public function export(Request $request): StreamedResponse
    {
        $filters = $this->listFilters($request);
        // CSV only (opens in Excel); an xlsx request still gets the CSV file.
        $request->validate(['format' => ['sometimes', 'nullable', Rule::in(['csv', 'xlsx', 'xls'])]]);

        $query = $this->crm->filter($request->user(), $filters);
        $rows = $this->crm->exportRows($query);

        return response()->streamDownload(function () use ($rows) {
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF");
            foreach ($rows as $row) {
                fputcsv($out, $row, ',', '"', '');
            }
            fclose($out);
        }, 'crm-leads-export-'.now()->toDateString().'.csv', [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Cache-Control' => 'no-store, private',
        ]);
    }

    // --- Smart Leads / Social Listening hand-off -------------------------

    public function pending(Request $request): JsonResponse
    {
        $data = $request->validate([
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
            'page' => ['sometimes', 'integer', 'min:1'],
            'icp_profile_id' => ['sometimes', 'integer'],
        ]);
        $page = Lead::query()->where('organization_id', OrgContext::require()->id)
            ->where('save_status', '!=', Lead::SAVE_REJECTED)
            ->whereDoesntHave('crmEntry')->whereNull('meta->native_crm_lead_id')
            ->when(isset($data['icp_profile_id']), fn ($q) => $q->where('icp_profile_id', $data['icp_profile_id']))
            ->with(['crmEntry', 'company'])->orderByDesc('id')->paginate($data['per_page'] ?? 100);

        return $this->ok([
            'items' => LeadResource::collection($page->getCollection())->resolve($request),
            'last_page' => $page->lastPage(),
            'total' => $page->total(),
        ]);
    }

    public function saveDiscovery(Request $request): JsonResponse
    {
        return $this->saveSources($request, false);
    }

    public function saveSignals(Request $request): JsonResponse
    {
        return $this->saveSources($request, true);
    }

    private function saveSources(Request $request, bool $signals): JsonResponse
    {
        $key = $signals ? 'signal_ids' : 'lead_ids';
        $data = $request->validate([
            $key => ['required', 'array', 'min:1', 'max:25'],
            $key.'.*' => ['integer', 'distinct'],
            'pipeline_id' => ['nullable', 'integer'],
        ]);

        $synced = [];
        $errors = [];
        $failed = [];
        foreach ($data[$key] as $id) {
            try {
                $synced[] = $signals
                    ? $this->crm->saveSignal($id, $data['pipeline_id'] ?? null, $request->user())
                    : $this->crm->saveDiscovery($id, $data['pipeline_id'] ?? null, $request->user());
            } catch (ModelNotFoundException) {
                $message = "Record {$id} was not found.";
                $errors[] = $message;
                $failed[] = ['id' => $id, 'message' => $message];
            }
        }

        return $this->ok(['synced' => $synced, 'errors' => $errors, 'failed' => $failed]);
    }

    // --- Duplicate Review Queue ------------------------------------------

    public function duplicateReviews(Request $request): JsonResponse
    {
        return $this->ok(app(CrmDuplicateService::class)->pending($request->user()));
    }

    public function mergeDuplicate(Request $request, int $id): JsonResponse
    {
        return $this->ok(app(CrmDuplicateService::class)->merge($request->user(), $id), 200, 'Duplicate merged.');
    }

    public function keepBothDuplicate(Request $request, int $id): JsonResponse
    {
        return $this->ok(app(CrmDuplicateService::class)->keepBoth($request->user(), $id), 200, 'Both records kept.');
    }

    public function dismissDuplicate(Request $request, int $id): JsonResponse
    {
        app(CrmDuplicateService::class)->dismiss($request->user(), $id);

        return $this->ok(null, 200, 'Alert dismissed.');
    }

    // --- Automation & analytics ------------------------------------------

    public function automationDashboard(Request $request): JsonResponse
    {
        return $this->ok($this->automation->dashboard($request->user()));
    }

    public function completeReminder(Request $request, int $id): JsonResponse
    {
        return $this->ok($this->automation->completeReminder($request->user(), $id));
    }

    public function rescheduleReminder(Request $request, int $id): JsonResponse
    {
        $data = $request->validate(['due_at' => ['required', 'date']]);

        return $this->ok($this->automation->rescheduleReminder($request->user(), $id, $data['due_at']));
    }

    public function claimHotLead(Request $request, int $id): JsonResponse
    {
        $data = $request->validate(['owner_id' => ['sometimes', 'nullable', 'integer']]);

        return $this->ok($this->automation->claimHotLead($request->user(), $id, $data['owner_id'] ?? null));
    }

    public function startRecovery(Request $request, int $id): JsonResponse
    {
        return $this->ok($this->automation->startRecovery($request->user(), $id));
    }

    public function automationSettings(): JsonResponse
    {
        return $this->ok($this->automation->settings());
    }

    public function updateAutomationSettings(Request $request): JsonResponse
    {
        $this->crm->assertCanManage($request->user());
        $data = $request->validate([
            'inactivity_threshold_days' => ['sometimes', 'integer', 'min:1', 'max:90'],
            'reminder_lead_hours' => ['sometimes', 'integer', 'min:1', 'max:72'],
            'overdue_escalation_enabled' => ['sometimes', 'boolean'],
            'hot_triggers' => ['sometimes', 'array'],
            'hot_triggers.repeated_enquiry' => ['sometimes', 'boolean'],
            'hot_triggers.meeting_requested' => ['sometimes', 'boolean'],
            'hot_triggers.quote_requested' => ['sometimes', 'boolean'],
            'recovery_min_days' => ['sometimes', 'integer', 'min:7', 'max:180'],
            'recovery_max_days' => ['sometimes', 'integer', 'min:14', 'max:365'],
            'recovery_auto_task_enabled' => ['sometimes', 'boolean'],
        ]);

        return $this->ok($this->automation->updateSettings($data));
    }

    public function analyticsDashboard(Request $request): JsonResponse
    {
        $data = $request->validate([
            'preset' => ['sometimes', 'nullable', Rule::in(['7d', '30d', '90d', 'custom'])],
            'from' => ['sometimes', 'nullable', 'date'],
            'to' => ['sometimes', 'nullable', 'date'],
            'source' => ['sometimes', 'nullable', 'string', 'max:120'],
            'stage' => ['sometimes', 'nullable', 'string', 'max:120'],
            'owner_id' => ['sometimes', 'nullable'],
        ]);

        return $this->ok($this->automation->analytics($request->user(), $data));
    }
}
