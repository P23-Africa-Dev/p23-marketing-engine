<?php

namespace App\Models\Legacy;

use Illuminate\Database\Eloquent\Relations\BelongsTo;

class LegacySeat extends LegacyModel
{
    protected $table = 'legacy_seats';

    /**
     * @return BelongsTo<LegacyEvent, $this>
     */
    public function event(): BelongsTo
    {
        return $this->belongsTo(LegacyEvent::class, 'event_id', 'legacy_id');
    }
}
