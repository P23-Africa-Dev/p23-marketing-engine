<?php

namespace App\Services\WhatsApp;

use App\Models\WhatsApp\WhatsAppSetting;

/**
 * Caches the number's name, quality rating and messaging tier from Meta.
 */
class WhatsAppNumberInfo
{
    public function __construct(
        private readonly WhatsAppClient $client,
        private readonly WhatsAppAlerts $alerts,
    ) {}

    public function refreshIfStale(WhatsAppSetting $settings, int $maxAgeMinutes = 60): void
    {
        if ($settings->number_info_synced_at && $settings->number_info_synced_at->gt(now()->subMinutes($maxAgeMinutes))) {
            return;
        }
        $this->refresh($settings);
    }

    public function refresh(WhatsAppSetting $settings): void
    {
        try {
            $info = $this->client->phoneNumberInfo();
            $settings->forceFill([
                'number_info' => array_merge((array) $settings->number_info, [
                    'display_phone_number' => $info['display_phone_number'] ?? null,
                    'verified_name' => $info['verified_name'] ?? null,
                    'quality_rating' => $info['quality_rating'] ?? null,
                    'messaging_limit_tier' => $info['messaging_limit_tier'] ?? null,
                    'status' => $info['status'] ?? null,
                    'error' => null,
                ]),
                'number_info_synced_at' => now(),
            ])->save();

            if (strtoupper((string) ($info['quality_rating'] ?? '')) === 'RED' && $settings->greeting_enabled && ! $settings->isPaused()) {
                $reason = 'WhatsApp rates the number’s quality as low (red).';
                $settings->forceFill(['paused_at' => now(), 'paused_reason' => $reason])->save();
                $this->alerts->greetingsPaused($reason);
            }
        } catch (WhatsAppApiException $e) {
            $settings->forceFill([
                'number_info' => array_merge((array) $settings->number_info, ['error' => $e->getMessage()]),
                'number_info_synced_at' => now(),
            ])->save();
            if ($e->kind === WhatsAppApiException::KIND_AUTH) {
                $this->alerts->tokenInvalid($e->getMessage());
            }
        }
    }
}
