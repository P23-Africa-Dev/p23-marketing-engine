<?php

namespace App\Support\Social;

use App\Models\Social\SocialSetupAssignee;
use App\Models\User;
use App\Support\Roles;

/**
 * Who may set up and manage P23's social connections: admins, plus any team
 * member an admin assigned the job to.
 */
final class SocialSetupAccess
{
    public static function canManage(?User $user): bool
    {
        if (! $user || ! $user->isActive()) {
            return false;
        }

        return $user->hasRole(Roles::ADMIN) || self::isAssigned($user);
    }

    public static function isAssigned(User $user): bool
    {
        return SocialSetupAssignee::where('user_id', $user->id)->exists();
    }
}
