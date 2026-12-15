<?php

namespace App\Services\Outreach;

use App\Models\Organization;
use App\Models\OutreachActivity;
use App\Models\User;
use App\Models\WhatsApp\WhatsAppMessage;
use App\Services\WhatsApp\ConversationResolver;
use App\Services\WhatsApp\WhatsAppClient;
use App\Services\WhatsApp\WhatsAppMessenger;
use App\Services\WhatsApp\WhatsAppNumber;
use App\Services\WhatsApp\WhatsAppSendRefused;

/**
 * Sends a reviewed outreach draft on WhatsApp through the shared messenger.
 * WhatsApp only allows free-form text within 24 hours of the person's last
 * message, so a cold number is refused with that reason (start the chat
 * from the CRM with an approved template instead).
 */
class OutreachWhatsAppSendService
{
    public function __construct(
        private readonly WhatsAppClient $client,
        private readonly WhatsAppNumber $numbers,
        private readonly ConversationResolver $resolver,
        private readonly WhatsAppMessenger $messenger,
    ) {}

    public function isConfigured(): bool
    {
        return $this->client->isConfigured();
    }

    /**
     * @return array<string, mixed>
     */
    public function queueWhatsApp(Organization $organization, User $user, string $toPhone, string $body, ?OutreachActivity $activity = null): array
    {
        if (! $this->isConfigured()) {
            throw new WhatsAppNotConfiguredException;
        }
        $waId = $this->numbers->waId($toPhone);
        if ($waId === null) {
            throw new WhatsAppSendRefused('Enter the number in international format, e.g. +234 801 234 5678.', 'invalid_number');
        }

        $conversation = $this->resolver->forWaId($organization->id, $waId);
        $message = $this->messenger->sendText($conversation, $body, $user, null, WhatsAppMessage::TRIGGER_OUTREACH);

        $activity?->forceFill(['delivery_status' => 'queued', 'to_phone' => WhatsAppNumber::e164($waId)])->save();

        return [
            'message_id' => null,
            'whatsapp_message_id' => $message->id,
            'sent' => false,
            'queued' => true,
            'delivery_status' => 'queued',
        ];
    }
}
