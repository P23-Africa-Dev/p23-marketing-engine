<?php

namespace App\Console\Commands;

use App\Models\WhatsApp\WhatsAppSetting;
use App\Services\WhatsApp\TemplateService;
use App\Services\WhatsApp\WhatsAppApiException;
use App\Services\WhatsApp\WhatsAppClient;
use App\Services\WhatsApp\WhatsAppNumberInfo;
use App\Support\OrgContext;
use Illuminate\Console\Command;

/**
 * Hourly: refresh the number's quality and tier (pausing welcomes on a red
 * rating) and mirror the business account's templates.
 */
class WhatsAppSyncCommand extends Command
{
    protected $signature = 'whatsapp:sync';

    protected $description = 'Refresh WhatsApp number health and message templates';

    public function handle(WhatsAppClient $client, WhatsAppNumberInfo $numberInfo, TemplateService $templates): int
    {
        if (! $client->isConfigured()) {
            $this->line('WhatsApp is not configured.');

            return self::SUCCESS;
        }

        $org = OrgContext::workspace();
        $numberInfo->refresh(WhatsAppSetting::for($org->id));

        try {
            $this->info('Templates synced: '.$templates->sync($org->id));
        } catch (WhatsAppApiException $e) {
            $this->warn('Template sync failed: '.$e->getMessage());
        }

        return self::SUCCESS;
    }
}
