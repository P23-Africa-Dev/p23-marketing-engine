<?php

namespace App\Models\Customers;

use App\Models\Crm\CrmLead;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * A customer account: a company that has bought from at least one business
 * engine. Status, health and lifetime value are derived
 * (App\Services\Customers\CustomerHealthService); don't set them by hand.
 */
class Customer extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'organization_id', 'source_crm_lead_id', 'owner_user_id', 'name', 'normalized_name', 'domain',
        'industry', 'city', 'country', 'website', 'email', 'phone', 'primary_engine', 'status',
        'status_changed_at', 'pinned_status', 'pinned_status_reason', 'pinned_by_user_id', 'pinned_at',
        'health_score', 'health_breakdown', 'health_computed_at', 'lifetime_value_usd', 'customer_since',
        'last_activity_at', 'inactive_at', 'meta',
    ];

    protected function casts(): array
    {
        return [
            'organization_id' => 'integer',
            'health_score' => 'integer',
            'health_breakdown' => 'array',
            'lifetime_value_usd' => 'decimal:2',
            'meta' => 'array',
            'status_changed_at' => 'datetime',
            'pinned_at' => 'datetime',
            'health_computed_at' => 'datetime',
            'customer_since' => 'datetime',
            'last_activity_at' => 'datetime',
            'inactive_at' => 'datetime',
        ];
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_user_id');
    }

    public function sourceLead(): BelongsTo
    {
        return $this->belongsTo(CrmLead::class, 'source_crm_lead_id');
    }

    public function engagements(): HasMany
    {
        return $this->hasMany(CustomerEngagement::class)->orderByDesc('starts_at')->orderByDesc('id');
    }

    public function contacts(): HasMany
    {
        return $this->hasMany(CustomerContact::class)->orderByDesc('is_primary')->orderBy('id');
    }

    public function activities(): HasMany
    {
        return $this->hasMany(CustomerActivity::class);
    }

    public function leads(): HasMany
    {
        return $this->hasMany(CrmLead::class, 'customer_id');
    }
}
