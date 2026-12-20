<?php

declare(strict_types=1);

namespace App\Services\Notification;

use App\Models\AppNotification;
use App\Models\User;
use Illuminate\Support\Facades\Log;

/**
 * Stores in-app notifications (the bell). Callers pass a payload with
 * type, category, priority, title, message, action_url, reference_type,
 * reference_id and metadata; unknown keys are ignored.
 */
class NotificationService
{
    /** Old Factory23 role names map onto this app's spatie roles. */
    private const ROLE_ALIASES = ['owner' => 'admin', 'admin' => 'admin', 'supervisor' => 'supervisor', 'staff' => 'staff', 'member' => 'staff'];

    /**
     * @param  array<string, mixed>  $payload
     */
    public function notifyUser(int $userId, array $payload): ?AppNotification
    {
        $user = User::query()->find($userId);
        if (! $user || ! $user->isActive()) {
            return null;
        }

        return $this->store($user, $payload);
    }

    /**
     * Notify every active user holding one of the roles. The company id is
     * kept for the ported callers; this app has a single workspace.
     *
     * @param  list<string>  $roles
     * @param  array<string, mixed>  $payload
     * @param  list<int>  $exceptUserIds
     */
    public function notifyCompanyRoles(int $companyId, array $roles, array $payload, array $exceptUserIds = []): int
    {
        $roleNames = array_values(array_unique(array_filter(array_map(
            fn (string $role) => self::ROLE_ALIASES[$role] ?? null,
            $roles,
        ))));
        if ($roleNames === []) {
            return 0;
        }

        $users = User::query()
            ->role($roleNames)
            ->where('status', User::STATUS_ACTIVE)
            ->whereNotIn('id', $exceptUserIds)
            ->get();

        foreach ($users as $user) {
            $this->store($user, $payload);
        }

        return $users->count();
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    public function store(User $user, array $payload): ?AppNotification
    {
        try {
            return AppNotification::query()->create([
                'user_id' => $user->id,
                'type' => (string) ($payload['type'] ?? 'system'),
                'category' => (string) ($payload['category'] ?? 'system'),
                'priority' => (string) ($payload['priority'] ?? 'normal'),
                'title' => str((string) ($payload['title'] ?? 'Notification'))->limit(250)->toString(),
                'message' => (string) ($payload['message'] ?? ''),
                'action_url' => self::safePath($payload['action_url'] ?? null),
                'reference_type' => $payload['reference_type'] ?? null,
                'reference_id' => isset($payload['reference_id']) ? (int) $payload['reference_id'] : null,
                'metadata' => $payload['metadata'] ?? null,
            ]);
        } catch (\Throwable $e) {
            // A notification must never break the action that raised it.
            Log::warning('In-app notification failed', ['user_id' => $user->id, 'type' => $payload['type'] ?? null, 'error' => $e->getMessage()]);

            return null;
        }
    }

    /** Only same-site app paths are stored, so a link can never leave the app. */
    public static function safePath(mixed $url): ?string
    {
        if (! is_string($url) || $url === '' || ! str_starts_with($url, '/') || str_starts_with($url, '//') || str_contains($url, '\\')) {
            return null;
        }

        return mb_substr($url, 0, 500);
    }
}
