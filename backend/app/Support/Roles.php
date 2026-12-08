<?php

namespace App\Support;

/**
 * Roles mirror the old P23 Africa control dashboard so that the Legacy
 * module can enforce the same access rules:
 *  - Content (events, resource hub, ebooks): admin|supervisor|staff
 *  - Contact submissions, BRN, consultations: admin|supervisor
 *  - Click reports, expansion guide: admin
 */
final class Roles
{
    public const ADMIN = 'admin';

    public const SUPERVISOR = 'supervisor';

    public const STAFF = 'staff';

    /** Ordered from most to least privileged. */
    public const ALL = [self::ADMIN, self::SUPERVISOR, self::STAFF];

    /**
     * Role name the frontend expects in `organization_role`
     * (its admin-only UI checks for "owner" / "admin").
     */
    public static function toOrganizationRole(?string $role): string
    {
        return match ($role) {
            self::ADMIN => 'owner',
            self::SUPERVISOR => 'admin',
            default => 'member',
        };
    }
}
