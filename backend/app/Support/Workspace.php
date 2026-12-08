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
     * @return array<string, mixed>
     */
    public static function organizationFor(User $user): array
    {
        return [
            'id' => (int) config('marketing.organization.id'),
            'name' => (string) config('marketing.organization.name'),
            'slug' => (string) config('marketing.organization.slug'),
            'onboarding_completed' => true,
            'role' => Roles::toOrganizationRole($user->primaryRole()),
        ];
    }
}
