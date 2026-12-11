<?php

namespace App\Models;

use App\Models\Crm\CrmLead;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Lead extends Model
{
    public const STAGES = ['new', 'contacted', 'engaged', 'qualified', 'won', 'lost'];

    public const SAVE_DRAFT = 'draft';

    public const SAVE_SAVED = 'saved';

    public const SAVE_REJECTED = 'rejected';

    protected $fillable = [
        'organization_id',
        'company_id',
        'icp_profile_id',
        'name',
        'source',
        'score',
        'summary',
        'stage',
        'save_status',
        'rejected_at',
        'rejection_reason',
        'latitude',
        'longitude',
        'geocoded_at',
        'f23_lead_id',
        'synced_to_f23_at',
        'crm_duplicate_of',
        'crm_duplicate_reason',
        'crm_fields_updated',
        'meta',
    ];

    protected function casts(): array
    {
        return [
            'score' => 'float',
            'meta' => 'array',
            'crm_fields_updated' => 'array',
            'synced_to_f23_at' => 'datetime',
            'rejected_at' => 'datetime',
            'geocoded_at' => 'datetime',
            'latitude' => 'float',
            'longitude' => 'float',
        ];
    }

    public function leadType(): string
    {
        $meta = $this->meta ?? [];
        $type = $meta['lead_type'] ?? $meta['entity_type'] ?? 'business';

        return in_array($type, ['person', 'individual'], true) ? 'individual' : 'business';
    }

    /**
     * The native CRM lead this discovery result was saved as (if any).
     * Kept under the Sales Engine's relation name so ported code works as-is.
     */
    public function crmEntry(): HasOne
    {
        return $this->hasOne(CrmLead::class, 'discovery_lead_id');
    }

    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    public function icpProfile(): BelongsTo
    {
        return $this->belongsTo(IcpProfile::class);
    }

    public function outreachActivities(): HasMany
    {
        return $this->hasMany(OutreachActivity::class);
    }
}
