<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\CustomerStatus;
use App\Enums\EngagementStatus;
use App\Http\Controllers\Controller;
use App\Models\Customers\Customer;
use App\Models\Customers\CustomerContact;
use App\Models\Customers\CustomerEngagement;
use App\Models\Customers\LegacyLink;
use App\Services\Customers\CustomerAudienceProvider;
use App\Services\Customers\CustomerMetricsService;
use App\Services\Customers\CustomerService;
use App\Services\Customers\CustomerTimelineService;
use App\Services\Customers\CustomerWriteService;
use App\Services\Customers\LegacyIntakeService;
use App\Support\CustomerEngines;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Customers API (envelope: { success, message, errors, data }), the backend
 * for /customers (components/customers/customers-view.tsx).
 */
class CustomerController extends Controller
{
    public function __construct(
        private readonly CustomerService $customers,
        private readonly CustomerWriteService $writer,
        private readonly CustomerMetricsService $metrics,
        private readonly CustomerTimelineService $timeline,
        private readonly CustomerAudienceProvider $audience,
    ) {}

    private function ok(mixed $data, int $status = 200, string $message = ''): JsonResponse
    {
        return response()->json(['success' => true, 'message' => $message, 'errors' => null, 'data' => $data], $status);
    }

    /**
     * @return array<string, mixed>
     */
    private function listFilters(Request $request): array
    {
        return $request->validate([
            'engine' => ['sometimes', 'nullable', 'string', 'max:60'],
            'status' => ['sometimes', 'nullable'],
            'country' => ['sometimes', 'nullable', 'string', 'max:120'],
            'owner_id' => ['sometimes', 'nullable', 'integer'],
            'q' => ['sometimes', 'nullable', 'string', 'max:255'],
            'sort' => ['sometimes', 'nullable', Rule::in(CustomerService::SORTS)],
            'include_inactive' => ['sometimes'],
            'health_lt' => ['sometimes', 'nullable', 'integer', 'min:0', 'max:101'],
            'renewal_within_days' => ['sometimes', 'nullable', 'integer', 'min:0', 'max:730'],
            'inactive_days' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:3650'],
            'tier' => ['sometimes', 'nullable', 'string', 'max:40'],
            'engine_count' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:10'],
            'since_days' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:3650'],
            'ids' => ['sometimes'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:200'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
    }

    // --- Read ------------------------------------------------------------

    public function index(Request $request): JsonResponse
    {
        $filters = $this->listFilters($request);
        $query = $this->customers->applySort($this->customers->withListData($this->customers->filter($request->user(), $filters)), $filters['sort'] ?? null);
        $page = $query->paginate((int) ($filters['per_page'] ?? 25))->withQueryString();

        return $this->ok([
            'items' => $page->getCollection()->map(fn (Customer $c) => $this->customers->serialize($c))->values(),
            'pagination' => [
                'per_page' => $page->perPage(), 'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(), 'total' => $page->total(),
                'from' => $page->firstItem(), 'to' => $page->lastItem(),
            ],
            'facets' => $this->customers->facets($request->user(), $filters),
        ]);
    }

    public function overview(Request $request): JsonResponse
    {
        $data = $request->validate(['period_days' => ['sometimes', 'integer', 'min:7', 'max:365']]);

        return $this->ok($this->metrics->overview($request->user(), (int) ($data['period_days'] ?? 30)));
    }

    public function show(Request $request, int $id): JsonResponse
    {
        $customer = $this->customers->withListData($this->customers->visible($request->user()))->findOrFail($id);

        return $this->ok(['customer' => $this->customers->serialize($customer, true)]);
    }

    public function timeline(Request $request, int $id): JsonResponse
    {
        $data = $request->validate([
            'limit' => ['sometimes', 'integer', 'min:1', 'max:100'],
            'offset' => ['sometimes', 'integer', 'min:0'],
        ]);
        $customer = $this->customers->findVisible($request->user(), $id);

        return $this->ok($this->timeline->timeline($customer, (int) ($data['limit'] ?? 20), (int) ($data['offset'] ?? 0)));
    }

    public function owners(): JsonResponse
    {
        return $this->ok(['items' => $this->customers->owners()]);
    }

    public function export(Request $request): StreamedResponse
    {
        $filters = $this->listFilters($request);
        $query = $this->customers->applySort($this->customers->withListData($this->customers->filter($request->user(), $filters)), $filters['sort'] ?? null);

        return response()->streamDownload(function () use ($query) {
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF");
            fputcsv($out, ['Customer', 'Industry', 'Primary Engine', 'Engines', 'City', 'Country', 'Lifetime Value (GBP)',
                'Health Score', 'Status', 'Owner', 'Deals Won', 'Open Opportunities', 'Customer Since', 'Last Activity']);
            $query->chunk(500, function ($customers) use ($out) {
                foreach ($customers as $customer) {
                    $row = $this->customers->serialize($customer);
                    fputcsv($out, [
                        $row['name'], $row['industry'], CustomerEngines::label($row['primary_engine']),
                        implode('; ', array_map(fn ($e) => CustomerEngines::label($e), $row['engines'])),
                        $row['city'], $row['country'], number_format($row['lifetime_value_gbp'], 2, '.', ''),
                        $row['health_score'], $row['status_label'], $row['owner']['name'] ?? '', $row['deals_won'],
                        $row['open_opps'], substr((string) $row['customer_since'], 0, 10), substr((string) $row['last_activity_at'], 0, 10),
                    ]);
                }
            });
            fclose($out);
        }, 'p23-customers-'.now()->format('Y-m-d').'.csv', ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    // --- Write -----------------------------------------------------------

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'industry' => ['sometimes', 'nullable', 'string', 'max:120'],
            'city' => ['sometimes', 'nullable', 'string', 'max:120'],
            'country' => ['sometimes', 'nullable', 'string', 'max:120'],
            'website' => ['sometimes', 'nullable', 'string', 'max:255'],
            'email' => ['sometimes', 'nullable', 'email', 'max:255'],
            'phone' => ['sometimes', 'nullable', 'string', 'max:40'],
            'owner_user_id' => ['sometimes', 'nullable', 'integer', 'exists:users,id'],
            'engine' => ['required', Rule::in(CustomerEngines::slugs())],
            'product_name' => ['sometimes', 'nullable', 'string', 'max:255'],
            'tier' => ['sometimes', 'nullable', 'string', 'max:40'],
            'value' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'currency' => ['sometimes', 'nullable', 'string', 'size:3'],
            'starts_at' => ['sometimes', 'nullable', 'date'],
            'contacts' => ['sometimes', 'array', 'max:20'],
            'contacts.*.name' => ['required_with:contacts', 'string', 'max:255'],
            'contacts.*.email' => ['sometimes', 'nullable', 'email', 'max:255'],
            'contacts.*.phone' => ['sometimes', 'nullable', 'string', 'max:40'],
            'contacts.*.role' => ['sometimes', 'nullable', 'string', 'max:120'],
        ]);

        [$customer, $merged] = $this->writer->create($data, $request->user());

        return $this->ok(
            ['customer' => $this->customers->serialize($this->reload($request, $customer->id), true), 'merged' => $merged],
            $merged ? 200 : 201,
            $merged ? "Matched the existing customer {$customer->name}; the purchase was added to it." : 'Customer created.',
        );
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:255'],
            'industry' => ['sometimes', 'nullable', 'string', 'max:120'],
            'city' => ['sometimes', 'nullable', 'string', 'max:120'],
            'country' => ['sometimes', 'nullable', 'string', 'max:120'],
            'website' => ['sometimes', 'nullable', 'string', 'max:255'],
            'email' => ['sometimes', 'nullable', 'email', 'max:255'],
            'phone' => ['sometimes', 'nullable', 'string', 'max:40'],
            'owner_user_id' => ['sometimes', 'nullable', 'integer', 'exists:users,id'],
            'pinned_status' => ['sometimes', 'nullable', Rule::in(CustomerStatus::values())],
            'pinned_status_reason' => ['sometimes', 'nullable', 'string', 'max:255'],
        ]);
        $customer = $this->customers->findVisible($request->user(), $id);
        $this->writer->update($customer, $data, $request->user());

        return $this->ok(['customer' => $this->customers->serialize($this->reload($request, $id), true)]);
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $this->customers->assertCanManage($request->user());
        $this->customers->findVisible($request->user(), $id)->delete();

        return $this->ok(['deleted' => true], 200, 'Customer deleted.');
    }

