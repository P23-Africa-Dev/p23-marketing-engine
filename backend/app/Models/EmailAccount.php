<?php

declare(strict_types=1);

namespace App\Models;

use App\Services\Email\EmailAccountDTO;
use App\Services\Notification\OperationalAlerts;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

class EmailAccount extends Model
{
    use HasFactory;
    use SoftDeletes;

    protected $fillable = [
        'company_id',
        'user_id',
        'provider',
        'email',
        'display_name',
        'access_token_encrypted',
        'refresh_token_encrypted',
        'token_expires_at',
        'last_token_refresh_at',
        'scopes',
        'provider_metadata',
        'smtp_host',
        'smtp_port',
        'smtp_encryption',
        'smtp_username',
        'smtp_password_encrypted',
        'send_via_platform',
        'imap_host',
        'imap_port',
        'imap_encryption',
        'imap_username',
        'imap_password_encrypted',
        'history_id',
        'last_synced_at',
        'status',
        'is_default',
        'last_error_message',
        'last_error_at',
        'connected_at',
        'disconnected_at',
    ];

    protected function casts(): array
    {
        return [
            'access_token_encrypted' => 'encrypted',
            'refresh_token_encrypted' => 'encrypted',
            'smtp_password_encrypted' => 'encrypted',
            'imap_password_encrypted' => 'encrypted',
            'scopes' => 'array',
            'provider_metadata' => 'array',
            'token_expires_at' => 'datetime',
            'last_token_refresh_at' => 'datetime',
            'last_synced_at' => 'datetime',
            'last_error_at' => 'datetime',
            'connected_at' => 'datetime',
            'disconnected_at' => 'datetime',
            'is_default' => 'boolean',
            'send_via_platform' => 'boolean',
            'smtp_port' => 'integer',
            'imap_port' => 'integer',
        ];
    }

    protected static function booted(): void
    {
        // Tell the owner once when a working mailbox breaks.
        static::updated(function (EmailAccount $account) {
            $broken = ['error', 'expired'];
            if ($account->wasChanged('status') && in_array($account->status, $broken, true)
                && ! in_array($account->getOriginal('status'), $broken, true)) {
                app(OperationalAlerts::class)->mailboxBroken($account);
            }
        });
    }

    public function company(): BelongsTo
    {
        return $this->belongsTo(Organization::class, 'company_id');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * Convert to an EmailAccountDTO for use with providers.
     */
    public function toDTO(): EmailAccountDTO
    {
        return EmailAccountDTO::fromArray($this->toArray());
    }
}
