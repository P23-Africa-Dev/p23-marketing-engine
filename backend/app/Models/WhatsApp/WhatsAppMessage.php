<?php

namespace App\Models\WhatsApp;

use App\Models\Crm\CrmLead;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class WhatsAppMessage extends Model
{
    public const DIRECTION_IN = 'in';

    public const DIRECTION_OUT = 'out';

    public const STATUS_QUEUED = 'queued';

    public const STATUS_SENDING = 'sending';

    public const STATUS_SENT = 'sent';

    public const STATUS_DELIVERED = 'delivered';

    public const STATUS_READ = 'read';

    public const STATUS_FAILED = 'failed';

    public const STATUS_RECEIVED = 'received';

    /** Delivery progress only moves forward. */
    public const STATUS_RANK = [
        self::STATUS_QUEUED => 0,
        self::STATUS_SENDING => 1,
        self::STATUS_SENT => 2,
        self::STATUS_DELIVERED => 3,
        self::STATUS_READ => 4,
    ];

    public const TRIGGER_GREETING = 'greeting';

    public const TRIGGER_MANUAL = 'manual';

    public const TRIGGER_OUTREACH = 'outreach';

    public const TRIGGER_SYSTEM = 'system';

    protected $table = 'whatsapp_messages';

    protected $fillable = [
        'organization_id', 'conversation_id', 'crm_lead_id', 'direction', 'type', 'body',
        'template_name', 'template_language', 'template_variables', 'media', 'wamid', 'reply_to_wamid',
        'status', 'error_code', 'error_message', 'sent_by_user_id', 'trigger', 'idempotency_key',
        'sent_at', 'delivered_at', 'read_at', 'failed_at',
    ];

    protected function casts(): array
    {
        return [
            'organization_id' => 'integer',
            'conversation_id' => 'integer',
            'crm_lead_id' => 'integer',
            'sent_by_user_id' => 'integer',
            'template_variables' => 'array',
            'media' => 'array',
            'sent_at' => 'datetime',
            'delivered_at' => 'datetime',
            'read_at' => 'datetime',
            'failed_at' => 'datetime',
        ];
    }

    public function conversation(): BelongsTo
    {
        return $this->belongsTo(WhatsAppConversation::class, 'conversation_id');
    }

    public function lead(): BelongsTo
    {
        return $this->belongsTo(CrmLead::class, 'crm_lead_id');
    }

    public function sender(): BelongsTo
    {
        return $this->belongsTo(User::class, 'sent_by_user_id');
    }

    public function isOutbound(): bool
    {
        return $this->direction === self::DIRECTION_OUT;
    }
}
