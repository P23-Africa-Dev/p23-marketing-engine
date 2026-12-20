<?php

namespace App\Services\Crm;

use App\Enums\LeadFieldStatus;
use App\Enums\NotificationCategory;
use App\Enums\NotificationPriority;
use App\Models\Crm\CrmLead;
use App\Models\Crm\CrmLeadActivity;
use App\Models\Crm\CrmLeadContact;
use App\Models\Crm\CrmLeadNote;
use App\Models\Lead;
use App\Models\LeadFieldDefinition;
use App\Models\Organization;
use App\Models\User;
use App\Services\Notification\NotificationService;
use App\Support\Crm\LeadOrigin;
use App\Support\LeadCustomFieldValues;
use App\Support\OrgContext;
use App\Support\Roles;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Arr;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Native CRM, ported from the Factory23 LeadService and shaped to the
 * dashboard's CRM API contract (lib/api/crm.ts).
 *
 * Access: admins and supervisors manage every lead and the CRM settings;
 * staff see and edit only leads they created or are assigned to (Factory23's
 * agent rule).
 */
class CrmLeadService
{
    use Concerns\HandsOffDiscoveryLeads;
    use Concerns\ImportsAndExportsLeads;
    use Concerns\ManagesPipelinesAndLabels;
    use Concerns\SerializesLeads;
    use Concerns\SummarizesLeads;

    /** Default stages: lib/crm/stages.ts. */
    public const DEFAULT_LABELS = [
        'new' => ['New Lead', '#2563EB'],
        'contacted' => ['Contacted', '#E879A0'],
        'qualified' => ['Qualified', '#10B981'],
        'proposal_sent' => ['Proposal Sent', '#F59E0B'],
        'converted' => ['Converted', '#16A34A'],
        'lost' => ['Lost', '#EF4444'],
    ];

    /** Columns a lead row carries directly (everything else lives in meta). */
    public const LEAD_FIELDS = [
        'name', 'email', 'phone', 'location', 'company_name', 'company_email', 'website', 'position',
        'industry', 'profile_urls', 'source', 'capture_method', 'channel', 'status', 'priority',
        'budget_amount', 'budget_currency', 'next_action', 'last_interaction', 'last_interaction_at',
        'summary', 'assigned_to_user_id', 'pipeline_id', 'converted_at', 'engine',
    ];

    public const EXPORT_COLUMNS = [
        'Lead ID' => 'id', 'Name' => 'name', 'Email' => 'email', 'Phone' => 'phone', 'Location' => 'location',
        'Company Name' => 'company_name', 'Company Email' => 'company_email', 'Website' => 'website',
        'Position' => 'position', 'Industry' => 'industry', 'Profile URLs' => 'profile_urls', 'Source' => 'source', 'Source Detail' => 'source_detail',
        'Status' => 'status_name', 'Priority' => 'priority', 'Budget Amount' => 'budget_amount',
        'Budget Currency' => 'budget_currency', 'Pipeline' => 'pipeline_name', 'Assigned To' => 'assignee_name',
        'Created By' => 'creator_name', 'Created At' => 'created_at', 'Updated At' => 'updated_at',
    ];

    /** @var array<int, array<int, string>> */
    private array $closedSlugCache = [];

    /**
     * Won and lost stage slugs (memoised per request).
     *
     * @return array<int, string>
     */
    public function closedSlugs(): array
    {
        return $this->closedSlugCache[$this->org()->id] ??= $this->labels()
            ->where(fn (Builder $q) => $q->where('is_won', true)->orWhere('is_lost', true))
            ->pluck('slug')->all();
    }

    /** @var array<int, array<int, string>> */
    private array $activeFieldKeyCache = [];

    /**
     * Keys of active custom lead fields (memoised per request).
     *
     * @return array<int, string>
     */
    public function activeFieldKeys(): array
    {
        return $this->activeFieldKeyCache[$this->org()->id] ??= LeadFieldDefinition::query()
            ->where('company_id', $this->org()->id)
            ->where('status', LeadFieldStatus::ACTIVE->value)
            ->pluck('key')->all();
    }

    public function forgetFieldCache(): void
    {
        $this->activeFieldKeyCache = [];
    }

    public function org(): Organization
    {
        return OrgContext::require();
    }

