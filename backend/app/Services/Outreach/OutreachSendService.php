<?php

namespace App\Services\Outreach;

use App\Models\Organization;
use App\Models\OutreachActivity;
use App\Models\User;

/**
 * Draft-only stand-in for the Sales Engine's SendGrid sender. Every send
 * attempt fails with a clear message, which the UI shows as a toast.
 */
class OutreachSendService
{
    /**
     * @return array<string, mixed>
     */
    public function queueEmail(
        Organization $organization,
        User $user,
        string $toEmail,
        string $subject,
        string $body,
        ?OutreachActivity $activity = null,
        ?int $inboxId = null,
    ): array {
        throw new OutreachNotConfiguredException('email');
    }
}
