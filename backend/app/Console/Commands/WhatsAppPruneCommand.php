<?php

namespace App\Console\Commands;

use App\Models\WhatsApp\WhatsAppWebhookEvent;
use Illuminate\Console\Command;

/**
 * Daily: drop raw webhook deliveries past the retention window. Messages
 * and conversations are kept; only the raw audit copies go.
 */
class WhatsAppPruneCommand extends Command
{
    protected $signature = 'whatsapp:prune';

    protected $description = 'Delete old raw WhatsApp webhook events';

    public function handle(): int
    {
        $days = max(1, (int) config('whatsapp.webhook_retention_days', 30));
        $deleted = WhatsAppWebhookEvent::query()->where('created_at', '<', now()->subDays($days))->delete();
        $this->info("Deleted {$deleted} webhook event(s) older than {$days} days.");

        return self::SUCCESS;
    }
}
