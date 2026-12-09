<?php

declare(strict_types=1);

namespace App\Services\Notification;

use Illuminate\Support\Facades\Log;

/**
 * The marketing engine has no in-app notification centre yet. Code ported
 * from Factory23 still reports its events here; they are logged so nothing
 * is lost and a real channel can be plugged in later.
 */
class NotificationService
{
    /**
     * @param  array<string, mixed>  $payload
     */
    public function notifyUser(int $userId, array $payload): void
    {
        Log::info('CRM notification', ['user_id' => $userId, 'type' => $payload['type'] ?? null, 'title' => $payload['title'] ?? null]);
    }

    /**
     * @param  list<string>  $roles
     * @param  array<string, mixed>  $payload
     * @param  list<int>  $exceptUserIds
     */
    public function notifyCompanyRoles(int $companyId, array $roles, array $payload, array $exceptUserIds = []): void
    {
        Log::info('CRM notification', ['roles' => $roles, 'type' => $payload['type'] ?? null, 'title' => $payload['title'] ?? null]);
    }
}
