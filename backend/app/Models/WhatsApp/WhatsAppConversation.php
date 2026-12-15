<?php

namespace App\Models\WhatsApp;

use App\Models\Crm\CrmLead;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * One WhatsApp number we talk to: its identity, consent, reachability and
 * inbox state. WhatsApp has a single thread per number, so the conversation
 * and the contact are the same row.
 */
class WhatsAppConversation extends Model
{
    public const REACHABILITY_UNKNOWN = 'unknown';

    public const REACHABILITY_REACHABLE = 'reachable';

    public const REACHABILITY_NOT_ON_WHATSAPP = 'not_on_whatsapp';

    /** Meta's customer service window: free-form messages only within it. */
    public const WINDOW_HOURS = 24;

    protected $table = 'whatsapp_conversations';

    protected $fillable = [
        'organization_id', 'wa_id', 'phone_e164', 'profile_name', 'crm_lead_id', 'assigned_user_id',
        'reachability', 'opted_in_at', 'opt_in_source', 'opted_out_at', 'last_inbound_at',
        'last_outbound_at', 'last_message_preview', 'last_message_at', 'unread_count', 'status',
    ];

    protected function casts(): array
    {
        return [
            'organization_id' => 'integer',
            'crm_lead_id' => 'integer',
            'assigned_user_id' => 'integer',
            'unread_count' => 'integer',
            'opted_in_at' => 'datetime',
            'opted_out_at' => 'datetime',
            'last_inbound_at' => 'datetime',
            'last_outbound_at' => 'datetime',
            'last_message_at' => 'datetime',
        ];
    }

    public function lead(): BelongsTo
    {
        return $this->belongsTo(CrmLead::class, 'crm_lead_id');
    }

    public function assignee(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_user_id');
    }

    public function messages(): HasMany
    {
        return $this->hasMany(WhatsAppMessage::class, 'conversation_id');
    }

    public function windowOpen(): bool
    {
        return $this->last_inbound_at !== null
            && $this->last_inbound_at->gt(now()->subHours(self::WINDOW_HOURS));
    }

    public function windowClosesAt(): ?Carbon
    {
        return $this->windowOpen() ? $this->last_inbound_at->copy()->addHours(self::WINDOW_HOURS) : null;
    }

    public function isOptedOut(): bool
    {
        return $this->opted_out_at !== null;
    }

    public function isUnreachable(): bool
    {
        return $this->reachability === self::REACHABILITY_NOT_ON_WHATSAPP;
    }

    /** Whether any message (template included) may be sent now. */
    public function canMessage(): bool
    {
        return ! $this->isOptedOut() && ! $this->isUnreachable();
    }

    public function displayName(): string
    {
        return $this->lead?->name ?: ($this->profile_name ?: $this->phone_e164);
    }
}
