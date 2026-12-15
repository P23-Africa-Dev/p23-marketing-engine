<?php

namespace App\Support;

use App\Models\User;

/**
 * The marketing engine is single-tenant (P23 Africa). The frontend was built
 * against a multi-organization API, so we expose one virtual organization.
 */
final class Workspace
{
    /**
     * The workspace name: the organization row's (editable in Settings ›
     * Organisation), falling back to config/marketing.php.
     */
    public static function name(): string
    {
        $name = trim((string) OrgContext::workspace()->name);

        return $name !== '' ? $name : (string) config('marketing.organization.name');
    }

    /**
     * @return array<string, mixed>
     */
    public static function organizationFor(User $user): array
    {
        return [
            'id' => (int) config('marketing.organization.id'),
            'name' => self::name(),
            'slug' => (string) config('marketing.organization.slug'),
            'onboarding_completed' => true,
            'role' => Roles::toOrganizationRole($user->primaryRole()),
        ];
    }

    /**
     * Marketing role for an organization role sent by the frontend
     * (the inverse of Roles::toOrganizationRole).
     */
    public static function marketingRoleFor(string $organizationRole): string
    {
        return match ($organizationRole) {
            'owner' => Roles::ADMIN,
            'admin' => Roles::SUPERVISOR,
            default => Roles::STAFF,
        };
    }

    /** Owners and admins (marketing admin|supervisor) manage the team and workspace. */
    public static function canManage(User $user): bool
    {
        return $user->hasAnyRole([Roles::ADMIN, Roles::SUPERVISOR]);
    }
}