    public function canManage(User $user): bool
    {
        return in_array($user->primaryRole(), [Roles::ADMIN, Roles::SUPERVISOR], true);
    }

    public function assertCanManage(User $user): void
    {
        abort_unless($this->canManage($user), 403, 'Only admins and supervisors can manage CRM settings.');
    }

    // ---------------------------------------------------------------------
    // Lead queries
    // ---------------------------------------------------------------------

    /** Leads the user may see. */
    public function visibleLeads(User $user): Builder
    {
        $query = CrmLead::query()->where('crm_leads.organization_id', $this->org()->id);

        if (! $this->canManage($user)) {
            $query->where(fn (Builder $q) => $q->where('created_by_user_id', $user->id)->orWhere('assigned_to_user_id', $user->id));
        }

        return $query;
    }

    public function findVisible(User $user, int $id): CrmLead
    {
        return $this->visibleLeads($user)->with($this->relations())->findOrFail($id);
    }

    /**
     * @return array<int, string>
     */
    public function relations(): array
    {
        return ['pipeline', 'creator', 'assignee', 'contacts', 'customer:id,name'];
    }

    /**
     * Factory23 applyLeadListFilters.
     *
     * @param  array<string, mixed>  $filters
     */
    public function filter(User $user, array $filters): Builder
    {
        $query = $this->visibleLeads($user)->with($this->relations());

        foreach (['priority', 'industry', 'pipeline_id', 'created_by_user_id', 'capture_method', 'engine'] as $field) {
            if (filled($filters[$field] ?? null) && $filters[$field] !== 'all') {
                $query->where($field, $filters[$field]);
            }
        }

        // Team member: a user id, or "none" for leads nobody has been assigned.
        $assignee = $filters['assigned_to_user_id'] ?? null;
        if (filled($assignee) && $assignee !== 'all') {
            $assignee === 'none' ? $query->whereNull('assigned_to_user_id') : $query->where('assigned_to_user_id', $assignee);
        }

        // Same rule the board uses to show the Hot badge.
        if (filter_var($filters['hot'] ?? false, FILTER_VALIDATE_BOOLEAN)) {
            $query->where(fn (Builder $q) => $q->where('is_hot', true)->orWhere('score', '>=', self::hotScore()));
        }

        // When the lead really arrived (website submission/booking date), not when it was imported.
        if (filled($filters['acquired_from'] ?? null)) {
            $query->whereRaw($this->acquiredColumn().' >= ?', [Carbon::parse($filters['acquired_from'])->toDateTimeString()]);
        }

        if (filled($filters['status'] ?? null) && $filters['status'] !== 'all') {
            $query->where('status', $filters['status']);
        }

        // Reached a stage: in that open stage or any later one (CRM Analytics funnel bars).
        if (filled($filters['reached'] ?? null)) {
            $open = $this->labels()->orderBy('sort_order')->get()->reject(fn ($l) => $l->is_lost)->values();
            $index = $open->search(fn ($l) => $l->slug === $filters['reached']);
            $query->whereIn('status', $index === false ? [] : $open->slice($index)->pluck('slug')->all());
        }

        if (filter_var($filters['uncategorized'] ?? false, FILTER_VALIDATE_BOOLEAN)) {
            $query->whereNotIn('status', $this->labels()->pluck('slug'));
        }

        if (filled($filters['created_from'] ?? null)) {
            $query->where('created_at', '>=', Carbon::parse($filters['created_from']));
        }
        if (filled($filters['created_to'] ?? null)) {
            $query->where('created_at', '<=', Carbon::parse($filters['created_to']));
        }

        if (filled($filters['source'] ?? null) && $filters['source'] !== 'all') {
            $this->applySourceFilter($query, (string) $filters['source']);
        }

        if (filled($filters['search'] ?? null)) {
            $term = '%'.addcslashes(trim((string) $filters['search']), '%_\\').'%';
            $query->where(function (Builder $q) use ($term) {
                foreach (['name', 'email', 'phone', 'location', 'company_name', 'company_email', 'source', 'position', 'industry', 'custom_fields'] as $column) {
                    $q->orWhere($column, 'like', $term);
                }
                $q->orWhereHas('contacts', fn (Builder $c) => $c->where(fn (Builder $inner) => $inner
                    ->where('name', 'like', $term)->orWhere('email', 'like', $term)
                    ->orWhere('phone', 'like', $term)->orWhere('location', 'like', $term)));
            });
        }

        $ids = $filters['lead_ids'] ?? null;
        if (is_string($ids)) {
            $ids = array_filter(explode(',', $ids));
        }
        if (is_array($ids) && $ids !== []) {
            $query->whereIn('id', array_map('intval', $ids));
        }

        return $query;
    }

