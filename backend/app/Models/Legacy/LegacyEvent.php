<?php

namespace App\Models\Legacy;

use Illuminate\Database\Eloquent\Relations\HasMany;

class LegacyEvent extends LegacyModel
{
    protected $table = 'legacy_events';

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return array_merge(parent::casts(), [
            'event_date' => 'date',
            'booking_fields' => 'array',
            'translations' => 'array',
            'reminder_24hr_sent_at' => 'datetime',
            'reminder_15min_sent_at' => 'datetime',
        ]);
    }

    /**
     * @return HasMany<LegacySeat, $this>
     */
    public function seats(): HasMany
    {
        return $this->hasMany(LegacySeat::class, 'event_id', 'legacy_id');
    }

    /**
     * @return HasMany<LegacyEventFeedback, $this>
     */
    public function feedback(): HasMany
    {
        return $this->hasMany(LegacyEventFeedback::class, 'event_id', 'legacy_id');
    }

    /**
     * @return HasMany<LegacyEventUpdateHistory, $this>
     */
    public function updateHistories(): HasMany
    {
        return $this->hasMany(LegacyEventUpdateHistory::class, 'event_id', 'legacy_id');
    }

    /**
     * @return HasMany<LegacyEventClick, $this>
     */
    public function clicks(): HasMany
    {
        return $this->hasMany(LegacyEventClick::class, 'event_id', 'legacy_id');
    }

    /**
     * @return HasMany<LegacyEventClickLog, $this>
     */
    public function clickLogs(): HasMany
    {
        return $this->hasMany(LegacyEventClickLog::class, 'event_id', 'legacy_id');
    }
}
