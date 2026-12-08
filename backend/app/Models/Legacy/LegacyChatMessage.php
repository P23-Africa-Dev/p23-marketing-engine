<?php

namespace App\Models\Legacy;

use Illuminate\Database\Eloquent\Relations\BelongsTo;

class LegacyChatMessage extends LegacyModel
{
    protected $table = 'legacy_chat_messages';

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return array_merge(parent::casts(), [
            'is_read' => 'boolean',
            'sent_at' => 'datetime',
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
