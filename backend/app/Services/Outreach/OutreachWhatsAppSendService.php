<?php

namespace App\Services\Outreach;

use App\Models\Organization;
use App\Models\OutreachActivity;
use App\Models\User;

/** Draft-only stand-in: WhatsApp sending is not available in the marketing engine. */
class OutreachWhatsAppSendService
{
    public function isConfigured(): bool
    {
        return false;
    }

    /**
     * @return array<string, mixed>
     */
    public function queueWhatsApp(Organization $organization, User $user, string $toPhone, string $body, ?OutreachActivity $activity = null): array
    {
        throw new WhatsAppNotConfiguredException;
    }
}
