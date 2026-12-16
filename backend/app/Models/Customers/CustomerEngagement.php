<?php

namespace App\Models\Customers;

use App\Enums\EngagementStatus;
use App\Models\Crm\CrmLead;
use App\Support\CustomerEngines;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * One product a customer bought in a business engine: a won deal, a
 * membership term, a paid consultation.
 */
class CustomerEngagement extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'organization_id', 'customer_id', 'crm_lead_id', 'engine', 'product_name', 'tier', 'billing_type',
        'value', 'currency', 'value_usd', 'starts_at', 'ends_at', 'status', 'onboarding_steps_total',
        'onboarding_steps_done', 'renewed_from_id', 'source', 'source_ref', 'cancelled_at', 'meta',
    ];

    protected function casts(): array
    {
        return [
            'organization_id' => 'integer',
            'value' => 'decimal:2',
            'value_usd' => 'decimal:2',
            'starts_at' => 'datetime',
            'ends_at' => 'datetime',
            'cancelled_at' => 'datetime',
            'onboarding_steps_total' => 'integer',
            'onboarding_steps_done' => 'integer',
            'meta' => 'array',
        ];
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function lead(): BelongsTo
    {
        return $this->belongsTo(CrmLead::class, 'crm_lead_id');
    }

    public function scopeNotCancelled(Builder $query): Builder
    {
        return $query->where('status', '!=', EngagementStatus::CANCELLED->value);
    }

    public function isCancelled(): bool
    {
        return $this->status === EngagementStatus::CANCELLED->value;
    }

    public function isTerm(): bool
    {
        return in_array($this->billing_type, ['term', 'retainer'], true);
    }

    /** Value in British pounds (the reporting currency), from the original amount where known. */
    public function gbp(): float
    {
        return $this->value !== null
            ? CustomerEngines::toGbp((float) $this->value, $this->currency)
            : CustomerEngines::toGbp((float) $this->value_usd, 'USD');
    }
}
