<?php

namespace App\Models\Social;

use Illuminate\Database\Eloquent\Model;

/** One account figure for one day (see config social_accounts.metrics). */
class SocialAccountMetric extends Model
{
    protected $fillable = ['social_account_id', 'date', 'metric', 'value'];

    protected function casts(): array
    {
        return ['date' => 'date', 'value' => 'float'];
    }
}
