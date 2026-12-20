<?php

namespace App\Models\EmailAutomation;

use Illuminate\Database\Eloquent\Model;

/** An address automated email must never go to again (unsubscribed, bounced, or added by the team). */
class EmailSuppression extends Model
{
    protected $fillable = ['organization_id', 'email', 'reason', 'source', 'created_by_user_id'];

    protected function casts(): array
    {
        return ['organization_id' => 'integer'];
    }
}