    private function applySourceFilter(Builder $query, string $source): void
    {
        $slug = Str::of($source)->lower()->replace(['-', ' '], '_')->toString();

        // Leads a staff member added (by hand or import), kept for the team uploads view.
        if (in_array($slug, ['agent_upload', 'agent_uploads'], true)) {
            $query->where('source', 'agent_upload');

            return;
        }

        if (! LeadOrigin::apply($query, $slug)) {
            // Free text: the source an import or a person typed (e.g. "Trade Event").
            $query->where('source', 'like', '%'.addcslashes($source, '%_\\').'%');
        }
    }

    /** Factory23 sort options, each with an id tie-break. */
    public function applySort(Builder $query, ?string $sort): Builder
    {
        match ($sort) {
            'oldest' => $query->orderBy('created_at')->orderBy('id'),
            'recent_activity' => $query->orderByDesc('updated_at')->orderByDesc('id'),
            'budget_desc' => $query->orderByRaw('budget_amount IS NULL')->orderByDesc('budget_amount')->orderByDesc('id'),
            'budget_asc' => $query->orderByRaw('budget_amount IS NULL')->orderBy('budget_amount')->orderByDesc('id'),
            'name_asc' => $query->orderBy('name')->orderBy('id'),
            'name_desc' => $query->orderByDesc('name')->orderByDesc('id'),
            'priority' => $query->orderByRaw("CASE priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END")->orderByDesc('id'),
            'newest' => $query->orderByDesc('created_at')->orderByDesc('id'),
            default => $query->orderByDesc('updated_at')->orderByDesc('id'),
        };

        return $query;
    }

    // ---------------------------------------------------------------------
    // Create / update / delete
    // ---------------------------------------------------------------------

