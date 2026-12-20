<?php

namespace App\Models\EmailAutomation;

use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A sequence of timed emails (Email Automation). */
class EmailSequence extends Model
{
    public const TRIGGERS = ['manual', 'lead_created', 'lead_qualified'];

    public const TYPES = ['sequential_nurture', 'onboarding_welcome', 'behavioral_trigger', 're_engagement_winback', 'event_programme_countdown', 'milestone_renewal'];

    public const TONES = ['executive_corporate', 'warm_consultative', 'founder_casual', 'urgent_action'];

    protected $fillable = [
        'organization_id', 'name', 'automation_type', 'tone', 'engine', 'trigger', 'audience', 'status',
        'stop_on_reply', 'sender_user_id', 'created_by_user_id', 'activated_at',
    ];

    protected function casts(): array
    {
        return [
            'organization_id' => 'integer',
            'audience' => 'array',
            'stop_on_reply' => 'boolean',
            'activated_at' => 'datetime',
        ];
    }

    public function steps(): HasMany
    {
        return $this->hasMany(EmailSequenceStep::class)->orderBy('position');
    }

    public function enrollments(): HasMany
    {
        return $this->hasMany(EmailSequenceEnrollment::class);
    }

    public function sender(): BelongsTo
    {
        return $this->belongsTo(User::class, 'sender_user_id');
    }
}
