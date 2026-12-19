<?php

namespace App\Models\Social;

use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * One of P23's own social accounts (a Facebook Page, an Instagram account,
 * a YouTube channel, a LinkedIn Page, an X or a TikTok account).
 *
 * status: connected | reconnect (token expired or revoked) | error (last sync failed)
 * tracked: counted in Analytics. Untracked accounts (Pages shared by the same
 * sign-in that aren't P23's) still sync but are left out of every figure.
 */
class SocialAccount extends Model
{
    public const CONNECTED = 'connected';

    public const RECONNECT = 'reconnect';

    public const ERROR = 'error';

    protected $fillable = [
        'provider', 'platform', 'external_id', 'name', 'handle', 'url', 'access_token', 'refresh_token',
        'token_expires_at', 'scopes', 'status', 'tracked', 'last_synced_at', 'last_error', 'meta', 'connected_by',
    ];

    protected $hidden = ['access_token', 'refresh_token'];

    protected function casts(): array
    {
        return [
            'access_token' => 'encrypted',
            'refresh_token' => 'encrypted',
            'token_expires_at' => 'datetime',
            'last_synced_at' => 'datetime',
            'tracked' => 'boolean',
            'scopes' => 'array',
            'meta' => 'array',
        ];
    }

    /** Only the accounts counted in Analytics. */
    /** Hours between scheduled syncs of this account (Settings → Social account analytics). */
    public function syncEveryHours(): int
    {
        $hours = $this->platform === 'x'
            ? config('social_accounts.x_sync_every_hours', 24)
            : config('social_accounts.sync_every_hours', 3);

        return max(1, (int) $hours);
    }

    /**
     * Due for a scheduled sync: never synced, or synced at least the interval ago.
     * The 15-minute allowance stops a sync that finished just after the hour
     * from slipping a whole extra hour.
     */
    public function syncDue(): bool
    {
        return $this->last_synced_at === null
            || $this->last_synced_at->lte(now()->subHours($this->syncEveryHours())->addMinutes(15));
    }

    public function scopeTracked(Builder $query): Builder
    {
        return $query->where('tracked', true);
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