    /**
     * @param  array<string, mixed>  $data
     */
    public function create(array $data, User $user): CrmLead
    {
        $this->ensureDefaults();
        $data = $this->normalizePayload($data);

        $pipeline = $this->resolvePipeline(isset($data['pipeline_id']) ? (int) $data['pipeline_id'] : null, $user);
        $status = filled($data['status'] ?? null) ? (string) $data['status'] : $this->defaultLabelSlug();
        $this->assertLabelExists($status);

        $assignee = $this->canManage($user)
            ? ($data['assigned_to_user_id'] ?? $user->id)
            : $user->id;

        $customFields = $this->resolvedCustomFields($data, [], 'create') ?? [];

        $lead = DB::transaction(function () use ($data, $user, $pipeline, $status, $assignee, $customFields) {
            $lead = new CrmLead;
            $lead->fill(Arr::only($data, self::LEAD_FIELDS));
            $lead->fill([
                'organization_id' => $this->org()->id,
                'pipeline_id' => $pipeline->id,
                'status' => $status,
                'priority' => $data['priority'] ?? 'medium',
                // Staff entries stay marked as their uploads (still "Added manually" as a source).
                'source' => in_array($data['source'] ?? 'manual', ['manual', null], true) && ! $this->canManage($user)
                    ? 'agent_upload' : ($data['source'] ?? 'manual'),
                'capture_method' => $data['capture_method'] ?? 'manual',
                'created_by_user_id' => $user->id,
                'assigned_to_user_id' => $assignee,
                'meta' => $data['meta'] ?? null,
                'custom_fields' => $customFields,
                'last_activity_at' => now(),
            ]);
            if ($lead->budget_amount !== null && blank($lead->budget_currency)) {
                $lead->budget_currency = $pipeline->currency_code;
            }
            $this->applyHotScore($lead);
            $lead->save();

            $this->replaceContacts($lead, $data['contacts'] ?? null);

            return $lead->fresh($this->relations());
        });

        $this->notifyAssignee($lead, $user);

        return $lead;
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function update(CrmLead $lead, array $data, User $user): CrmLead
    {
        $data = $this->normalizePayload($data);

        if (! $this->canManage($user)) {
            // Factory23 agent rule: no reassigning, no editing meta/converted_at.
            unset($data['assigned_to_user_id'], $data['converted_at']);
        }

        if (array_key_exists('status', $data)) {
            if (blank($data['status'])) {
                unset($data['status']);
            } else {
                $this->assertLabelExists((string) $data['status']);
            }
        }
        if (array_key_exists('pipeline_id', $data) && $data['pipeline_id']) {
            $data['pipeline_id'] = $this->resolvePipeline((int) $data['pipeline_id'], $user)->id;
        }

        $customFields = $this->resolvedCustomFields($data, is_array($lead->custom_fields) ? $lead->custom_fields : [], 'update');

        // Where a lead came from is a fact for website, WhatsApp, event, Smart Leads... leads,
        // so only leads typed in or imported can have their source changed, and never emptied.
        unset($data['capture_method']);
        if (array_key_exists('source', $data) && (blank($data['source']) || ! LeadOrigin::isEditable($lead->capture_method)
            || ! in_array($data['source'], LeadOrigin::manualKeys(), true))) {
            unset($data['source']);
        }

        $assigneeBefore = $lead->assigned_to_user_id;

        $updated = DB::transaction(function () use ($lead, $data, $user, $customFields) {
            $previousStatus = $lead->status;
            $lead->fill(Arr::only($data, self::LEAD_FIELDS));
            if ($customFields !== null) {
                $lead->custom_fields = $customFields;
            }

            if (array_key_exists('meta', $data) && $this->canManage($user)) {
                $lead->meta = array_replace($lead->meta ?? [], (array) ($data['meta'] ?? []));
            }
            foreach (['primary_interest', 'interests'] as $extra) {
                if (array_key_exists($extra, $data)) {
                    $lead->meta = array_replace($lead->meta ?? [], [$extra => $data[$extra]]);
                }
            }

            $statusChanged = $lead->isDirty('status');
            $lead->last_activity_at = now();
            $this->applyHotScore($lead);
            $lead->save();

            if (array_key_exists('contacts', $data)) {
                $this->replaceContacts($lead, $data['contacts']);
            } else {
                $this->syncPrimaryContact($lead);
            }

            if ($statusChanged) {
                $this->logStageChange($lead, $previousStatus, $user);
            }

            return $lead->fresh($this->relations());
        });

        if ((int) $updated->assigned_to_user_id !== (int) $assigneeBefore) {
            $this->notifyAssignee($updated, $user);
        }

        return $updated;
    }

    /** Tell a rep in the bell when someone else gives them a lead. */
    private function notifyAssignee(CrmLead $lead, User $actor): void
    {
        $assigneeId = (int) $lead->assigned_to_user_id;
        if ($assigneeId === 0 || $assigneeId === (int) $actor->id) {
            return;
        }

        $company = $lead->company_name ? " ({$lead->company_name})" : '';
        app(NotificationService::class)->notifyUser($assigneeId, [
            'type' => $lead->is_hot ? 'lead.hot_assigned' : 'lead.assigned',
            'category' => NotificationCategory::LEAD->value,
            'priority' => $lead->is_hot ? NotificationPriority::HIGH->value : NotificationPriority::NORMAL->value,
            'title' => ($lead->is_hot ? 'Hot lead assigned: ' : 'Lead assigned: ').$lead->name,
            'message' => "{$actor->name} assigned {$lead->name}{$company} to you.",
            'action_url' => '/crm/leads?leadId='.$lead->id,
            'reference_type' => 'crm_lead',
            'reference_id' => $lead->id,
        ]);
    }

    public function delete(CrmLead $lead, User $user): void
    {
        abort_unless($this->canManage($user) || $lead->created_by_user_id === $user->id, 403, 'You can only delete leads you created.');

        DB::transaction(function () use ($lead) {
            if ($lead->discovery_lead_id) {
                Lead::query()->whereKey($lead->discovery_lead_id)->update(['save_status' => Lead::SAVE_DRAFT]);
            }
            Lead::query()->where('organization_id', $lead->organization_id)
                ->where('meta->native_crm_lead_id', $lead->id)
                ->each(function (Lead $discovery) {
                    $meta = $discovery->meta ?? [];
                    unset($meta['native_crm_lead_id']);
                    $discovery->update(['meta' => $meta, 'save_status' => Lead::SAVE_DRAFT]);
                });
            $lead->update(['discovery_lead_id' => null]);
            $lead->delete();
        });
    }

    /**
     * @param  array<int, int|string>  $ids
     * @param  array<string, mixed>  $changes
     */
    public function bulkUpdate(array $ids, array $changes, User $user): int
    {
        $updated = 0;
        $leads = $this->visibleLeads($user)->whereIn('id', array_map('intval', $ids))->get();
        foreach ($leads as $lead) {
            $this->update($lead, Arr::only($changes, ['status', 'assigned_to_user_id']), $user);
            $updated++;
        }

        return $updated;
    }

    /**
     * Normalise aliases the dashboard and Factory23 accept (mobile → phone,
     * "GBP 5,000" budgets, profile_url, primary contact → lead fields).
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function normalizePayload(array $data): array
    {
        // Factory23 stage slugs for the default stages.
        if (isset($data['status']) && is_string($data['status'])) {
            $data['status'] = match ($data['status']) {
                'newly_lead', 'new_lead' => 'new',
                'won', 'closed_won' => 'converted',
                default => $data['status'],
            };
        }

        if (blank($data['phone'] ?? null) && filled($data['mobile'] ?? null)) {
            $data['phone'] = $data['mobile'];
        }

        if (array_key_exists('budget', $data) && ! array_key_exists('budget_amount', $data) && filled($data['budget'])) {
            if (preg_match('/^\s*([A-Za-z]{3})?\s*([\d,]+(?:\.\d+)?)\s*$/', (string) $data['budget'], $m)) {
                $data['budget_amount'] = (float) str_replace(',', '', $m[2]);
                if (! empty($m[1])) {
                    $data['budget_currency'] = strtoupper($m[1]);
                }
            }
        }
        if (array_key_exists('budget_currency', $data) && filled($data['budget_currency'])) {
            $data['budget_currency'] = strtoupper((string) $data['budget_currency']);
        }

        foreach (['name', 'email', 'phone', 'location', 'company_name', 'company_email', 'website', 'position', 'industry'] as $field) {
            if (array_key_exists($field, $data) && is_string($data[$field])) {
                $data[$field] = trim($data[$field]) === '' ? null : trim($data[$field]);
            }
        }
        if (array_key_exists('email', $data) && $data['email']) {
            $data['email'] = mb_strtolower($data['email']);
        }

        if (array_key_exists('website', $data)) {
            $data['website'] = $this->normalizeUrl($data['website']);
        }
        if (array_key_exists('profile_urls', $data)) {
            $data['profile_urls'] = $this->normalizeUrls($data['profile_urls']);
        }

        if (isset($data['contacts']) && is_array($data['contacts'])) {
            $contacts = [];
            foreach ($data['contacts'] as $contact) {
                if (! is_array($contact)) {
                    continue;
                }
                $name = trim((string) ($contact['name'] ?? ''));
                if ($name === '') {
                    continue;
                }
                $urls = $contact['profile_urls'] ?? (isset($contact['profile_url']) ? [$contact['profile_url']] : []);
                $contacts[] = [
                    'name' => $name,
                    'email' => filled($contact['email'] ?? null) ? mb_strtolower(trim((string) $contact['email'])) : null,
                    'phone' => filled($contact['phone'] ?? null) ? trim((string) $contact['phone']) : null,
                    'location' => filled($contact['location'] ?? null) ? trim((string) $contact['location']) : null,
                    'position' => filled($contact['position'] ?? null) ? trim((string) $contact['position']) : null,
                    'profile_urls' => $this->normalizeUrls($urls),
                ];
            }
            $data['contacts'] = $contacts;

            // Contact #0 becomes the lead's own person fields unless sent explicitly.
            if ($contacts !== []) {
                foreach (['name', 'email', 'phone', 'location'] as $field) {
                    if (blank($data[$field] ?? null) && filled($contacts[0][$field])) {
                        $data[$field] = $contacts[0][$field];
                    }
                }
            }
        }

        return $data;
    }

    /**
     * Factory23 resolvedCustomFields: validate custom field values against the
     * active field definitions. On update, a payload without custom_fields
     * leaves them untouched (null).
     *
     * @param  array<string, mixed>  $data
     * @param  array<string, mixed>  $existing
     * @return array<string, mixed>|null
     */
    public function resolvedCustomFields(array $data, array $existing, string $defaultMode): ?array
    {
        if ($defaultMode === 'update' && ! array_key_exists('custom_fields', $data)) {
            return null;
        }

        $mode = (string) ($data['custom_fields_mode'] ?? $defaultMode);
        if (! in_array($mode, ['create', 'update', 'import'], true)) {
            $mode = $defaultMode;
        }

        return LeadCustomFieldValues::normalize(
            LeadCustomFieldValues::visibleDefinitions($this->org()->id),
            is_array($data['custom_fields'] ?? null) ? $data['custom_fields'] : [],
            $existing,
            $mode,
        );
    }

    private function normalizeUrl(mixed $value): ?string
    {
        $value = trim((string) $value);
        if ($value === '') {
            return null;
        }
        if (! preg_match('#^https?://#i', $value)) {
            $value = 'https://'.$value;
        }
        $host = parse_url($value, PHP_URL_HOST);

        return is_string($host) && str_contains($host, '.') ? $value : null;
    }

    /**
     * @return array<int, string>
     */
    private function normalizeUrls(mixed $value): array
    {
        if (is_string($value)) {
            $value = preg_split('/[\s,;]+/', $value) ?: [];
        }

        return collect(is_array($value) ? $value : [])
            ->map(fn ($url) => $this->normalizeUrl($url))
            ->filter()->unique()->values()->all();
    }

    /**
     * Factory23 replaceContacts: delete and recreate in order.
     *
     * @param  array<int, array<string, mixed>>|null  $contacts
     */
    public function replaceContacts(CrmLead $lead, ?array $contacts): void
    {
        if ($contacts === null) {
            $this->syncPrimaryContact($lead);

            return;
        }

        $lead->contacts()->delete();
        foreach (array_values($contacts) as $index => $contact) {
            CrmLeadContact::query()->create(['crm_lead_id' => $lead->id, 'sort_order' => $index] + Arr::only($contact, [
                'name', 'email', 'phone', 'location', 'position', 'profile_urls',
            ]));
        }

        if ($contacts === []) {
            $this->syncPrimaryContact($lead);
        }
    }

    /** Keep contact #0 in step with the lead's own person fields. */
    public function syncPrimaryContact(CrmLead $lead): void
    {
        $primary = $lead->contacts()->orderBy('sort_order')->first();
        $fields = ['name' => $lead->name, 'email' => $lead->email, 'phone' => $lead->phone, 'location' => $lead->location];

        if ($primary) {
            $primary->update($fields);
        } elseif (filled($lead->email) || filled($lead->phone)) {
            CrmLeadContact::query()->create(['crm_lead_id' => $lead->id, 'sort_order' => 0, 'position' => $lead->position] + $fields);
        }
    }

    // ---------------------------------------------------------------------
    // Notes, activities, timeline
    // ---------------------------------------------------------------------

    public function addNote(CrmLead $lead, string $note, User $user): CrmLeadNote
    {
        $created = CrmLeadNote::query()->create([
            'organization_id' => $lead->organization_id, 'crm_lead_id' => $lead->id,
            'created_by_user_id' => $user->id, 'note' => $note,
        ]);
        $lead->forceFill(['last_activity_at' => now()])->save();

        return $created->load('creator');
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function addActivity(CrmLead $lead, array $data, User $user): CrmLeadActivity
    {
        return DB::transaction(function () use ($lead, $data, $user) {
            $activity = CrmLeadActivity::query()->create([
                'organization_id' => $lead->organization_id,
                'crm_lead_id' => $lead->id,
                'created_by_user_id' => $user->id,
                'type' => $data['type'],
                'title' => $data['title'] ?? null,
                'description' => $data['description'] ?? null,
                'happened_at' => isset($data['happened_at']) ? Carbon::parse($data['happened_at']) : now(),
                'due_at' => isset($data['due_at']) ? Carbon::parse($data['due_at']) : null,
                'meta' => $data['meta'] ?? null,
            ]);

            if ($activity->type === 'follow_up' && $activity->due_at) {
                $lead->reminders()->create([
                    'organization_id' => $lead->organization_id,
                    'owner_id' => $lead->assigned_to_user_id ?? $user->id,
                    'activity_id' => $activity->id,
                    'note' => (string) ($activity->description ?: $activity->title ?: 'Follow up'),
                    'due_at' => $activity->due_at,
                ]);
            }

            $lead->forceFill([
                'last_activity_at' => now(),
                'last_interaction' => $activity->title ?: Str::limit((string) $activity->description, 250),
                'last_interaction_at' => $activity->happened_at,
            ]);
            $this->evaluateHotTriggers($lead, $activity);
            $lead->save();

            return $activity->load('creator');
        });
    }

    private function logStageChange(CrmLead $lead, ?string $from, User $user): void
    {
        $names = $this->labels()->whereIn('slug', array_filter([$from, $lead->status]))->pluck('name', 'slug');
        CrmLeadActivity::query()->create([
            'organization_id' => $lead->organization_id,
            'crm_lead_id' => $lead->id,
            'created_by_user_id' => $user->id,
            'type' => 'stage_change',
            'title' => 'Stage changed',
            'description' => sprintf('Moved from %s to %s', $names[$from] ?? ($from ?: 'no stage'), $names[$lead->status] ?? $lead->status),
            'happened_at' => now(),
            'meta' => ['from' => $from, 'to' => $lead->status],
        ]);
    }

    /**
     * The lead timeline as ActivityEvent[] (lib/api/contracts/crm-activity.ts):
     * activities and notes, newest first.
     *
     * @return array<int, array<string, mixed>>
     */
    public function timeline(CrmLead $lead): array
    {
        $activities = $lead->activities()->with('creator')->latest('id')->limit(200)->get()
            ->map(fn (CrmLeadActivity $a) => $this->activityEvent($a));
        $notes = $lead->notes()->with('creator')->latest('id')->limit(200)->get()
            ->map(fn (CrmLeadNote $n) => [
                'id' => 'note-'.$n->id,
                'lead_id' => $lead->id,
                'type' => 'note',
                'actor_name' => $n->creator?->name ?? 'System',
                'summary' => $n->note,
                'metadata' => null,
                'due_at' => null,
                'created_at' => $n->created_at?->toIso8601String(),
            ]);

        return $activities->concat($notes)->sortByDesc('created_at')->values()->all();
    }

    /**
     * @return array<string, mixed>
     */
    public function activityEvent(CrmLeadActivity $activity): array
    {
        $type = in_array($activity->type, ['call', 'email', 'enquiry', 'note', 'follow_up', 'stage_change', 'automation_trigger', 'whatsapp'], true)
            ? $activity->type
            : 'note';
        $summary = (string) ($activity->description ?: $activity->title ?: Str::headline($activity->type));
        if ($type === 'whatsapp' && $activity->title && $activity->description) {
            $summary = $activity->title.': '.$activity->description;
        }

        return [
            'id' => $activity->id,
            'lead_id' => $activity->crm_lead_id,
            'type' => $type,
            'actor_name' => $activity->creator?->name ?? 'System',
            'summary' => $summary,
            'metadata' => $activity->meta,
            'due_at' => $activity->due_at?->toIso8601String(),
            'created_at' => ($activity->happened_at ?? $activity->created_at)?->toIso8601String(),
        ];
    }

    // ---------------------------------------------------------------------
    // Hot leads
    // ---------------------------------------------------------------------

    /** Fit score that flags a lead hot (Settings → Hot leads & scoring). */
    public static function hotScore(): int
    {
        return (int) config('reporting.hot_leads.flag_score', 80);
    }

    /** A strong fit score marks a lead hot as soon as it lands. */
    private function applyHotScore(CrmLead $lead): void
    {
        if (! $lead->is_hot && $lead->score !== null && $lead->score >= self::hotScore()) {
            $lead->is_hot = true;
            $lead->hot_trigger_reason = 'High fit score ('.(int) round($lead->score).')';
            $lead->hot_triggered_at = now();
        }
    }

    /** Hot triggers from automation settings (repeated enquiry, meeting, quote). */
    private function evaluateHotTriggers(CrmLead $lead, CrmLeadActivity $activity): void
    {
        if ($lead->is_hot) {
            return;
        }

        $triggers = app(CrmAutomationService::class)->settings()['hot_triggers'];
        $text = mb_strtolower(($activity->title ?? '').' '.($activity->description ?? ''));
        $reason = null;

        if ($triggers['repeated_enquiry'] && $activity->type === 'enquiry'
            && $lead->activities()->where('type', 'enquiry')->count() >= 2) {
            $reason = 'Repeated enquiry';
        } elseif ($triggers['meeting_requested'] && preg_match('/\b(meeting|demo|call back|schedule a call)\b/', $text)) {
            $reason = 'Meeting requested';
        } elseif ($triggers['quote_requested'] && preg_match('/\b(quote|quotation|pricing|proposal)\b/', $text)) {
            $reason = 'Quote requested';
        }

        if ($reason) {
            $lead->is_hot = true;
            $lead->hot_trigger_reason = $reason;
            $lead->hot_triggered_at = now();
        }
    }

    // ---------------------------------------------------------------------
    // Duplicates
    // ---------------------------------------------------------------------

    /**
     * GET /crm/leads/check-duplicate contract (email, then phone; contacts included).
     *
     * @return array<string, mixed>
     */
    public function checkDuplicate(User $user, ?string $email, ?string $phone, ?int $ignoreId = null): array
    {
        $email = filled($email) ? mb_strtolower(trim($email)) : null;
        $digits = filled($phone) ? preg_replace('/\D+/', '', (string) $phone) : null;

        $byEmail = $email ? $this->findByEmail($email, $ignoreId) : null;
        $byPhone = $digits && strlen($digits) >= 7 ? $this->findByPhone($digits, $ignoreId) : null;
        $lead = $byEmail ?? $byPhone;

        if (! $lead) {
            return ['exists' => false, 'match_field' => null, 'lead' => null];
        }

        $field = $byEmail && $byPhone && $byEmail->id === $byPhone->id ? 'both' : ($byEmail ? 'email' : 'phone');

        return [
            'exists' => true,
            'match_field' => $field,
            'lead' => [
                'id' => $lead->id, 'name' => $lead->name, 'email' => $lead->email, 'phone' => $lead->phone,
                'company_name' => $lead->company_name, 'status' => $lead->status,
            ],
        ];
    }

    private function findByEmail(string $email, ?int $ignoreId = null): ?CrmLead
    {
        return CrmLead::query()->where('organization_id', $this->org()->id)
            ->when($ignoreId, fn (Builder $q) => $q->whereKeyNot($ignoreId))
            ->where(fn (Builder $q) => $q->whereRaw('LOWER(email) = ?', [$email])
                ->orWhereHas('contacts', fn (Builder $c) => $c->whereRaw('LOWER(email) = ?', [$email])))
            ->orderBy('id')->first();
    }

    private function findByPhone(string $digits, ?int $ignoreId = null): ?CrmLead
    {
        $tail = substr($digits, -9);
        $candidates = CrmLead::query()->where('organization_id', $this->org()->id)
            ->when($ignoreId, fn (Builder $q) => $q->whereKeyNot($ignoreId))
            ->where(fn (Builder $q) => $q->where('phone', 'like', '%'.substr($tail, -4))
                ->orWhereHas('contacts', fn (Builder $c) => $c->where('phone', 'like', '%'.substr($tail, -4))))
            ->with('contacts')->orderBy('id')->limit(50)->get();

        return $candidates->first(function (CrmLead $lead) use ($tail) {
            $phones = collect([$lead->phone])->merge($lead->contacts->pluck('phone'))->filter();

            return $phones->contains(fn ($p) => str_ends_with(preg_replace('/\D+/', '', (string) $p), $tail));
        });
    }

    /** Match by email, then phone, then LinkedIn/profile URL. */
    public function findDuplicate(?string $email, ?string $phone, array $profileUrls = []): ?CrmLead
    {
        if (filled($email) && ($found = $this->findByEmail(mb_strtolower(trim($email))))) {
            return $found;
        }
        $digits = preg_replace('/\D+/', '', (string) $phone);
        if (strlen($digits) >= 7 && ($found = $this->findByPhone($digits))) {
            return $found;
        }
        foreach (array_filter($profileUrls) as $url) {
            $needle = rtrim(mb_strtolower((string) $url), '/');
            if (! str_contains($needle, 'linkedin.com/')) {
                continue;
            }
            $found = CrmLead::query()->where('organization_id', $this->org()->id)
                ->where('profile_urls', 'like', '%'.addcslashes(str_replace('/', '\\/', $needle), '%_').'%')
                ->orderBy('id')->first();
            if ($found) {
                return $found;
            }
        }

        return null;
    }
}
