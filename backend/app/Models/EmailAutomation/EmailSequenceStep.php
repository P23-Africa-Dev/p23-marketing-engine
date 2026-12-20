<?php

namespace App\Models\EmailAutomation;

use Illuminate\Database\Eloquent\Model;

/** One email of a sequence: sent delay_hours after the previous one (after enrolment, for the first). */
class EmailSequenceStep extends Model
{
    protected $fillable = ['email_sequence_id', 'position', 'delay_hours', 'subject', 'body_text'];

    protected function casts(): array
    {
        return ['position' => 'integer', 'delay_hours' => 'integer'];
    }
}
