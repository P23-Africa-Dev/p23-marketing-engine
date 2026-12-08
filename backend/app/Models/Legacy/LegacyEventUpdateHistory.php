<?php

namespace App\Models\Legacy;

use Illuminate\Database\Eloquent\Relations\BelongsTo;

class LegacyEventUpdateHistory extends LegacyModel
{
    protected $table = 'legacy_event_update_histories';

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return array_merge(parent::casts(), [
            'changed_fields' => 'array',
            'old_values' => 'array',
            'new_values' => 'array',
            'notifications_requested' => 'boolean',
        ]);
    }

    /**
     * @return BelongsTo<LegacyEvent, $this>
     */
    public function event(): BelongsTo
    {
        return $this->belongsTo(LegacyEvent::class, 'event_id', 'legacy_id');
    }
}
