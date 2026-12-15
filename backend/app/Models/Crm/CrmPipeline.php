<?php

namespace App\Models\Crm;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class CrmPipeline extends Model
{
    protected $fillable = ['organization_id', 'company_id', 'name', 'currency_code', 'engine', 'sort_order', 'is_default'];

    /** Factory23-compatible alias for organization_id. */
    public function setCompanyIdAttribute(mixed $value): void
    {
        $this->attributes['organization_id'] = (int) $value;
    }

    public function getCompanyIdAttribute(): int
    {
        return (int) $this->organization_id;
    }

    protected function casts(): array
    {
        return ['is_default' => 'boolean', 'sort_order' => 'integer', 'organization_id' => 'integer'];
    }

    public function leads(): HasMany
    {
        return $this->hasMany(CrmLead::class, 'pipeline_id');
    }

    /**
     * @return array<string, mixed>
     */
    public function toApi(): array
    {
        return [
            'id' => $this->id,
            'company_id' => $this->organization_id,
            'name' => $this->name,
            'currency_code' => $this->currency_code,
            'engine' => $this->engine,
            'sort_order' => $this->sort_order,
            'is_default' => $this->is_default,
        ];
    }
}
