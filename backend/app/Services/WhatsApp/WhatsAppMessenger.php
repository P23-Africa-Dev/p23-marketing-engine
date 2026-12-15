<?php

namespace App\Services\WhatsApp;

use App\Jobs\SendWhatsAppMessageJob;
use App\Models\User;
use App\Models\WhatsApp\WhatsAppConversation;
use App\Models\WhatsApp\WhatsAppMessage;
use App\Models\WhatsApp\WhatsAppTemplate;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;

/**
 * The one way out: every WhatsApp message (rep, welcome, outreach) is
 * recorded as `queued` first and sent by SendWhatsAppMessageJob. The rules
 * live here: opt-out, unreachable numbers, the 24-hour window and
 * approved templates.
 */
class WhatsAppMessenger
{
    public const MAX_TEXT = 4096;

    public const MEDIA_TYPES = [
        'image' => ['image/jpeg', 'image/png'],
        'document' => ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'text/plain'],
    ];

    public function __construct(private readonly WhatsAppClient $client) {}

    public function sendText(
        WhatsAppConversation $conversation,
        string $body,
        ?User $user,
        ?string $replyToWamid = null,
        string $trigger = WhatsAppMessage::TRIGGER_MANUAL,
    ): WhatsAppMessage {
        $body = trim($body);
        if ($body === '') {
            throw new WhatsAppSendRefused('Write a message first.', 'empty');
        }
        $this->assertCanMessage($conversation);
        $this->assertWindowOpen($conversation);

        return $this->queue($conversation, [
            'type' => 'text',
            'body' => Str::limit($body, self::MAX_TEXT, ''),
            'reply_to_wamid' => $replyToWamid,
            'sent_by_user_id' => $user?->id,
            'trigger' => $trigger,
        ]);
    }

    /**
     * @param  list<string>  $values  body variables in order ({{1}}, {{2}} ...)
     */
    public function sendTemplate(
        WhatsAppConversation $conversation,
        WhatsAppTemplate $template,
        array $values,
        string $trigger,
        ?User $user = null,
        ?string $idempotencyKey = null,
    ): WhatsAppMessage {
        if ($idempotencyKey && ($existing = WhatsAppMessage::query()->where('idempotency_key', $idempotencyKey)->first())) {
            return $existing;
        }
        if (! $template->isApproved() || ! $template->isSendable()) {
            throw new WhatsAppSendRefused('That template is not approved by WhatsApp yet.', 'template_not_approved');
        }
        $this->assertCanMessage($conversation);

        $values = array_values(array_map(fn ($v) => trim((string) $v), $values));
        $needed = (int) $template->variable_count;
        if (count($values) < $needed || in_array('', array_slice($values, 0, $needed), true)) {
            throw new WhatsAppSendRefused('Fill in every template variable.', 'missing_variables');
        }
        $values = array_slice($values, 0, $needed);
        $positional = [];
        foreach ($values as $i => $value) {
            $positional[$i + 1] = $value;
        }

        try {
            return $this->queue($conversation, [
                'type' => 'template',
                'body' => $template->render($positional),
                'template_name' => $template->name,
                'template_language' => $template->language,
                'template_variables' => $values,
                'sent_by_user_id' => $user?->id,
                'trigger' => $trigger,
                'idempotency_key' => $idempotencyKey,
            ]);
        } catch (UniqueConstraintViolationException) {
            // Two workers raced on the same key: the other one won.
            return WhatsAppMessage::query()->where('idempotency_key', $idempotencyKey)->firstOrFail();
        }
    }

    public function sendMedia(WhatsAppConversation $conversation, UploadedFile $file, ?string $caption, ?User $user): WhatsAppMessage
    {
        $this->assertCanMessage($conversation);
        $this->assertWindowOpen($conversation);

        $mime = (string) $file->getMimeType();
        $type = collect(self::MEDIA_TYPES)->search(fn (array $mimes) => in_array($mime, $mimes, true));
        if ($type === false) {
            throw new WhatsAppSendRefused('Send a JPG/PNG image or a PDF/Office document.', 'unsupported_media');
        }

        $disk = (string) config('whatsapp.media_disk', 'local');
        $path = $file->store('whatsapp/outbound/'.now()->format('Y/m'), $disk);

        return $this->queue($conversation, [
            'type' => $type,
            'body' => filled($caption) ? Str::limit(trim((string) $caption), 1024, '') : null,
            'media' => [
                'disk' => $disk,
                'path' => $path,
                'mime' => $mime,
                'filename' => Str::limit($file->getClientOriginalName(), 200, ''),
                'size' => $file->getSize(),
            ],
            'sent_by_user_id' => $user?->id,
            'trigger' => WhatsAppMessage::TRIGGER_MANUAL,
        ]);
    }

    /** Mark the conversation read here and show blue ticks to the sender. */
    public function markRead(WhatsAppConversation $conversation): void
    {
        $conversation->forceFill(['unread_count' => 0])->save();

        $last = $conversation->messages()->where('direction', WhatsAppMessage::DIRECTION_IN)
            ->whereNotNull('wamid')->latest('id')->value('wamid');
        if ($last && $this->client->isConfigured()) {
            try {
                $this->client->markRead($last);
            } catch (WhatsAppApiException) {
                // Read receipts are cosmetic.
            }
        }
    }

    public function assertCanMessage(WhatsAppConversation $conversation): void
    {
        if (! $this->client->isConfigured()) {
            throw new WhatsAppSendRefused('WhatsApp is not connected yet.', 'not_configured');
        }
        if ($conversation->isOptedOut()) {
            throw new WhatsAppSendRefused('This person opted out of WhatsApp messages.', 'opted_out');
        }
        if ($conversation->isUnreachable()) {
            throw new WhatsAppSendRefused('This number is not on WhatsApp.', 'not_on_whatsapp');
        }
    }

    private function assertWindowOpen(WhatsAppConversation $conversation): void
    {
        if (! $conversation->windowOpen()) {
            throw new WhatsAppSendRefused(
                'It has been more than 24 hours since their last reply, so WhatsApp only allows an approved template.',
                'window_closed',
            );
        }
    }

    /**
     * @param  array<string, mixed>  $attributes
     */
    private function queue(WhatsAppConversation $conversation, array $attributes): WhatsAppMessage
    {
        $message = WhatsAppMessage::query()->create(array_merge([
            'organization_id' => $conversation->organization_id,
            'conversation_id' => $conversation->id,
            'crm_lead_id' => $conversation->crm_lead_id,
            'direction' => WhatsAppMessage::DIRECTION_OUT,
            'status' => WhatsAppMessage::STATUS_QUEUED,
        ], $attributes));

        $conversation->forceFill([
            'last_outbound_at' => now(),
            'last_message_at' => now(),
            'last_message_preview' => Str::limit(self::preview($message), 250, '…'),
            'status' => 'open',
        ])->save();

        SendWhatsAppMessageJob::dispatch($message->id);

        return $message;
    }

    public static function preview(WhatsAppMessage $message): string
    {
        $body = trim((string) $message->body);

        return match ($message->type) {
            'image' => '📷 '.($body !== '' ? $body : 'Photo'),
            'document' => '📄 '.($body !== '' ? $body : ($message->media['filename'] ?? 'Document')),
            'audio', 'voice' => '🎤 Voice message',
            'video' => '🎬 '.($body !== '' ? $body : 'Video'),
            'sticker' => 'Sticker',
            'location' => '📍 Location',
            default => $body !== '' ? $body : ucfirst((string) $message->type),
        };
    }
}
