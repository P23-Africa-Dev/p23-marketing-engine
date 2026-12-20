<?php

namespace App\Models\EmailAutomation;

use App\Models\Crm\CrmLead;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A lead going through a sequence: which email is next and when. */
class EmailSequenceEnrollment extends Model
{
    protected $fillable = [
        'email_sequence_id', 'crm_lead_id', 'email', 'status', 'exit_reason', 'next_position', 'next_send_at',
        'enrolled_at', 'last_sent_at', 'finished_at',
    ];

    protected function casts(): array
    {
        return [
            'next_position' => 'integer',
            'next_send_at' => 'datetime',
            'enrolled_at' => 'datetime',
            'last_sent_at' => 'datetime',
            'finished_at' => 'datetime',
        ];
    }

    public function sequence(): BelongsTo
    {
        return $this->belongsTo(EmailSequence::class, 'email_sequence_id');
    }

    public function lead(): BelongsTo
    {
        return $this->belongsTo(CrmLead::class, 'crm_lead_id');
    }

    public function sends(): HasMany
    {
        return $this->hasMany(EmailSequenceSend::class);
    }
}
