<?php

namespace App\Models\Crm;

use App\Models\Customers\Customer;
use App\Models\Lead;
use App\Models\User;
use App\Services\Customers\CustomerConversionService;
use App\Services\Notification\OperationalAlerts;
use App\Services\Reporting\LeadMilestones;
use App\Support\Crm\LeadOrigin;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Facades\DB;

/**
 * A CRM lead: the deal and the company in one row, with people as child
 * contacts (Factory23 CRM model). `status` holds a CrmLabel slug.
 */
class CrmLead extends Model
{
    use SoftDeletes;

    public const PRIORITIES = ['low', 'medium', 'high', 'urgent'];

    public const RECOVERY_STATUSES = ['eligible', 'in_progress', 'recovered', 'exhausted'];

    protected $fillable = [
        'organization_id', 'company_id', 'pipeline_id', 'engine', 'customer_id', 'discovery_lead_id', 'social_signal_id', 'created_by_user_id',
        'assigned_to_user_id', 'name', 'email', 'phone', 'location', 'company_name', 'company_email',
        'website', 'position', 'industry', 'profile_urls', 'source', 'capture_method', 'channel', 'status',
        'priority', 'budget_amount', 'budget_currency', 'next_action', 'last_interaction',
        'last_interaction_at', 'summary', 'score', 'is_hot', 'hot_trigger_reason', 'hot_triggered_at',
        'last_activity_at', 'stage_entered_at', 'lost_at', 'recovery_status', 'converted_at', 'meta',
        'custom_fields', 'acquired_at', 'engaged_at', 'qualified_at',
    ];

    protected function casts(): array
    {
        return [
            'organization_id' => 'integer',
            'profile_urls' => 'array',
            'meta' => 'array',
            'custom_fields' => 'array',
            'budget_amount' => 'decimal:2',
            'score' => 'float',
            'is_hot' => 'boolean',
            'last_interaction_at' => 'datetime',
            'hot_triggered_at' => 'datetime',
            'last_activity_at' => 'datetime',
            'stage_entered_at' => 'datetime',
            'lost_at' => 'datetime',
            'converted_at' => 'datetime',
            'acquired_at' => 'datetime',
            'engaged_at' => 'datetime',
            'qualified_at' => 'datetime',
        ];
    }

    /**
     * Factory23 LeadObserver: default pipeline/stage, and keep the
     * won/lost/stage timestamps in step with the status.
     */
    protected static function booted(): void
    {
        static::saving(function (CrmLead $lead) {
            // Where the lead came from, kept in step with how it was captured (LeadOrigin).
            if (! $lead->exists || $lead->isDirty(['source', 'capture_method']) || blank($lead->origin)) {
                $lead->origin = LeadOrigin::resolve($lead->source, $lead->capture_method);
            }

            if (! $lead->pipeline_id) {
                $lead->pipeline_id = CrmPipeline::query()
                    ->where('organization_id', $lead->organization_id)
                    ->orderByDesc('is_default')->orderBy('sort_order')->value('id');
            }

            if (blank($lead->status)) {
                $lead->status = CrmLabel::query()
                    ->where('organization_id', $lead->organization_id)
                    ->orderByDesc('is_default')->orderBy('sort_order')->value('slug') ?? 'new';
            }

            if (! $lead->exists || $lead->isDirty('status')) {
                $label = CrmLabel::query()
                    ->where('organization_id', $lead->organization_id)
                    ->where('slug', $lead->status)
                    ->first();

                $lead->stage_entered_at = now();

                if ($label?->is_won) {
                    $lead->converted_at ??= now();
                    if (in_array($lead->recovery_status, ['eligible', 'in_progress'], true)) {
                        $lead->recovery_status = 'recovered';
                    }
                } elseif (! $lead->isDirty('converted_at')) {
                    $lead->converted_at = null;
                }

                if (LeadMilestones::ready()) {
                    app(LeadMilestones::class)->applyStage($lead, $label);
                }

                if ($label?->is_lost) {
                    $lead->lost_at = now();
                    $lead->recovery_status ??= 'eligible';
                } elseif ($lead->lost_at && ! $label?->is_won) {
                    // Moving a lost lead back into the pipeline counts as recovering it.
                    $lead->lost_at = null;
                    if (in_array($lead->recovery_status, ['eligible', 'in_progress'], true)) {
                        $lead->recovery_status = 'recovered';
                    }
                }
            }

            $lead->last_activity_at ??= now();
        });

        // The bell: a lead that turns hot (OperationalAlerts decides who hears).
        // A lead made hot in the request that created it counts as new.
        static::saved(function (CrmLead $lead) {
            $isNew = $lead->wasRecentlyCreated;
            if (! $lead->is_hot || ! ($isNew || $lead->wasChanged('is_hot')) || OperationalAlerts::isMuted()) {
                return;
            }
            $id = $lead->id;
            DB::afterCommit(function () use ($id, $isNew) {
                $fresh = CrmLead::query()->find($id);
                if ($fresh?->is_hot) {
                    app(OperationalAlerts::class)->leadTurnedHot($fresh, $isNew);
                }
            });
        });

        // Customers: a deal entering or leaving a won stage creates or cancels
        // its customer engagement, once the surrounding transaction commits
        // (contacts are written after the lead row).
        static::saved(function (CrmLead $lead) {
            $changed = $lead->wasRecentlyCreated ? $lead->converted_at !== null : $lead->wasChanged('converted_at');
            if (! $changed) {
                return;
            }
            $id = $lead->id;
            DB::afterCommit(function () use ($id) {
                $fresh = CrmLead::query()->find($id);
                if ($fresh) {
                    app(CustomerConversionService::class)->syncFromLead($fresh);
                }
            });
        });
    }

    /**
     * Factory23-compatible alias: the ported CRM email code reads
     * $lead->company_id, which here is the workspace organization.
     */
    public function getCompanyIdAttribute(): int
    {
        return (int) $this->organization_id;
    }

    public function setCompanyIdAttribute(mixed $value): void
    {
        $this->attributes['organization_id'] = (int) $value;
    }

    public function pipeline(): BelongsTo
    {
        return $this->belongsTo(CrmPipeline::class, 'pipeline_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by_user_id');
    }

    public function assignee(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_to_user_id');
    }

    public function discoveryLead(): BelongsTo
    {
        return $this->belongsTo(Lead::class, 'discovery_lead_id');
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class, 'customer_id');
    }

    public function contacts(): HasMany
    {
        return $this->hasMany(CrmLeadContact::class, 'crm_lead_id')->orderBy('sort_order')->orderBy('id');
    }

    public function notes(): HasMany
    {
        return $this->hasMany(CrmLeadNote::class, 'crm_lead_id');
    }

    public function activities(): HasMany
    {
        return $this->hasMany(CrmLeadActivity::class, 'crm_lead_id');
    }

    public function reminders(): HasMany
    {
        return $this->hasMany(CrmReminder::class, 'crm_lead_id');
    }
}
