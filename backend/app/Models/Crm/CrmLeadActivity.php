<?php

namespace App\Models\Crm;

use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CrmLeadActivity extends Model
{
    protected $fillable = [
        'organization_id', 'crm_lead_id', 'created_by_user_id', 'type', 'title',
        'description', 'happened_at', 'due_at', 'meta',
    ];

    protected function casts(): array
    {
        return ['meta' => 'array', 'happened_at' => 'datetime', 'due_at' => 'datetime'];
    }

    public function lead(): BelongsTo
    {
        return $this->belongsTo(CrmLead::class, 'crm_lead_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by_user_id');
    }
}
