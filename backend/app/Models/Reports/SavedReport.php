<?php

namespace App\Models\Reports;

use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A report someone saved (kind + period + options), optionally emailed on a schedule. */
class SavedReport extends Model
{
    protected $fillable = [
        'organization_id', 'name', 'kind', 'range', 'options', 'schedule', 'schedule_day', 'schedule_hour',
        'recipients', 'owner_user_id', 'next_run_at', 'last_run_at',
    ];

    protected function casts(): array
    {
        return [
            'organization_id' => 'integer',
            'options' => 'array',
            'recipients' => 'array',
            'schedule_day' => 'integer',
            'schedule_hour' => 'integer',
            'next_run_at' => 'datetime',
            'last_run_at' => 'datetime',
        ];
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_user_id');
    }
}
