<?php

namespace App\Models\Crm;

use Illuminate\Database\Eloquent\Model;

/**
 * A pipeline stage. Its slug is stored in crm_leads.status (Factory23 model).
 */
class CrmLabel extends Model
{
    protected $fillable = ['organization_id', 'name', 'slug', 'color', 'sort_order', 'is_default', 'is_won', 'is_lost'];

    protected function casts(): array
    {
        return [
            'is_default' => 'boolean',
            'is_won' => 'boolean',
            'is_lost' => 'boolean',
            'sort_order' => 'integer',
            'organization_id' => 'integer',
        ];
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
            'slug' => $this->slug,
            'color' => $this->color,
            'sort_order' => $this->sort_order,
            'is_default' => $this->is_default,
            'is_won' => $this->is_won,
        ];
    }
}
