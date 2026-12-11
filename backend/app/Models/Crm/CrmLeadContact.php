<?php

namespace App\Models\Crm;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CrmLeadContact extends Model
{
    protected $fillable = ['crm_lead_id', 'name', 'email', 'phone', 'location', 'position', 'profile_urls', 'sort_order'];

    protected function casts(): array
    {
        return ['profile_urls' => 'array', 'sort_order' => 'integer'];
    }

    public function lead(): BelongsTo
    {
        return $this->belongsTo(CrmLead::class, 'crm_lead_id');
    }
}
