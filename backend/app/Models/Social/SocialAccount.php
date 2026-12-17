<?php

namespace App\Models\Social;

use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * One of P23's own social accounts (a Facebook Page, an Instagram account,
 * a YouTube channel, a LinkedIn Page, an X or a TikTok account).
 *
 * status: connected | reconnect (token expired or revoked) | error (last sync failed)
 */
class SocialAccount extends Model
{
    public const CONNECTED = 'connected';

    public const RECONNECT = 'reconnect';

    public const ERROR = 'error';

    protected $fillable = [
        'provider', 'platform', 'external_id', 'name', 'handle', 'url', 'access_token', 'refresh_token',
        'token_expires_at', 'scopes', 'status', 'last_synced_at', 'last_error', 'meta', 'connected_by',
    ];

    protected $hidden = ['access_token', 'refresh_token'];

    protected function casts(): array
    {
        return [
            'access_token' => 'encrypted',
            'refresh_token' => 'encrypted',
            'token_expires_at' => 'datetime',
            'last_synced_at' => 'datetime',
            'scopes' => 'array',
            'meta' => 'array',
        ];
    }

    public function metrics(): HasMany
    {
        return $this->hasMany(SocialAccountMetric::class);
    }

    public function posts(): HasMany
    {
        return $this->hasMany(SocialPost::class);
    }

    public function connectedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'connected_by');
    }

    public function tokenExpired(): bool
    {
        return $this->token_expires_at !== null && $this->token_expires_at->isPast();
    }
}
