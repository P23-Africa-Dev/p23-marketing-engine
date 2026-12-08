<?php

namespace App\Models\Legacy;

use Illuminate\Database\Eloquent\Relations\BelongsTo;

class LegacyScheduledSession extends LegacyModel
{
    protected $table = 'legacy_scheduled_sessions';

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return array_merge(parent::casts(), [
            'session_date' => 'date',
        ]);
    }

    /**
     * @return BelongsTo<LegacyConsultationApplication, $this>
     */
    public function application(): BelongsTo
    {
        return $this->belongsTo(LegacyConsultationApplication::class, 'consultation_application_id', 'legacy_id');
    }
}
