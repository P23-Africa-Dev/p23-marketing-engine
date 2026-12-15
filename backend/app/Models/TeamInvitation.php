<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

/**
 * An invitation to join the workspace. The plain token only ever exists in
 * the emailed link; the table keeps its SHA-256 hash.
 */
class TeamInvitation extends Model
{
    public const TTL_DAYS = 7;

    protected $fillable = [
        'email',
        'role',
        'token_hash',
        'invited_by',
        'expires_at',
        'accepted_at',
        'revoked_at',
    ];

    protected function casts(): array
    {
        return [
            'expires_at' => 'datetime',
            'accepted_at' => 'datetime',
            'revoked_at' => 'datetime',
        ];
    }

    public function inviter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'invited_by');
    }

    /** Not accepted, not revoked and not expired. */
    public function scopePending(Builder $query): Builder
    {
        return $query->whereNull('accepted_at')->whereNull('revoked_at')->where('expires_at', '>', now());
    }

    public function isPending(): bool
    {
        return $this->accepted_at === null && $this->revoked_at === null && $this->expires_at->isFuture();
    }

    public static function hashToken(string $token): string
    {
        return hash('sha256', $token);
    }

    public static function findPendingByToken(string $token): ?self
    {
        return static::query()->pending()->where('token_hash', static::hashToken($token))->first();
    }

    /**
     * Give the invitation a fresh token and expiry; returns the plain token
     * for the link (it is not stored).
     */
    public function refreshToken(): string
    {
        $token = Str::random(48);
        $this->token_hash = static::hashToken($token);
        $this->expires_at = now()->addDays(self::TTL_DAYS);

        return $token;
    }
}
