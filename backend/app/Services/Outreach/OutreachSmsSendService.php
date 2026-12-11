<?php

namespace App\Services\Outreach;

use App\Models\Organization;
use App\Models\OutreachActivity;
use App\Models\User;

/** Draft-only stand-in: SMS sending is not available in the marketing engine. */
class OutreachSmsSendService
{
    /**
     * @return array<string, mixed>
     */
    public function queueSms(Organization $organization, User $user, string $toPhone, string $body, ?OutreachActivity $activity = null): array
    {
        throw new OutreachNotConfiguredException('SMS');
    }
}
