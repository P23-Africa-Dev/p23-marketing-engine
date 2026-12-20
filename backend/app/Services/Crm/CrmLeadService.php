<?php

namespace App\Services\Crm;

use App\Enums\LeadFieldStatus;
use App\Enums\NotificationCategory;
use App\Enums\NotificationPriority;
use App\Models\Crm\CrmLabel;
use App\Models\Crm\CrmLead;
use App\Models\Crm\CrmLeadActivity;
use App\Models\Crm\CrmLeadContact;
use App\Models\Crm\CrmLeadNote;
use App\Models\Crm\CrmPipeline;
use App\Models\Lead;
use App\Models\LeadFieldDefinition;
use App\Models\Organization;
use App\Models\SocialSignal;
use App\Models\User;
use App\Services\Company\CompanyContextService;
use App\Services\Customers\CustomerConversionService;
use App\Services\Intent\SignalToLeadService;
use App\Services\Notification\NotificationService;
use App\Services\Reporting\LeadMilestones;
use App\Support\CompanyLogo;
use App\Support\Crm\LeadOrigin;
use App\Support\CustomerEngines;
use App\Support\LeadCustomFieldValues;
use App\Support\OrgContext;
use App\Support\Reporting\CrmMetricDefinitions;
use App\Support\Roles;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Arr;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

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
    // Defaults, pipelines, labels
    // ---------------------------------------------------------------------

    /** Factory23 ensureDefaultCrmSetup: runs lazily, idempotent. */
    public function ensureDefaults(): void
    {
        $orgId = $this->org()->id;
        if (CrmPipeline::query()->where('organization_id', $orgId)->exists()
            && CrmLabel::query()->where('organization_id', $orgId)->exists()) {
            return;
        }

        DB::transaction(function () use ($orgId) {
            Organization::query()->whereKey($orgId)->lockForUpdate()->first();

            if (! CrmPipeline::query()->where('organization_id', $orgId)->exists()) {
                CrmPipeline::query()->create([
                    'organization_id' => $orgId, 'name' => 'Default Pipeline', 'currency_code' => 'GBP',
                    'sort_order' => 0, 'is_default' => true,
                ]);
            }

            if (! CrmLabel::query()->where('organization_id', $orgId)->exists()) {
                $order = 0;
                foreach (self::DEFAULT_LABELS as $slug => [$name, $color]) {
                    CrmLabel::query()->create([
                        'organization_id' => $orgId, 'name' => $name, 'slug' => $slug, 'color' => $color,
                        'sort_order' => $order++, 'is_default' => $slug === 'new',
                        'is_won' => $slug === 'converted', 'is_lost' => $slug === 'lost',
                    ]);
                }
            }
        });
    }

    public function pipelines(): Builder
    {
        return CrmPipeline::query()->where('organization_id', $this->org()->id);
    }

    public function labels(): Builder
    {
        return CrmLabel::query()->where('organization_id', $this->org()->id);
    }

    /**
     * The request's pipeline, else the user's preferred one, else the default.
     */
    public function resolvePipeline(?int $id, User $user): CrmPipeline
    {
        $this->ensureDefaults();

        if ($id) {
            $pipeline = $this->pipelines()->find($id);
            if (! $pipeline) {
                throw ValidationException::withMessages(['pipeline_id' => 'Choose a pipeline that belongs to your workspace.']);
            }

            return $pipeline;
        }

        $preferred = $this->preferredPipelineId($user);

        return ($preferred ? $this->pipelines()->find($preferred) : null)
            ?? $this->pipelines()->orderByDesc('is_default')->orderBy('sort_order')->orderBy('id')->firstOrFail();
    }

    public function bulkImportEnabled(): bool
    {
        return (bool) ($this->org()->fresh()?->crm_bulk_import_enabled ?? true);
    }

    /**
     * CRM settings (Factory23 updateCrmSettings): owners and admins only.
     *
     * @param  array<string, mixed>  $data
     * @return array{bulk_import_enabled: bool}
     */
    public function updateSettings(User $user, array $data): array
    {
        if (! in_array(CompanyContextService::roleFor($user), ['owner', 'admin'], true)) {
            throw ValidationException::withMessages(['authorization' => 'Only owners and admins can change CRM settings.']);
        }

        if (array_key_exists('bulk_import_enabled', $data)) {
            $this->org()->forceFill(['crm_bulk_import_enabled' => (bool) $data['bulk_import_enabled']])->save();
        }

        return ['bulk_import_enabled' => $this->bulkImportEnabled()];
    }

    public function preferredPipelineId(User $user): ?int
    {
        $id = DB::table('crm_preferences')
            ->where('organization_id', $this->org()->id)
            ->where('user_id', $user->id)
            ->value('pipeline_id');

        return $id ? (int) $id : null;
    }

    public function setPreferredPipeline(User $user, int $pipelineId): void
    {
        $pipeline = $this->resolvePipeline($pipelineId, $user);
        DB::table('crm_preferences')->updateOrInsert(
            ['organization_id' => $this->org()->id, 'user_id' => $user->id],
            ['pipeline_id' => $pipeline->id, 'updated_at' => now(), 'created_at' => now()],
        );
    }

    public function defaultLabelSlug(): string
    {
        $this->ensureDefaults();

        return (string) ($this->labels()->orderByDesc('is_default')->orderBy('sort_order')->value('slug') ?? 'new');
    }

    public function assertLabelExists(string $slug): void
    {
        if (! $this->labels()->where('slug', $slug)->exists()) {
            throw ValidationException::withMessages(['status' => "The stage \"{$slug}\" does not exist."]);
        }
    }

    public function createPipeline(array $data): CrmPipeline
    {
        $this->ensureDefaults();
        $this->assertUniquePipelineName($data['name']);

        return CrmPipeline::query()->create([
            'organization_id' => $this->org()->id,
            'name' => trim($data['name']),
            'currency_code' => strtoupper($data['currency_code'] ?? 'GBP'),
            'engine' => CustomerEngines::normalize($data['engine'] ?? null),
            'sort_order' => (int) $this->pipelines()->max('sort_order') + 1,
            'is_default' => false,
        ]);
    }

    public function updatePipeline(CrmPipeline $pipeline, array $data): CrmPipeline
    {
        if (isset($data['name'])) {
            $this->assertUniquePipelineName($data['name'], $pipeline->id);
            $data['name'] = trim($data['name']);
        }
        if (isset($data['currency_code'])) {
            $data['currency_code'] = strtoupper($data['currency_code']);
        }
        if (array_key_exists('engine', $data)) {
            $data['engine'] = CustomerEngines::normalize($data['engine']);
        }
        $pipeline->update(Arr::only($data, ['name', 'currency_code', 'engine', 'sort_order']));

        return $pipeline;
    }

    private function assertUniquePipelineName(string $name, ?int $ignoreId = null): void
    {
        $exists = $this->pipelines()
            ->whereRaw('LOWER(name) = ?', [mb_strtolower(trim($name))])
            ->when($ignoreId, fn (Builder $q) => $q->whereKeyNot($ignoreId))
            ->exists();
        if ($exists) {
            throw ValidationException::withMessages(['name' => 'A pipeline with this name already exists.']);
        }
    }

    /**
     * @return array<string, mixed>
     */
    public function deletePipeline(CrmPipeline $pipeline, bool $force, ?int $reassignTo): array
    {
        return DB::transaction(function () use ($pipeline, $force, $reassignTo) {
            if ($pipeline->is_default) {
                throw ValidationException::withMessages(['pipeline' => 'Choose another default pipeline before deleting this one.']);
            }

            $count = CrmLead::query()->where('organization_id', $this->org()->id)->where('pipeline_id', $pipeline->id)->count();
            if ($count > 0 && ! $force) {
                throw ValidationException::withMessages([
                    'pipeline_usage_count' => (string) $count,
                    'message' => "{$count} lead(s) use this pipeline. Confirm to move them before deleting.",
                ]);
            }

            $fallback = ($reassignTo ? $this->pipelines()->whereKeyNot($pipeline->id)->find($reassignTo) : null)
                ?? $this->pipelines()->whereKeyNot($pipeline->id)->orderByDesc('is_default')->orderBy('sort_order')->firstOrFail();

            CrmLead::query()->where('organization_id', $this->org()->id)->where('pipeline_id', $pipeline->id)
                ->update(['pipeline_id' => $fallback->id]);
            DB::table('crm_preferences')->where('pipeline_id', $pipeline->id)->update(['pipeline_id' => null]);
            $pipeline->delete();

            return [
                'deleted_pipeline_id' => $pipeline->id,
                'reassigned_leads_count' => $count,
                'reassigned_to_pipeline_id' => $fallback->id,
                'reassigned_to_pipeline_name' => $fallback->name,
            ];
        });
    }

    public function setDefaultPipeline(CrmPipeline $pipeline): CrmPipeline
    {
        DB::transaction(function () use ($pipeline) {
            $this->pipelines()->update(['is_default' => false]);
            $pipeline->update(['is_default' => true]);
        });

        return $pipeline->fresh();
    }

    public function createLabel(array $data): CrmLabel
    {
        $this->closedSlugCache = [];
        $this->ensureDefaults();

        return CrmLabel::query()->create([
            'organization_id' => $this->org()->id,
            'name' => trim($data['name']),
            'slug' => $this->uniqueLabelSlug($data['name']),
            'color' => $data['color'] ?? '#2563EB',
            'sort_order' => (int) $this->labels()->max('sort_order') + 1,
            'is_default' => false,
            'is_won' => (bool) ($data['is_won'] ?? false),
        ]);
    }

    /**
     * Renaming changes the slug and rewrites every lead's status with it
     * (Factory23 behaviour), in one transaction.
     */
    public function updateLabel(CrmLabel $label, array $data): CrmLabel
    {
        $this->closedSlugCache = [];

        return DB::transaction(function () use ($label, $data) {
            if (isset($data['name']) && trim($data['name']) !== $label->name) {
                $oldSlug = $label->slug;
                $newSlug = $this->uniqueLabelSlug($data['name'], $label->id);
                $label->name = trim($data['name']);
                if ($newSlug !== $oldSlug && ! array_key_exists($oldSlug, self::DEFAULT_LABELS)) {
                    $label->slug = $newSlug;
                    CrmLead::withTrashed()->where('organization_id', $this->org()->id)->where('status', $oldSlug)
                        ->update(['status' => $newSlug]);
                }
            }
            if (isset($data['color'])) {
                $label->color = $data['color'];
            }
            if (array_key_exists('is_won', $data)) {
                $label->is_won = (bool) $data['is_won'];
                $affected = CrmLead::query()->where('organization_id', $this->org()->id)->where('status', $label->slug)
                    ->when($label->is_won, fn (Builder $q) => $q->whereNull('converted_at'), fn (Builder $q) => $q->whereNotNull('converted_at'))
                    ->pluck('id')->all();
                CrmLead::query()->where('organization_id', $this->org()->id)->where('status', $label->slug)
                    ->when($label->is_won, fn (Builder $q) => $q->whereNull('converted_at')->update(['converted_at' => now()]),
                        fn (Builder $q) => $q->update(['converted_at' => null]));
                // The bulk update skips model events: sync the customers side explicitly.
                DB::afterCommit(function () use ($affected) {
                    CrmLead::query()->whereIn('id', $affected)->get()
                        ->each(fn (CrmLead $lead) => app(CustomerConversionService::class)->syncFromLead($lead));
                });
            }
            $label->save();

            return $label;
        });
    }

    /**
     * Default stages keep their slug (the board and analytics key on it); any
     * custom stage gets a slug derived from its name, made unique.
     */
    private function uniqueLabelSlug(string $name, ?int $ignoreId = null): string
    {
        $base = Str::slug($name, '_') ?: 'stage';
        $slug = $base;
        $i = 1;
        while ($this->labels()->where('slug', $slug)->when($ignoreId, fn (Builder $q) => $q->whereKeyNot($ignoreId))->exists()) {
            $slug = $base.'_'.$i++;
        }

        return $slug;
    }

    /**
     * @param  array<int, int|string>  $orderedIds
     */
    public function reorderLabels(array $orderedIds): void
    {
        $ids = array_map('intval', $orderedIds);
        if (count($ids) !== $this->labels()->count() || $this->labels()->whereIn('id', $ids)->count() !== count(array_unique($ids))) {
            throw ValidationException::withMessages(['ordered_label_ids' => 'Include every stage exactly once.']);
        }
        DB::transaction(function () use ($ids) {
            foreach ($ids as $order => $id) {
                $this->labels()->whereKey($id)->update(['sort_order' => $order]);
            }
        });
    }

    /**
     * @return array<string, mixed>
     */
    public function deleteLabel(CrmLabel $label, bool $force): array
    {
        $this->closedSlugCache = [];

        return DB::transaction(function () use ($label, $force) {
            if ($this->labels()->count() <= 1) {
                throw ValidationException::withMessages(['label' => 'The last stage cannot be deleted.']);
            }
            if ($label->is_default) {
                throw ValidationException::withMessages(['label' => 'The initial stage cannot be deleted.']);
            }

            $count = CrmLead::query()->where('organization_id', $this->org()->id)->where('status', $label->slug)->count();
            if ($count > 0 && ! $force) {
                throw ValidationException::withMessages([
                    'label_usage_count' => (string) $count,
                    'message' => "{$count} lead(s) are in this stage. Confirm to move them before deleting.",
                ]);
            }

            $fallback = $this->labels()->whereKeyNot($label->id)->orderByDesc('is_default')->orderBy('sort_order')->firstOrFail();
            CrmLead::query()->where('organization_id', $this->org()->id)->where('status', $label->slug)
                ->get()->each(fn (CrmLead $lead) => $lead->update(['status' => $fallback->slug]));
            $label->delete();

            return [
                'deleted_label_id' => $label->id,
                'deleted_leads_count' => $count,
                'reassigned_to_label_slug' => $fallback->slug,
                'reassigned_to_label_name' => $fallback->name,
            ];
        });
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

    // ---------------------------------------------------------------------
    // Smart Leads / Social Listening hand-off
    // ---------------------------------------------------------------------

    /**
     * Save a Smart Leads discovery result into the CRM. A matching CRM lead
     * (same email / phone / LinkedIn profile) is enriched gap-only instead of
     * duplicated (Factory23 merge-from-create).
     *
     * @return array<string, mixed>
     */
    public function saveDiscovery(int $discoveryLeadId, ?int $pipelineId, User $user, string $captureMethod = 'smart_lead', ?int $signalId = null): array
    {
        $pipeline = $this->resolvePipeline($pipelineId, $user);

        return DB::transaction(function () use ($discoveryLeadId, $pipeline, $user, $captureMethod, $signalId) {
            $discovery = Lead::query()->where('organization_id', $this->org()->id)->with('company')
                ->lockForUpdate()->findOrFail($discoveryLeadId);

            $existing = CrmLead::query()->where('organization_id', $this->org()->id)
                ->where('discovery_lead_id', $discovery->id)->first();
            if (! $existing && ($linked = $discovery->meta['native_crm_lead_id'] ?? null)) {
                $existing = CrmLead::query()->where('organization_id', $this->org()->id)->find($linked);
            }
            if ($existing) {
                return $this->saveResult($discovery, $existing, true, false);
            }

            $payload = $this->payloadFromDiscovery($discovery, $captureMethod);
            $duplicate = $this->findDuplicate($payload['email'] ?? null, $payload['phone'] ?? null, $payload['profile_urls'] ?? []);

            if ($duplicate) {
                $updated = $this->fillGaps($duplicate, $payload);
                $meta = $discovery->meta ?? [];
                $meta['native_crm_lead_id'] = $duplicate->id;
                $discovery->forceFill([
                    'meta' => $meta,
                    'save_status' => Lead::SAVE_SAVED,
                    'crm_duplicate_of' => (string) $duplicate->id,
                    'crm_duplicate_reason' => 'Matching contact already in your CRM',
                    'crm_fields_updated' => $updated,
                ])->save();

                return $this->saveResult($discovery, $duplicate, false, true, $updated);
            }

            $lead = new CrmLead;
            $lead->fill(Arr::only($payload, self::LEAD_FIELDS));
            $lead->fill([
                'organization_id' => $this->org()->id,
                'pipeline_id' => $pipeline->id,
                'discovery_lead_id' => $discovery->id,
                'social_signal_id' => $signalId,
                'status' => $this->defaultLabelSlug(),
                'priority' => ($discovery->score ?? 0) >= self::hotScore() ? 'high' : 'medium',
                'score' => $discovery->score,
                'created_by_user_id' => $user->id,
                'assigned_to_user_id' => $user->id,
                'meta' => $payload['meta'],
            ]);
            $this->applyHotScore($lead);
            $lead->save();
            $this->replaceContacts($lead, $payload['contacts']);

            $meta = $discovery->meta ?? [];
            $meta['native_crm_lead_id'] = $lead->id;
            $discovery->forceFill(['meta' => $meta, 'save_status' => Lead::SAVE_SAVED])->save();

            CrmLeadActivity::query()->create([
                'organization_id' => $lead->organization_id, 'crm_lead_id' => $lead->id,
                'created_by_user_id' => $user->id, 'type' => 'automation_trigger',
                'title' => $captureMethod === 'social_listening' ? 'Added from Social Listening' : 'Added from Smart Leads',
                'description' => $discovery->meta['icp_relevance_reason'] ?? $discovery->summary,
                'happened_at' => now(),
                'meta' => array_filter(['discovery_lead_id' => $discovery->id, 'social_signal_id' => $signalId, 'score' => $discovery->score]),
            ]);

            return $this->saveResult($discovery, $lead, false, false);
        });
    }

    /**
     * Convert a social signal to a discovery lead (with the contact the
     * enrichment job found), then save it like a discovery result.
     *
     * @return array<string, mixed>
     */
    public function saveSignal(int $signalId, ?int $pipelineId, User $user): array
    {
        $signal = SocialSignal::query()->where('organization_id', $this->org()->id)->findOrFail($signalId);

        return DB::transaction(function () use ($signal, $pipelineId, $user) {
            $conversion = app(SignalToLeadService::class)->convert($signal, $this->org(), false);
            /** @var Lead $discovery */
            $discovery = $conversion['lead'];

            $meta = $discovery->meta ?? [];
            $contact = $signal->meta['contact'] ?? [];
            if (is_array($contact)) {
                $meta['email'] ??= $contact['email'] ?? null;
                $meta['phone'] ??= $contact['phone'] ?? null;
                $meta['contact_person'] ??= $contact['name'] ?? null;
            }
            foreach ($signal->enrichmentLogs()->get() as $log) {
                $meta['email'] ??= $log->found_email ?: null;
                $meta['phone'] ??= $log->found_phone ?: null;
            }
            $meta['social_post_url'] = $signal->post_url;
            $meta['social_signal_summary'] = $signal->summary;
            $discovery->update(['meta' => array_filter($meta, fn ($v) => $v !== null)]);

            $result = $this->saveDiscovery($discovery->id, $pipelineId, $user, 'social_listening', $signal->id);
            $signal->update(['lead_id' => $discovery->id, 'status' => 'synced']);

            return $result + ['signal_id' => $signal->id];
        });
    }

    /**
     * @return array<string, mixed>
     */
    private function payloadFromDiscovery(Lead $discovery, string $captureMethod): array
    {
        $meta = $discovery->meta ?? [];
        $isPerson = $discovery->leadType() === 'individual';
        $company = $discovery->company;

        $profileUrls = array_values(array_filter(array_unique(array_merge(
            (array) ($meta['profile_urls'] ?? []),
            array_filter([$meta['linkedin_url'] ?? null]),
        ))));

        $companyName = $isPerson
            ? ($meta['company'] ?? $meta['company_name'] ?? null)
            : ($meta['company'] ?? $company?->name ?? $discovery->name);
        $contactName = $isPerson ? $discovery->name : ($meta['contact_person'] ?? null);

        $contacts = [];
        $people = collect((array) ($meta['contacts'] ?? []))->filter(fn ($c) => is_array($c) && filled($c['name'] ?? null));
        if ($contactName || $people->isEmpty()) {
            $contacts[] = [
                'name' => $contactName ?: $discovery->name,
                'email' => $meta['email'] ?? null,
                'phone' => $meta['phone'] ?? null,
                'location' => $meta['location'] ?? $company?->location,
                'position' => $meta['title'] ?? null,
                'profile_urls' => $isPerson ? $profileUrls : [],
            ];
        }
        foreach ($people as $person) {
            $contacts[] = [
                'name' => $person['name'], 'email' => $person['email'] ?? null, 'phone' => $person['phone'] ?? null,
                'location' => $person['location'] ?? null, 'position' => $person['title'] ?? $person['position'] ?? null,
                'profile_urls' => array_values(array_filter([$person['linkedin_url'] ?? null])),
            ];
        }

        $payload = $this->normalizePayload([
            'name' => $discovery->name,
            'email' => $meta['email'] ?? $company?->email,
            'phone' => $meta['phone'] ?? $company?->phone,
            'location' => $meta['location'] ?? $company?->location,
            'company_name' => $companyName,
            'website' => $meta['website'] ?? $company?->website,
            'position' => $meta['title'] ?? null,
            'industry' => $meta['industry'] ?? $meta['sector'] ?? $company?->sector,
            'profile_urls' => $profileUrls,
            'source' => $captureMethod === 'social_listening' ? 'social_media' : 'smart_lead',
            'capture_method' => $captureMethod,
            'channel' => $this->channelFromUrls($profileUrls, (string) ($meta['signal_source'] ?? $discovery->source)),
            'summary' => $discovery->summary,
            'next_action' => $meta['next_action'] ?? null,
            'contacts' => $contacts,
        ]);

        $payload['meta'] = array_filter([
            'lead_type' => $discovery->leadType(),
            'icp_relevance_reason' => $meta['icp_relevance_reason'] ?? null,
            'icp_fit_score' => $meta['icp_fit_score'] ?? $discovery->score,
            'discovery_source' => $discovery->source,
            'post_url' => $meta['post_url'] ?? $meta['social_post_url'] ?? null,
            'social_signal_summary' => $meta['social_signal_summary'] ?? null,
            'logo_url' => $company?->logo_url,
            'latitude' => $discovery->latitude,
            'longitude' => $discovery->longitude,
        ], fn ($v) => $v !== null && $v !== '');

        return $payload;
    }

    private function channelFromUrls(array $urls, string $source): string
    {
        $haystack = mb_strtolower(implode(' ', $urls).' '.$source);
        foreach ([
            'linkedin' => 'linkedin', 'instagram' => 'instagram', 'tiktok' => 'tiktok', 'youtube' => 'youtube',
            'facebook' => 'facebook', 'meta' => 'facebook', 'twitter' => 'x', 'x.com' => 'x', 'x_' => 'x',
            'google' => 'google', 'places' => 'google', 'serper' => 'google', 'reddit' => 'other',
        ] as $needle => $channel) {
            if (str_contains($haystack, $needle)) {
                return $channel;
            }
        }

        return 'website';
    }

    /**
     * Factory23 merge-from-create: only blank fields are filled; contacts and
     * profile URLs are appended.
     *
     * @param  array<string, mixed>  $payload
     * @return array<int, string>
     */
    private function fillGaps(CrmLead $lead, array $payload): array
    {
        $updated = [];
        foreach (['email', 'phone', 'location', 'company_name', 'website', 'position', 'industry', 'summary', 'next_action'] as $field) {
            if (blank($lead->{$field}) && filled($payload[$field] ?? null)) {
                $lead->{$field} = $payload[$field];
                $updated[] = $field;
            }
        }
        $urls = array_values(array_unique(array_merge($lead->profile_urls ?? [], $payload['profile_urls'] ?? [])));
        if (count($urls) !== count($lead->profile_urls ?? [])) {
            $lead->profile_urls = $urls;
            $updated[] = 'profile_urls';
        }
        $lead->meta = array_replace($payload['meta'] ?? [], $lead->meta ?? []);
        $lead->last_activity_at = now();
        $lead->save();

        $known = $lead->contacts()->get();
        $order = (int) $known->max('sort_order') + 1;
        foreach ($payload['contacts'] ?? [] as $contact) {
            $match = $known->first(fn (CrmLeadContact $c) => (filled($contact['email']) && mb_strtolower((string) $c->email) === $contact['email'])
                || (filled($contact['phone']) && preg_replace('/\D+/', '', (string) $c->phone) === preg_replace('/\D+/', '', (string) $contact['phone']))
                || mb_strtolower($c->name) === mb_strtolower($contact['name']));
            if (! $match) {
                CrmLeadContact::query()->create(['crm_lead_id' => $lead->id, 'sort_order' => $order++] + $contact);
                $updated[] = 'contacts';
            }
        }

        return array_values(array_unique($updated));
    }

    /**
     * @param  array<int, string>  $updated
     * @return array<string, mixed>
     */
    private function saveResult(Lead $discovery, CrmLead $crm, bool $already, bool $duplicate, array $updated = []): array
    {
        return [
            'lead_id' => $discovery->id,
            'crm_lead_id' => $crm->id,
            'native_crm_lead_id' => $crm->id,
            'pipeline_id' => $crm->pipeline_id,
            'save_status' => Lead::SAVE_SAVED,
            'synced' => true,
            'already_synced' => $already,
            'crm_duplicate' => $duplicate,
            'crm_duplicate_reason' => $duplicate ? 'Matching contact already in your CRM' : null,
            'crm_fields_updated' => $updated,
        ];
    }

    // ---------------------------------------------------------------------
    // Import / export
    // ---------------------------------------------------------------------

    /**
     * Factory23 import: per-row validation, fuzzy stage matching, in-file and
     * database duplicate detection, create|skip|update policies. One failing
     * row never aborts the batch.
     *
     * @param  array<int, array<string, mixed>>  $rows
     * @return array<string, mixed>
     */
    public function import(array $rows, int $pipelineId, string $policy, User $user, bool $preview, int $rowOffset = 0): array
    {
        if (! $this->bulkImportEnabled()) {
            throw ValidationException::withMessages([
                'import' => 'Bulk import is turned off for your organisation. An owner or admin can turn it on in CRM settings.',
            ]);
        }

        $pipeline = $this->resolvePipeline($pipelineId, $user);
        $labels = $this->labels()->get();
        $fieldDefinitions = LeadCustomFieldValues::visibleDefinitions($this->org()->id);

        $failed = [];
        $duplicates = [];
        $skipped = [];
        $importedIds = [];
        $created = 0;
        $updatedCount = 0;
        $seen = [];

        foreach (array_values($rows) as $i => $raw) {
            $rowIndex = $rowOffset + $i + 1;
            [$row, $errors] = $this->validateImportRow((array) $raw, $labels, $fieldDefinitions);

            if ($errors !== []) {
                $failed[] = ['row_index' => $rowIndex, 'data' => $raw, 'errors' => array_values($errors), 'field_errors' => $errors];

                continue;
            }

            $keys = array_filter([
                filled($row['email'] ?? null) ? 'email:'.$row['email'] : null,
                strlen(preg_replace('/\D+/', '', (string) ($row['phone'] ?? ''))) >= 7 ? 'phone:'.preg_replace('/\D+/', '', (string) $row['phone']) : null,
            ]);
            $inFile = collect($keys)->first(fn ($key) => isset($seen[$key]));
            foreach ($keys as $key) {
                $seen[$key] ??= $rowIndex;
            }

            $existing = $this->findDuplicate($row['email'] ?? null, $row['phone'] ?? null);
            if ($existing) {
                $duplicates[] = ['row_index' => $rowIndex, 'data' => $raw, 'existing_lead_id' => $existing->id, 'existing_lead_name' => $existing->name];
            }

            if ($preview) {
                continue;
            }

            if ($inFile && $policy !== 'create') {
                $skipped[] = ['row_index' => $rowIndex, 'data' => $raw, 'reason' => "Duplicate of row {$seen[$inFile]} in this file"];

                continue;
            }

            if ($existing && $policy === 'skip') {
                $skipped[] = ['row_index' => $rowIndex, 'data' => $raw, 'reason' => 'A lead with this email or phone already exists'];

                continue;
            }

            try {
                if ($existing && $policy === 'update') {
                    if (! $this->canManage($user) && $existing->created_by_user_id !== $user->id && $existing->assigned_to_user_id !== $user->id) {
                        $skipped[] = ['row_index' => $rowIndex, 'data' => $raw, 'reason' => 'The matching lead belongs to someone else'];

                        continue;
                    }
                    $changes = array_filter($row, fn ($v) => $v !== null && $v !== '' && $v !== []);
                    if (! empty($row['custom_fields'])) {
                        // Only the columns present in the file change; other values stay.
                        $changes['custom_fields'] = array_replace(is_array($existing->custom_fields) ? $existing->custom_fields : [], $row['custom_fields']);
                        $changes['custom_fields_mode'] = 'import';
                    } else {
                        unset($changes['custom_fields']);
                    }
                    $this->update($existing, $changes + ['pipeline_id' => $pipeline->id], $user);
                    $updatedCount++;
                    $importedIds[] = $existing->id;
                } else {
                    $lead = $this->create($row + [
                        'pipeline_id' => $pipeline->id,
                        'capture_method' => 'import',
                        'source' => $row['source'] ?? 'bulk_import',
                        'custom_fields_mode' => 'import',
                    ], $user);
                    $created++;
                    $importedIds[] = $lead->id;
                }
            } catch (ValidationException $e) {
                $failed[] = ['row_index' => $rowIndex, 'data' => $raw, 'errors' => Arr::flatten($e->errors()), 'field_errors' => $e->errors()];
            } catch (\Throwable $e) {
                report($e);
                $failed[] = ['row_index' => $rowIndex, 'data' => $raw, 'errors' => ['This row could not be saved.'], 'server_error' => true];
            }
        }

        if ($preview) {
            return [
                'total_rows' => count($rows),
                'valid_count' => count($rows) - count($failed),
                'duplicate_count' => count($duplicates),
                'error_rows' => $failed,
                'duplicate_rows' => $duplicates,
            ];
        }

        return [
            'imported_count' => $created,
            'updated_count' => $updatedCount,
            'skipped_count' => count($skipped),
            'failed_rows' => $failed,
            'skipped_rows' => $skipped,
            'imported_lead_ids' => $importedIds,
        ];
    }

    /**
     * @param  array<string, mixed>  $row
     * @return array{0: array<string, mixed>, 1: array<string, string>}
     */
    private function validateImportRow(array $row, Collection $labels, Collection $fieldDefinitions): array
    {
        $errors = [];
        $clean = $this->normalizePayload(Arr::only($row, [
            'name', 'email', 'phone', 'location', 'company_name', 'company_email', 'website', 'position', 'industry',
            'profile_urls', 'source', 'priority', 'budget_amount', 'budget_currency', 'budget', 'next_action', 'mobile',
        ]));
        unset($clean['budget'], $clean['mobile']);

        if (blank($clean['name'] ?? null)) {
            $clean['name'] = $clean['company_name'] ?? null;
        }
        if (blank($clean['name'] ?? null)) {
            $errors['name'] = 'Name is required (or provide a company name).';
        } elseif (mb_strlen($clean['name']) > 255) {
            $errors['name'] = 'Name must be 255 characters or fewer.';
        }

        foreach (['email' => 'Email', 'company_email' => 'Company email'] as $field => $label) {
            if (filled($clean[$field] ?? null) && ! filter_var($clean[$field], FILTER_VALIDATE_EMAIL)) {
                $errors[$field] = "{$label} is not a valid email address.";
            }
        }
        if (filled($row['website'] ?? null) && blank($clean['website'] ?? null)) {
            $errors['website'] = 'Website is not a valid URL.';
        }
        if (filled($clean['phone'] ?? null) && mb_strlen($clean['phone']) > 40) {
            $errors['phone'] = 'Phone must be 40 characters or fewer.';
        }

        if (filled($clean['priority'] ?? null)) {
            $clean['priority'] = mb_strtolower((string) $clean['priority']);
            if (! in_array($clean['priority'], CrmLead::PRIORITIES, true)) {
                $errors['priority'] = 'Priority must be low, medium, high or urgent.';
            }
        } else {
            unset($clean['priority']);
        }

        if (isset($clean['budget_amount']) && $clean['budget_amount'] !== '' && $clean['budget_amount'] !== null) {
            $amount = str_replace(',', '', (string) $clean['budget_amount']);
            if (! is_numeric($amount) || (float) $amount < 0) {
                $errors['budget_amount'] = 'Budget must be a number of 0 or more.';
            } else {
                $clean['budget_amount'] = (float) $amount;
                $clean['budget_currency'] ??= 'GBP';
            }
        } else {
            unset($clean['budget_amount']);
        }
        if (filled($clean['budget_currency'] ?? null) && ! preg_match('/^[A-Z]{3}$/', $clean['budget_currency'])) {
            $errors['budget_currency'] = 'Currency must be a 3-letter code such as USD.';
        }

        if (filled($row['status'] ?? null)) {
            $match = $this->matchLabel((string) $row['status'], $labels);
            if ($match) {
                $clean['status'] = $match->slug;
            } else {
                $closest = $labels->sortBy(fn (CrmLabel $l) => levenshtein(mb_strtolower((string) $row['status']), mb_strtolower($l->name)))->first();
                $hint = $closest && levenshtein(mb_strtolower((string) $row['status']), mb_strtolower($closest->name)) <= 4
                    ? " Did you mean \"{$closest->name}\"?" : '';
                $errors['status'] = "Unknown stage \"{$row['status']}\".".$hint;
            }
        }

        $clean['custom_fields'] = [];
        if (array_key_exists('custom_fields', $row)) {
            if (! is_array($row['custom_fields'])) {
                $errors['custom_fields'] = 'Custom fields must be an object.';
            } else {
                try {
                    $clean['custom_fields'] = LeadCustomFieldValues::normalize($fieldDefinitions, $row['custom_fields'], [], 'import');
                } catch (ValidationException $e) {
                    foreach ($e->errors() as $key => $messages) {
                        $errors[str_starts_with((string) $key, 'custom_fields.') ? (string) $key : 'custom_fields'] = (string) ($messages[0] ?? 'Invalid value.');
                    }
                }
            }
        }

        return [$clean, $errors];
    }

    private function matchLabel(string $value, Collection $labels): ?CrmLabel
    {
        $key = Str::of($value)->lower()->trim()->replace(['-', ' '], '_')->toString();
        $aliases = ['new_lead' => 'new', 'newly_lead' => 'new', 'proposal' => 'proposal_sent', 'won' => 'converted', 'closed_won' => 'converted', 'closed_lost' => 'lost'];
        $key = $aliases[$key] ?? $key;

        return $labels->first(fn (CrmLabel $l) => $l->slug === $key
            || Str::of($l->name)->lower()->replace(['-', ' '], '_')->toString() === $key);
    }

    /**
     * Rows for the CSV export (Factory23 export headers).
     *
     * @return \Generator<int, array<int, string>>
     */
    public function exportRows(Builder $query): \Generator
    {
        // Resolve everything org-scoped now: the generator body runs while the
        // response streams, after the request's organization context is cleared.
        return $this->exportGenerator(
            $query,
            $this->labels()->pluck('name', 'slug'),
            LeadCustomFieldValues::visibleDefinitions($this->org()->id)->values(),
        );
    }

    /**
     * @param  Collection<string, string>  $labels
     * @return \Generator<int, array<int, string>>
     */
    private function exportGenerator(Builder $query, Collection $labels, Collection $customFields): \Generator
    {
        // Every active custom field becomes a column after the standard ones.
        yield array_merge(array_keys(self::EXPORT_COLUMNS), $customFields->map(fn (LeadFieldDefinition $f) => $f->label)->all());

        foreach ($query->reorder()->orderBy('id')->lazyById(250) as $lead) {
            $record = [
                'id' => $lead->id, 'name' => $lead->name, 'email' => $lead->email, 'phone' => $lead->phone,
                'location' => $lead->location, 'company_name' => $lead->company_name, 'company_email' => $lead->company_email,
                'website' => $lead->website, 'position' => $lead->position, 'industry' => $lead->industry,
                'profile_urls' => implode(' ', $lead->profile_urls ?? []),
                // The same source label as the CRM shows; an import of this file maps it back.
                'source' => LeadOrigin::label($lead->origin), 'source_detail' => LeadOrigin::detail($lead->source, (string) $lead->origin),
                'status_name' => $labels[$lead->status] ?? $lead->status, 'priority' => $lead->priority,
                'budget_amount' => $lead->budget_amount, 'budget_currency' => $lead->budget_currency,
                'pipeline_name' => $lead->pipeline?->name, 'assignee_name' => $lead->assignee?->name,
                'creator_name' => $lead->creator?->name, 'created_at' => $lead->created_at?->toIso8601String(),
                'updated_at' => $lead->updated_at?->toIso8601String(),
            ];

            $stored = is_array($lead->custom_fields) ? $lead->custom_fields : [];
            $values = array_merge(
                array_map(fn ($field) => (string) ($record[$field] ?? ''), array_values(self::EXPORT_COLUMNS)),
                $customFields->map(fn (LeadFieldDefinition $f) => LeadCustomFieldValues::exportValue($f, $stored[$f->key] ?? null))->all(),
            );

            // Neutralise spreadsheet formula injection.
            yield array_map(fn (string $value) => preg_match('/^[=+@\-\t\r]/', $value) ? "'".$value : $value, $values);
        }
    }

    // ---------------------------------------------------------------------
    // Summaries
    // ---------------------------------------------------------------------

    /**
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed>
     */
    /**
     * The kanban board in one request: every stage's real total and GBP value
     * under the active filters, plus its first page of cards. Further cards
     * come from the list endpoint with status + page, in the same order.
     *
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed>
     */
    public function board(User $user, array $filters, int $perStage): array
    {
        $this->ensureDefaults();
        $filters = Arr::except($filters, ['uncategorized', 'page', 'per_page']);
        $labels = $this->labels()->orderBy('sort_order')->get();

        if (filled($filters['status'] ?? null) && $filters['status'] !== 'all') {
            $labels = $labels->where('slug', $filters['status'])->values();
        } else {
            unset($filters['status']);
        }

        $totals = $this->filter($user, $filters)->reorder()->toBase()
            ->selectRaw('status, budget_currency, COUNT(*) as aggregate, SUM(budget_amount) as budget')
            ->groupBy('status', 'budget_currency')->get();
        $counts = $totals->groupBy('status')->map(fn ($rows) => (int) $rows->sum('aggregate'));
        $values = $totals->groupBy('status')->map(fn ($rows) => round($rows->sum(
            fn ($r) => CustomerEngines::toGbp($r->budget !== null ? (float) $r->budget : null, $r->budget_currency)
        ), 2));

        return [
            'total' => (int) $counts->sum(),
            'per_stage' => $perStage,
            'stages' => $labels->map(fn (CrmLabel $l) => [
                'status' => $l->slug, 'name' => $l->name, 'color' => $l->color,
                'count' => (int) ($counts[$l->slug] ?? 0),
                'value_gbp' => (float) ($values[$l->slug] ?? 0),
                'items' => ($counts[$l->slug] ?? 0) === 0 ? [] : $this->applySort($this->filter($user, $filters + ['status' => $l->slug]), $filters['sort'] ?? null)
                    ->limit($perStage)->get()->map(fn (CrmLead $lead) => $this->serialize($lead))->values()->all(),
            ])->values()->all(),
            'uncategorized' => (int) $counts->except($labels->pluck('slug')->all())->sum(),
        ];
    }

    /** SQL for the date a lead really arrived (falls back to created_at before the milestone migration). */
    private function acquiredColumn(): string
    {
        return LeadMilestones::ready() ? 'COALESCE(acquired_at, created_at)' : 'created_at';
    }

    public function pipelineSummary(User $user, array $filters): array
    {
        $this->ensureDefaults();
        $filters = Arr::except($filters, ['status', 'uncategorized']);
        $counts = $this->filter($user, $filters)->reorder()->toBase()
            ->selectRaw('status, COUNT(*) as aggregate')->groupBy('status')->pluck('aggregate', 'status');
        $labels = $this->labels()->orderBy('sort_order')->get();

        return [
            'total' => (int) $counts->sum(),
            'stages' => $labels->map(fn (CrmLabel $l) => [
                'status' => $l->slug, 'name' => $l->name, 'color' => $l->color, 'count' => (int) ($counts[$l->slug] ?? 0),
            ])->values()->all(),
            'uncategorized' => (int) $counts->except($labels->pluck('slug')->all())->sum(),
        ];
    }

    /**
     * The lead sources for the filter and the add/edit forms, with counts.
     *
     * @return array<string, mixed>
     */
    public function leadSources(User $user): array
    {
        $counts = $this->visibleLeads($user)->toBase()->selectRaw('origin, COUNT(*) as total')
            ->groupBy('origin')->pluck('total', 'origin');

        return [
            'groups' => collect(LeadOrigin::GROUPS)->map(fn ($label, $key) => [
                'key' => $key, 'label' => $label,
                'count' => (int) collect(LeadOrigin::ORIGINS)->filter(fn ($o) => $o['group'] === $key)
                    ->keys()->sum(fn ($origin) => (int) ($counts[$origin] ?? 0)),
            ])->values()->all(),
            'sources' => collect(LeadOrigin::options())->map(fn ($o) => $o + ['count' => (int) ($counts[$o['key']] ?? 0)])->all(),
        ];
    }

    /**
     * Factory23 leadsAnalytics: totals, week-over-week growth, Mon–Sun trend.
     *
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed>
     */
    public function leadsAnalytics(User $user, array $filters): array
    {
        $query = fn () => $this->filter($user, $filters)->reorder();
        $now = now();
        $weekStart = $now->copy()->startOfWeek();
        $elapsed = $weekStart->diffInSeconds($now);
        $lastWeekStart = $weekStart->copy()->subWeek();

        // Dated by when each lead really arrived, so an import of old website
        // records does not read as "new this week".
        $at = $this->acquiredColumn();
        $between = fn (Builder $q, Carbon $from, Carbon $to) => $q->whereRaw("$at >= ? AND $at <= ?", [$from->toDateTimeString(), $to->toDateTimeString()]);

        $thisWeek = $between($query(), $weekStart, $now)->count();
        $lastWeek = $between($query(), $lastWeekStart, $lastWeekStart->copy()->addSeconds($elapsed))->count();
        $growth = $lastWeek > 0 ? round(($thisWeek - $lastWeek) / $lastWeek * 100, 1) : ($thisWeek > 0 ? 100.0 : 0.0);

        $daily = $between($query(), $weekStart, $weekStart->copy()->endOfWeek())->toBase()
            ->selectRaw("$at as arrived_at")->get()
            ->groupBy(fn ($l) => Carbon::parse($l->arrived_at)->toDateString())->map->count();

        $trend = [];
        $highlight = null;
        $best = 0;
        for ($d = 0; $d < 7; $d++) {
            $date = $weekStart->copy()->addDays($d);
            $value = (int) ($daily[$date->toDateString()] ?? 0);
            $trend[] = ['day' => $date->format('D'), 'date' => $date->toDateString(), 'value' => $value];
            if ($value > $best) {
                $best = $value;
                $highlight = $date->format('D');
            }
        }

        $team = $query()->whereNotNull('created_by_user_id')->toBase();
        $top = (clone $team)->select('created_by_user_id')->selectRaw('COUNT(*) as total')
            ->groupBy('created_by_user_id')->orderByDesc('total')->orderBy('created_by_user_id')->first();
        $creator = $top ? User::query()->find($top->created_by_user_id) : null;

        return [
            'team_total' => $team->count(),
            'top_creator' => $creator ? [
                'id' => $creator->id, 'name' => $creator->name,
                'avatar_url' => $creator->avatarUrl(), 'total' => (int) $top->total,
            ] : null,
            'total_leads' => $query()->count(),
            'budget_total' => (float) $query()->sum('budget_amount'),
            'week_growth_percent' => abs($growth),
            'week_growth_direction' => $growth > 0 ? 'up' : ($growth < 0 ? 'down' : 'flat'),
            'daily_trend' => $trend,
            'month_new_leads' => $between($query(), $now->copy()->startOfMonth(), $now)->count(),
            'month_label' => $now->format('F'),
            'highlight_day' => $highlight,
            // Texts for the Pipeline page's ⓘ hints (they quote the current settings).
            'definitions' => CrmMetricDefinitions::all(),
        ];
    }

    public function leadsTrend(User $user, array $filters, string $period = 'week', ?string $date = null): array
    {
        unset($filters['created_from'], $filters['created_to']);

        $period = $period === 'month' ? 'month' : 'week';
        $anchor = $date !== null && $date !== ''
            ? Carbon::createFromFormat('Y-m-d', $date, (string) config('app.timezone'))->startOfDay()
            : now()->startOfDay();

        if ($period === 'month') {
            $start = $anchor->copy()->startOfMonth()->startOfDay();
            $end = $anchor->copy()->endOfMonth()->endOfDay();
        } else {
            $start = $anchor->copy()->startOfWeek(Carbon::MONDAY)->startOfDay();
            $end = $start->copy()->addDays(6)->endOfDay();
        }

        $query = $this->filter($user, $filters)->reorder()->toBase();
        $at = $this->acquiredColumn();
        $counts = (clone $query)
            ->whereRaw("$at BETWEEN ? AND ?", [$start->toDateTimeString(), $end->toDateTimeString()])
            ->selectRaw("DATE($at) as day, COUNT(*) as total")
            ->groupByRaw("DATE($at)")
            ->pluck('total', 'day');

        $weekdayLabels = [1 => 'Mon', 2 => 'Tues', 3 => 'Weds', 4 => 'Thurs', 5 => 'Fri', 6 => 'Sat', 0 => 'Sun'];
        $today = now()->startOfDay();
        $points = [];
        $total = 0;
        $highlightDate = null;
        $highlightValue = 0;

        for ($day = $start->copy(); $day->lte($end); $day->addDay()) {
            $key = $day->toDateString();
            $isFuture = $day->gt($today);
            $value = $isFuture ? 0 : (int) ($counts[$key] ?? 0);
            $total += $value;

            $points[] = [
                'date' => $key,
                'label' => $period === 'month' ? (string) $day->day : ($weekdayLabels[$day->dayOfWeek] ?? $day->format('D')),
                'value' => $value,
                'is_future' => $isFuture,
            ];

            if ($value > $highlightValue) {
                $highlightValue = $value;
                $highlightDate = $key;
            }
        }

        $earliest = (clone $query)->min(DB::raw($at));

        return [
            'period' => $period,
            'start' => $start->toDateString(),
            'end' => $end->toDateString(),
            'label' => $this->trendPeriodLabel($period, $start, $end),
            'points' => $points,
            'total' => $total,
            'highlight_date' => $highlightDate,
            'is_current' => $today->betweenIncluded($start, $end),
            'has_next' => $end->copy()->addDay()->startOfDay()->lte($today),
            'earliest_date' => $earliest !== null ? Carbon::parse((string) $earliest)->toDateString() : null,
        ];
    }

    /** "17 to 23 Nov 2026", "28 Sep to 4 Oct 2026", "29 Dec 2025 to 4 Jan 2026", "October 2026". */
    private function trendPeriodLabel(string $period, Carbon $start, Carbon $end): string
    {
        if ($period === 'month') {
            return $start->format('F Y');
        }

        if ($start->year !== $end->year) {
            return $start->format('j M Y').' to '.$end->format('j M Y');
        }

        if ($start->month !== $end->month) {
            return $start->format('j M').' to '.$end->format('j M Y');
        }

        return $start->format('j').' to '.$end->format('j M Y');
    }

    /**
     * @return array<string, mixed>
     */
    public function agentUploadsOverview(User $user): array
    {
        $query = fn () => $this->filter($user, ['source' => 'agent_upload'])->reorder();
        $top = $query()->toBase()->select('created_by_user_id')->selectRaw('COUNT(*) as total')
            ->whereNotNull('created_by_user_id')->groupBy('created_by_user_id')->orderByDesc('total')->first();
        $agent = $top ? User::query()->find($top->created_by_user_id) : null;

        return [
            'total_uploaded_leads' => $query()->count(),
            'top_agent' => $agent ? [
                'id' => $agent->id, 'name' => $agent->name, 'email' => $agent->email,
                'avatar_url' => $agent->avatarUrl(), 'total_uploads' => (int) $top->total,
            ] : null,
            'recent_leads' => $query()->with('creator')->latest('id')->limit(5)->get()->map(fn (CrmLead $l) => [
                'id' => $l->id, 'name' => $l->name, 'status' => $l->status, 'source' => $l->source,
                'created_at' => $l->created_at?->toIso8601String(), 'creator' => $this->actor($l->creator),
            ])->all(),
            'source_filter' => 'agent_upload',
        ];
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function assignees(): array
    {
        return User::query()->where('status', User::STATUS_ACTIVE)->orderBy('name')->get()
            ->map(fn (User $u) => [
                'id' => $u->id, 'name' => $u->name, 'email' => $u->email,
                'role' => match ($u->primaryRole()) {
                    Roles::ADMIN => 'owner', Roles::SUPERVISOR => 'admin', default => 'agent',
                },
            ])->all();
    }

    // ---------------------------------------------------------------------
    // Serialisation
    // ---------------------------------------------------------------------

    /**
     * @return array<string, mixed>|null
     */
    public function actor(?User $user): ?array
    {
        return $user ? ['id' => $user->id, 'name' => $user->name, 'email' => $user->email, 'avatar_url' => $user->avatarUrl()] : null;
    }

    /**
     * LeadApiItem (lib/api/crm.ts).
     *
     * @return array<string, mixed>
     */
    public function serialize(CrmLead $lead, bool $detail = false): array
    {
        $meta = $lead->meta ?? [];
        $inactiveDays = app(CrmAutomationService::class)->settings()['inactivity_threshold_days'];
        $closed = in_array($lead->status, $this->closedSlugs(), true);
        $lat = $meta['latitude'] ?? $lead->discoveryLead?->latitude;
        $lng = $meta['longitude'] ?? $lead->discoveryLead?->longitude;

        $data = [
            'id' => $lead->id,
            'company_id' => $lead->organization_id,
            'organization_id' => $lead->organization_id,
            'lead_type' => ($meta['lead_type'] ?? 'business') === 'individual' ? 'individual' : 'business',
            'pipeline_id' => $lead->pipeline_id,
            'company_location_id' => null,
            'linked_to_map' => $lat !== null && $lng !== null,
            'created_by_user_id' => $lead->created_by_user_id,
            'assigned_to_user_id' => $lead->assigned_to_user_id,
            'name' => $lead->name,
            'email' => $lead->email,
            'phone' => $lead->phone,
            'location' => $lead->location,
            'contacts' => $lead->contacts->map(fn (CrmLeadContact $c) => [
                'id' => $c->id, 'name' => $c->name, 'email' => $c->email, 'phone' => $c->phone,
                'location' => $c->location, 'position' => $c->position, 'profile_urls' => $c->profile_urls ?? [],
                'sort_order' => $c->sort_order,
            ])->values()->all(),
            'company_name' => $lead->company_name,
            'company_email' => $lead->company_email,
            'website' => $lead->website,
            'position' => $lead->position,
            'industry' => $lead->industry,
            'profile_urls' => $lead->profile_urls ?? [],
            'source' => $lead->source,
            'capture_method' => $lead->capture_method,
            // One answer to "where did this lead come from", the same on every page (LeadOrigin).
            'origin' => $lead->origin ?? LeadOrigin::resolve($lead->source, $lead->capture_method),
            'origin_label' => LeadOrigin::label($lead->origin ?? LeadOrigin::resolve($lead->source, $lead->capture_method)),
            'source_detail' => LeadOrigin::detail($lead->source, (string) $lead->origin),
            'source_editable' => LeadOrigin::isEditable($lead->capture_method),
            'channel' => $lead->channel ?? 'unknown',
            'status' => $lead->status,
            'priority' => $lead->priority,
            'budget_amount' => $lead->budget_amount !== null ? (float) $lead->budget_amount : null,
            'budget_currency' => $lead->budget_currency,
            'budget' => $lead->budget_amount !== null ? trim(($lead->budget_currency ?? '').' '.$lead->budget_amount) : null,
            'next_action' => $lead->next_action,
            'last_interaction' => $lead->last_interaction,
            'last_interaction_at' => $lead->last_interaction_at?->toIso8601String(),
            'summary' => $lead->summary,
            'score' => $lead->score,
            'meta' => (object) $meta,
            'custom_fields' => (object) array_intersect_key(
                is_array($lead->custom_fields) ? $lead->custom_fields : [],
                array_flip($this->activeFieldKeys()),
            ),
            'converted_at' => $lead->converted_at?->toIso8601String(),
            'creator' => $this->actor($lead->creator),
            'assignee' => $this->actor($lead->assignee),
            'pipeline' => $lead->pipeline ? [
                'id' => $lead->pipeline->id, 'name' => $lead->pipeline->name, 'currency_code' => $lead->pipeline->currency_code,
            ] : null,
            'latitude' => $lat,
            'longitude' => $lng,
            'map_url' => $lat !== null && $lng !== null ? 'https://maps.google.com/?q='.$lat.','.$lng : null,
            'logo_url' => $meta['logo_url'] ?? CompanyLogo::fromWebsite($lead->website),
            'primary_interest' => $meta['primary_interest'] ?? null,
            'interests' => $meta['interests'] ?? [],
            'last_activity_at' => $lead->last_activity_at?->toIso8601String(),
            'stage_entered_at' => $lead->stage_entered_at?->toIso8601String(),
            // Same rule as the "hot" filter: flagged, or a fit score at the Settings threshold.
            'is_hot' => (bool) $lead->is_hot || ($lead->score !== null && $lead->score >= self::hotScore()),
            'hot_trigger_reason' => $lead->hot_trigger_reason,
            'is_inactive' => ! $closed && $lead->last_activity_at !== null
                && $lead->last_activity_at->lt(now()->subDays($inactiveDays)),
            'recovery_status' => $lead->recovery_status,
            'discovery_lead_id' => $lead->discovery_lead_id,
            'social_signal_id' => $lead->social_signal_id,
            'engine' => $lead->engine ?? $lead->pipeline?->engine,
            'customer_id' => $lead->customer_id,
            'customer' => $lead->customer ? ['id' => $lead->customer->id, 'name' => $lead->customer->name] : null,
            'created_at' => $lead->created_at?->toIso8601String(),
            'updated_at' => $lead->updated_at?->toIso8601String(),
        ];

        if ($detail) {
            $data['notes'] = $lead->notes()->with('creator')->latest('id')->get()->map(fn (CrmLeadNote $n) => [
                'id' => $n->id, 'lead_id' => $lead->id, 'company_id' => $lead->organization_id, 'note' => $n->note,
                'creator' => $this->actor($n->creator), 'created_at' => $n->created_at?->toIso8601String(),
                'updated_at' => $n->updated_at?->toIso8601String(),
            ])->all();
            $data['activities'] = $lead->activities()->with('creator')->latest('id')->get()->map(fn (CrmLeadActivity $a) => [
                'id' => $a->id, 'lead_id' => $lead->id, 'company_id' => $lead->organization_id, 'type' => $a->type,
                'title' => $a->title, 'description' => $a->description, 'happened_at' => $a->happened_at?->toIso8601String(),
                'meta' => $a->meta, 'creator' => $this->actor($a->creator), 'created_at' => $a->created_at?->toIso8601String(),
                'updated_at' => $a->updated_at?->toIso8601String(),
            ])->all();
        }

        return $data;
    }
}
