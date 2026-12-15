<?php

namespace App\Models\Customers;

use App\Models\Crm\CrmLead;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class LegacyLink extends Model
{
    protected $fillable = [
        'organization_id', 'legacy_resource', 'legacy_id', 'crm_lead_id', 'customer_id', 'customer_engagement_id',
        'outcome', 'note', 'processed_at',
    ];

    protected function casts(): array
    {
        return ['legacy_id' => 'integer', 'processed_at' => 'datetime'];
    }

    public function lead(): BelongsTo
    {
        return $this->belongsTo(CrmLead::class, 'crm_lead_id');
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }
}
