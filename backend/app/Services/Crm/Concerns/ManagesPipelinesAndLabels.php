<?php

namespace App\Services\Crm\Concerns;

use App\Models\Crm\CrmLabel;
use App\Models\Crm\CrmLead;
use App\Models\Crm\CrmPipeline;
use App\Models\Lead;
use App\Models\Organization;
use App\Models\User;
use App\Services\Company\CompanyContextService;
use App\Services\Crm\CrmLeadService;
use App\Services\Customers\CustomerConversionService;
use App\Support\CustomerEngines;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Default pipeline and stages, pipelines and labels (stages).
 *
 * Part of {@see CrmLeadService}: split out by section
 * only; it uses the service's constants, properties and helpers.
 */
trait ManagesPipelinesAndLabels
{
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
}
