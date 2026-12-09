<?php

namespace App\Support;

use App\Models\Organization;
use App\Models\User;
use RuntimeException;

/**
 * Request-scoped organization for the modules ported from the Sales Engine.
 *
 * The marketing engine is single-tenant: every user works in the one
 * workspace organization configured in config/marketing.php. The
 * organization row and the user's membership are created on demand, and the
 * membership role always follows the user's marketing role.
 */
class OrgContext
{
    private static ?Organization $organization = null;

    public static function set(?Organization $organization): void
    {
        self::$organization = $organization;
    }

    public static function get(): ?Organization
    {
        return self::$organization;
    }

    public static function require(): Organization
    {
        if (! self::$organization) {
            throw new RuntimeException('Organization context is not set.');
        }

        return self::$organization;
    }

    public static function clear(): void
    {
        self::$organization = null;
    }

    public static function workspace(): Organization
    {
        $id = (int) config('marketing.organization.id') ?: 1;

        return Organization::query()->find($id) ?? Organization::query()->forceCreate([
            'id' => $id,
            'name' => (string) config('marketing.organization.name'),
            'slug' => (string) (config('marketing.organization.slug') ?: 'workspace'),
        ]);
    }

    /**
     * The organization id header the Sales Engine frontend sends is ignored:
     * there is only one workspace.
     */
    public static function resolveForUser(User $user, ?int $organizationId = null): Organization
    {
        $org = self::workspace();
        $role = Roles::toOrganizationRole($user->primaryRole());

        $membership = $user->organizations()->where('organizations.id', $org->id)->first();
        if (! $membership) {
            $user->organizations()->attach($org->id, ['role' => $role]);
        } elseif ($membership->pivot->role !== $role) {
            $user->organizations()->updateExistingPivot($org->id, ['role' => $role]);
        }

        return $org;
    }
}
