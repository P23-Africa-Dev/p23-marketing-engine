<?php

namespace App\Jobs;

use App\Models\WhatsApp\WhatsAppMessage;
use App\Models\WhatsApp\WhatsAppWebhookEvent;
use App\Services\WhatsApp\WebhookProcessor;
use App\Support\OrgContext;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Throwable;

/**
 * Applies a stored webhook delivery. A delivery status can arrive before
 * the send job has saved the message id; then the event is retried a few
 * times (processing is idempotent).
 */
class ProcessWhatsAppWebhookJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public const MAX_ATTEMPTS = 4;

    public int $tries = self::MAX_ATTEMPTS;

    public int $timeout = 120;

    public function __construct(public int $eventId)
    {
        $this->onQueue((string) config('whatsapp.queue', 'default'));
        $this->afterCommit();
    }

    public function handle(WebhookProcessor $processor): void
    {
        $event = WhatsAppWebhookEvent::query()->find($this->eventId);
        if (! $event || $event->status === 'processed') {
            return;
        }

        $previousOrg = OrgContext::get();
        $org = OrgContext::workspace();
        OrgContext::set($org);
        $event->increment('attempts');

        try {
            $unmatched = $processor->process($event->payload(), $org->id);
        } catch (Throwable $e) {
            $event->forceFill(['status' => 'failed', 'error' => mb_substr($e->getMessage(), 0, 1000)])->save();
            if ($this->attempts() < $this->tries) {
                $this->release(30 * $this->attempts());

                return;
            }
            report($e);

            return;
        } finally {
            OrgContext::set($previousOrg);
        }

        // Unknown message ids normally belong to messages sent by the old
        // site; wait only while one of ours is still being sent.
        $racing = $unmatched > 0 && WhatsAppMessage::query()
            ->where('status', WhatsAppMessage::STATUS_SENDING)
            ->where('updated_at', '>=', now()->subMinutes(10))->exists();
        if ($racing && $this->attempts() < $this->tries) {
            $event->forceFill(['status' => 'received'])->save();
            $this->release(20);

            return;
        }

        $event->forceFill(['status' => 'processed', 'processed_at' => now(), 'error' => null])->save();
    }
}
