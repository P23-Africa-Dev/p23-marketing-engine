<?php

namespace App\Jobs;

use App\Models\WhatsApp\WhatsAppConversation;
use App\Models\WhatsApp\WhatsAppMessage;
use App\Services\WhatsApp\WhatsAppAlerts;
use App\Services\WhatsApp\WhatsAppApiException;
use App\Services\WhatsApp\WhatsAppClient;
use App\Services\WhatsApp\WhatsAppTimeline;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Storage;
use Throwable;

/**
 * Sends one queued WhatsApp message. The row is claimed (queued → sending)
 * before calling Meta, so a duplicate job or a retry after success never
 * sends twice. Only rate limits and network errors are retried.
 */
class SendWhatsAppMessageJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 5;

    public int $timeout = 90;

    public function __construct(public int $messageId)
    {
        $this->onQueue((string) config('whatsapp.queue', 'default'));
        $this->afterCommit();
    }

    /**
     * @return list<int>
     */
    public function backoff(): array
    {
        return [30, 120, 300, 900];
    }

    public function handle(WhatsAppClient $client, WhatsAppTimeline $timeline, WhatsAppAlerts $alerts): void
    {
        $claimed = WhatsAppMessage::query()->whereKey($this->messageId)
            ->where('status', WhatsAppMessage::STATUS_QUEUED)
            ->update(['status' => WhatsAppMessage::STATUS_SENDING, 'updated_at' => now()]);
        if ($claimed === 0) {
            return;
        }

        $message = WhatsAppMessage::query()->with('conversation', 'lead')->findOrFail($this->messageId);
        $conversation = $message->conversation;

        try {
            $wamid = $this->deliver($client, $message, $conversation);
        } catch (WhatsAppApiException $e) {
            $this->handleFailure($e, $message, $conversation, $timeline, $alerts);

            return;
        } catch (Throwable $e) {
            $this->markFailed($message, null, $e->getMessage(), $timeline);

            return;
        }

        // A status webhook may already have moved it past `sent`.
        $message->refresh();
        $message->forceFill([
            'wamid' => $wamid,
            'status' => ($message->status === WhatsAppMessage::STATUS_SENDING) ? WhatsAppMessage::STATUS_SENT : $message->status,
            'sent_at' => $message->sent_at ?? now(),
            'error_code' => null,
            'error_message' => null,
        ])->save();

        if ($conversation->reachability !== WhatsAppConversation::REACHABILITY_REACHABLE) {
            $conversation->forceFill(['reachability' => WhatsAppConversation::REACHABILITY_REACHABLE])->save();
        }
        $timeline->outcome($message);
    }

    private function deliver(WhatsAppClient $client, WhatsAppMessage $message, WhatsAppConversation $conversation): string
    {
        return match ($message->type) {
            'template' => $client->sendTemplate(
                $conversation->wa_id,
                (string) $message->template_name,
                (string) $message->template_language,
                (array) ($message->template_variables ?? []),
            ),
            'text' => $client->sendText($conversation->wa_id, (string) $message->body, $message->reply_to_wamid),
            'image', 'document' => $this->deliverMedia($client, $message, $conversation),
            default => throw new WhatsAppApiException('Unsupported outbound type: '.$message->type),
        };
    }

    private function deliverMedia(WhatsAppClient $client, WhatsAppMessage $message, WhatsAppConversation $conversation): string
    {
        $media = (array) $message->media;
        if (empty($media['meta_id'])) {
            $contents = Storage::disk((string) ($media['disk'] ?? 'local'))->get((string) ($media['path'] ?? ''));
            if ($contents === null) {
                throw new WhatsAppApiException('The attachment file is missing.');
            }
            $media['meta_id'] = $client->uploadMedia($contents, (string) $media['mime'], (string) ($media['filename'] ?? 'file'));
            $message->forceFill(['media' => $media])->save();
        }

        return $client->sendMediaById($conversation->wa_id, $message->type, (string) $media['meta_id'], $message->body, $media['filename'] ?? null);
    }

    private function handleFailure(WhatsAppApiException $e, WhatsAppMessage $message, WhatsAppConversation $conversation, WhatsAppTimeline $timeline, WhatsAppAlerts $alerts): void
    {
        if ($e->retryable() && $this->attempts() < $this->tries) {
            $message->forceFill([
                'status' => WhatsAppMessage::STATUS_QUEUED,
                'error_code' => $e->metaCode !== null ? (string) $e->metaCode : null,
                'error_message' => mb_substr($e->getMessage(), 0, 500),
            ])->save();
            $this->release($this->backoff()[min($this->attempts() - 1, 3)]);

            return;
        }

        if ($e->kind === WhatsAppApiException::KIND_NOT_ON_WHATSAPP) {
            $conversation->forceFill(['reachability' => WhatsAppConversation::REACHABILITY_NOT_ON_WHATSAPP])->save();
        }
        if ($e->kind === WhatsAppApiException::KIND_AUTH) {
            $alerts->tokenInvalid($e->getMessage());
        }

        $this->markFailed($message, $e->metaCode, $e->getMessage(), $timeline);
    }

    private function markFailed(WhatsAppMessage $message, ?int $code, string $error, WhatsAppTimeline $timeline): void
    {
        $message->forceFill([
            'status' => WhatsAppMessage::STATUS_FAILED,
            'error_code' => $code !== null ? (string) $code : null,
            'error_message' => mb_substr($error, 0, 500),
            'failed_at' => now(),
        ])->save();
        $timeline->outcome($message);
    }
}