    public function storeDeal(Request $request, int $id): JsonResponse
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:255'],
            'value' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'currency' => ['sometimes', 'nullable', 'string', 'size:3'],
            'engine' => ['sometimes', 'nullable', Rule::in(CustomerEngines::slugs())],
            'notes' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'contact_id' => ['sometimes', 'nullable', 'integer'],
        ]);
        $customer = $this->customers->findVisible($request->user(), $id);
        $lead = $this->writer->createDeal($customer, $data, $request->user());

        return $this->ok([
            'deal' => ['id' => $lead->id, 'name' => $lead->name, 'status' => $lead->status, 'engine' => $lead->engine, 'pipeline_id' => $lead->pipeline_id],
            'customer' => $this->customers->serialize($this->reload($request, $id), true),
        ], 201, 'Opportunity created in the CRM.');
    }

    public function storeActivity(Request $request, int $id): JsonResponse
    {
        $data = $request->validate([
            'type' => ['sometimes', Rule::in(['note', 'call', 'meeting', 'email', 'task', 'qbr', 'event'])],
            'title' => ['required', 'string', 'max:250'],
            'body' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'happened_at' => ['sometimes', 'nullable', 'date', 'before_or_equal:'.now()->addDay()->toDateTimeString()],
        ]);
        $customer = $this->customers->findVisible($request->user(), $id);
        $this->writer->logActivity($customer, $data, $request->user());

        return $this->ok(['customer' => $this->customers->serialize($this->reload($request, $id), true)], 201, 'Activity logged.');
    }

    public function storeContact(Request $request, int $id): JsonResponse
    {
        $data = $request->validate($this->contactRules(true));
        $customer = $this->customers->findVisible($request->user(), $id);
        $contact = $this->writer->saveContact($customer, new CustomerContact, $data);

        return $this->ok(['contact' => $this->customers->serializeContact($contact)], 201);
    }

    public function updateContact(Request $request, int $id, int $contactId): JsonResponse
    {
        $data = $request->validate($this->contactRules(false));
        $customer = $this->customers->findVisible($request->user(), $id);
        $contact = $customer->contacts()->findOrFail($contactId);

        return $this->ok(['contact' => $this->customers->serializeContact($this->writer->saveContact($customer, $contact, $data))]);
    }

    public function destroyContact(Request $request, int $id, int $contactId): JsonResponse
    {
        $customer = $this->customers->findVisible($request->user(), $id);
        $this->writer->deleteContact($customer, $customer->contacts()->findOrFail($contactId));

        return $this->ok(['deleted' => true]);
    }

    public function storeEngagement(Request $request, int $id): JsonResponse
    {
        $data = $request->validate([
            'engine' => ['required_without:renew_from_id', 'nullable', Rule::in(CustomerEngines::slugs())],
            'product_name' => ['required_without:renew_from_id', 'nullable', 'string', 'max:255'],
            'tier' => ['sometimes', 'nullable', 'string', 'max:40'],
            'billing_type' => ['sometimes', 'nullable', Rule::in(['one_off', 'term', 'retainer'])],
            'value' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'currency' => ['sometimes', 'nullable', 'string', 'size:3'],
            'starts_at' => ['sometimes', 'nullable', 'date'],
            'ends_at' => ['sometimes', 'nullable', 'date'],
            'onboarding_steps_total' => ['sometimes', 'integer', 'min:0', 'max:20'],
            'renew_from_id' => ['sometimes', 'nullable', 'integer'],
        ]);
        $customer = $this->customers->findVisible($request->user(), $id);
        $engagement = $this->writer->addEngagement($customer, $data, $request->user());

        return $this->ok(['engagement' => $this->customers->serializeEngagement($engagement), 'customer' => $this->customers->serialize($this->reload($request, $id), true)], 201);
    }

    public function updateEngagement(Request $request, int $id, int $engagementId): JsonResponse
    {
        $data = $request->validate([
            'status' => ['sometimes', Rule::in(EngagementStatus::values())],
            'product_name' => ['sometimes', 'string', 'max:255'],
            'tier' => ['sometimes', 'nullable', 'string', 'max:40'],
            'value' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'currency' => ['sometimes', 'nullable', 'string', 'size:3'],
            'ends_at' => ['sometimes', 'nullable', 'date'],
            'onboarding_steps_total' => ['sometimes', 'integer', 'min:0', 'max:20'],
            'onboarding_steps_done' => ['sometimes', 'integer', 'min:0', 'max:20'],
        ]);
        $customer = $this->customers->findVisible($request->user(), $id);
        /** @var CustomerEngagement $engagement */
        $engagement = $customer->engagements()->findOrFail($engagementId);
        $engagement = $this->writer->updateEngagement($customer, $engagement, $data, $request->user());

        return $this->ok(['engagement' => $this->customers->serializeEngagement($engagement), 'customer' => $this->customers->serialize($this->reload($request, $id), true)]);
    }

    // --- Email Automation contracts --------------------------------------

    public function audiencePreview(Request $request): JsonResponse
    {
        $filters = $this->listFilters($request);
        $extra = $request->validate([
            'primary_only' => ['sometimes'],
            'sample' => ['sometimes', 'integer', 'min:0', 'max:50'],
        ]);

        return $this->ok($this->audience->preview(
            $request->user(),
            $filters,
            filter_var($extra['primary_only'] ?? false, FILTER_VALIDATE_BOOLEAN),
            (int) ($extra['sample'] ?? 10),
        ));
    }

    /**
     * Where legacy website records went (chips on the /legacy pages).
     */
    public function legacyLinks(Request $request): JsonResponse
    {
        $data = $request->validate([
            'resource' => ['required', 'string', Rule::in(array_keys(LegacyIntakeService::MODELS))],
            'ids' => ['required'],
        ]);
        $ids = array_slice(array_filter(array_map('intval', is_array($data['ids']) ? $data['ids'] : explode(',', (string) $data['ids']))), 0, 500);

        $links = LegacyLink::query()->with(['lead:id,name,status,customer_id', 'lead.customer:id,name', 'customer:id,name'])
            ->where('legacy_resource', $data['resource'])->whereIn('legacy_id', $ids)->get();

        return $this->ok(['items' => $links->mapWithKeys(fn (LegacyLink $l) => [$l->legacy_id => [
            'outcome' => $l->outcome,
            'crm_lead' => $l->lead ? ['id' => $l->lead->id, 'name' => $l->lead->name, 'status' => $l->lead->status] : null,
            // A website enquiry's lead may since have become (or belonged to) a customer.
            'customer' => ($c = $l->customer ?? $l->lead?->customer) ? ['id' => $c->id, 'name' => $c->name] : null,
            'processed_at' => $l->processed_at?->toIso8601String(),
        ]])]);
    }

    public function segments(): JsonResponse
    {
        return $this->ok(['items' => $this->audience->segments()]);
    }

    /**
     * @return array<string, mixed>
     */
    private function contactRules(bool $creating): array
    {
        return [
            'name' => [$creating ? 'required' : 'sometimes', 'string', 'max:255'],
            'email' => ['sometimes', 'nullable', 'email', 'max:255'],
            'phone' => ['sometimes', 'nullable', 'string', 'max:40'],
            'role' => ['sometimes', 'nullable', 'string', 'max:120'],
            'is_primary' => ['sometimes', 'boolean'],
            'email_opt_out' => ['sometimes', 'boolean'],
        ];
    }

    private function reload(Request $request, int $id): Customer
    {
        return $this->customers->withListData($this->customers->visible($request->user()))->findOrFail($id);
    }
}
