<?php

namespace App\Models\Crm;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CrmDuplicateReview extends Model
{
    public const STATUS_PENDING = 'pending';

    public const STATUS_MERGED = 'merged';

    public const STATUS_KEPT = 'kept';

    public const STATUS_DISMISSED = 'dismissed';

    protected $fillable = [
        'organization_id', 'existing_lead_id', 'candidate_lead_id', 'match_field', 'match_value',
        'status', 'resolved_by_user_id', 'resolved_at',
    ];

    protected function casts(): array
    {
        return ['resolved_at' => 'datetime'];
    }

    public function existing(): BelongsTo
    {
        return $this->belongsTo(CrmLead::class, 'existing_lead_id');
    }

    public function candidate(): BelongsTo
    {
        return $this->belongsTo(CrmLead::class, 'candidate_lead_id');
    }
}
