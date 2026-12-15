<?php

namespace App\Jobs;

use App\Models\WhatsApp\WhatsAppWebhookEvent;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Forwards a webhook delivery to the old P23 Africa site exactly as Meta
 * sent it (same bytes, same X-Hub-Signature-256). The old site shares the
 * app secret, so its own signature check passes unchanged.
 */
class RelayWhatsAppWebhookJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 5;

    public int $timeout = 30;

    public function __construct(public int $eventId)
    {
        $this->onQueue((string) config('whatsapp.queue', 'default'));
        $this->afterCommit();
    }

    /**
     * @return list<int>
     */
    public function backoff(): array
    {
        return [10, 60, 300, 900];
    }

    public function handle(): void
    {
        $url = (string) config('whatsapp.relay_url');
        $event = WhatsAppWebhookEvent::query()->find($this->eventId);
        if (! $event || $url === '' || $event->relay_status === 'relayed') {
            return;
        }

        $response = Http::withBody($event->raw_body, 'application/json')
            ->withHeaders([
                'X-Hub-Signature-256' => (string) $event->signature,
                'X-P23-Relayed-By' => 'marketing-engine',
            ])
            ->timeout(15)
            ->post($url);

        if ($response->successful()) {
            $event->forceFill(['relay_status' => 'relayed', 'relayed_at' => now()])->save();

            return;
        }

        $event->forceFill(['relay_status' => 'failed'])->save();
        // 4xx other than throttling will not get better on retry.
        if ($response->clientError() && $response->status() !== 429) {
            return;
        }

        throw new RuntimeException('WhatsApp relay failed with HTTP '.$response->status());
    }
}
