<?php

namespace App\Models\Legacy;

use Illuminate\Database\Eloquent\Relations\HasMany;

class LegacyConsultationApplication extends LegacyModel
{
    protected $table = 'legacy_consultation_applications';

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return array_merge(parent::casts(), [
            'selected_goals' => 'array',
            'selected_challenges' => 'array',
            'draft_data' => 'array',
            'field_interactions' => 'array',
            'payment_assistance_requested_at' => 'datetime',
            'draft_created_at' => 'datetime',
            'submitted_at' => 'datetime',
            'last_activity_at' => 'datetime',
        ]);
    }

    /**
     * @return HasMany<LegacyConsultationPayment, $this>
     */
    public function payments(): HasMany
    {
        return $this->hasMany(LegacyConsultationPayment::class, 'consultation_application_id', 'legacy_id');
    }

    /**
     * @return HasMany<LegacyScheduledSession, $this>
     */
    public function scheduledSessions(): HasMany
    {
        return $this->hasMany(LegacyScheduledSession::class, 'consultation_application_id', 'legacy_id');
    }

    /**
     * @return HasMany<LegacyChatMessage, $this>
     */
    public function chatMessages(): HasMany
    {
        return $this->hasMany(LegacyChatMessage::class, 'consultation_application_id', 'legacy_id');
    }
}
