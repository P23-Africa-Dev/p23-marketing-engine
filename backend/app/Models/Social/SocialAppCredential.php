<?php

namespace App\Models\Social;

use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A social platform's developer-app keys, entered in Settings → Social
 * accounts. They take precedence over the env file's keys.
 */
class SocialAppCredential extends Model
{
    protected $fillable = ['provider', 'client_id', 'client_secret', 'options', 'check_status', 'check_message', 'checked_at', 'updated_by'];

    protected $hidden = ['client_secret'];

    protected function casts(): array
    {
        return [
            'client_secret' => 'encrypted',
            'options' => 'array',
            'checked_at' => 'datetime',
        ];
    }

    public function updatedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'updated_by');
    }
}
