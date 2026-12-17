<?php

namespace App\Models\Analytics;

use Illuminate\Database\Eloquent\Model;

/**
 * One human browsing session on p23africa.com, built from the mirrored page
 * visits by App\Services\Analytics\WebSessionBuilder. Never edited by hand.
 */
class WebSession extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'started_at' => 'datetime',
            'ended_at' => 'datetime',
            'routes' => 'array',
            'engaged' => 'boolean',
            'high_intent' => 'boolean',
        ];
    }
}
