<?php

namespace App\Models\WhatsApp;

use Illuminate\Database\Eloquent\Model;

/**
 * A webhook delivery from Meta, stored exactly as received (raw body and
 * signature) so it can be processed off the request and relayed unchanged.
 */
class WhatsAppWebhookEvent extends Model
{
    protected $table = 'whatsapp_webhook_events';

    protected $fillable = [
        'field', 'raw_body', 'signature', 'status', 'attempts', 'error',
        'relay_status', 'relayed_at', 'processed_at',
    ];

    protected function casts(): array
    {
        return [
            'attempts' => 'integer',
            'relayed_at' => 'datetime',
            'processed_at' => 'datetime',
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function payload(): array
    {
        $decoded = json_decode($this->raw_body, true);

        return is_array($decoded) ? $decoded : [];
    }
}
