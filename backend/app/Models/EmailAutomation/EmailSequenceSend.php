<?php

namespace App\Models\EmailAutomation;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** One email a sequence sent (or failed to send). */
class EmailSequenceSend extends Model
{
    protected $fillable = ['email_sequence_enrollment_id', 'email_sequence_step_id', 'crm_email_message_id', 'email', 'status', 'error', 'sent_at'];

    protected function casts(): array
    {
        return ['sent_at' => 'datetime'];
    }

    public function enrollment(): BelongsTo
    {
        return $this->belongsTo(EmailSequenceEnrollment::class, 'email_sequence_enrollment_id');
    }
}
