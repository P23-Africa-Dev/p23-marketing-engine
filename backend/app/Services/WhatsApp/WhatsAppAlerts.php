<?php

namespace App\Services\WhatsApp;

use App\Models\User;
use App\Models\WhatsApp\WhatsAppSetting;
use App\Notifications\WhatsAppAdminAlertNotification;
use App\Support\OrgContext;
use App\Support\Roles;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Notification;

/**
 * Problems an admin must fix (expired token, quality drop). Emailed at
 * most once a day so a broken token does not page anyone per message.
 */
class WhatsAppAlerts
{
    public function tokenInvalid(string $detail): void
    {
        $this->send('The WhatsApp access token stopped working', 'Messages cannot be sent until WHATSAPP_ACCESS_TOKEN is replaced with a valid token. '.$detail);
    }

    public function greetingsPaused(string $reason): void
    {
        $this->send('Automatic WhatsApp welcomes were paused', $reason.' Review the number in Meta Business Manager, then resume from Settings ▸ WhatsApp.');
    }

    private function send(string $subject, string $body): void
    {
        $settings = WhatsAppSetting::for(OrgContext::workspace()->id);
        if ($settings->last_alert_at && $settings->last_alert_at->gt(now()->subDay())) {
            return;
        }
        $settings->forceFill(['last_alert_at' => now()])->save();

        Log::warning('WhatsApp alert: '.$subject, ['detail' => $body]);
        $admins = User::query()->where('status', User::STATUS_ACTIVE)
            ->whereHas('roles', fn ($q) => $q->where('name', Roles::ADMIN))->get();
        if ($admins->isNotEmpty()) {
            Notification::send($admins, new WhatsAppAdminAlertNotification($subject, $body));
        }
    }
}
