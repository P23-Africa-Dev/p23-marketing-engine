<?php

namespace App\Models\Automation;

use Illuminate\Database\Eloquent\Model;

class AutomationEvent extends Model
{
    protected $fillable = [
        'organization_id', 'type', 'subject_type', 'subject_id', 'engine', 'payload', 'dedupe_key',
        'occurred_at', 'consumed_at', 'consumed_by',
    ];

    protected function casts(): array
    {
        return [
            'organization_id' => 'integer',
            'subject_id' => 'integer',
            'payload' => 'array',
            'occurred_at' => 'datetime',
            'consumed_at' => 'datetime',
        ];
    }
}
