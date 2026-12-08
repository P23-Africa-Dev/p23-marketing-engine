<?php

namespace App\Http\Resources;

use App\Models\User;
use App\Support\Roles;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Shape matches the frontend's `SalesEngineAuthUser` type so the existing
 * auth store/hooks keep working when pointed at this API.
 *
 * @mixin User
 */
class AuthUserResource extends JsonResource
{
    public static $wrap = null;

    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $role = $this->primaryRole();

        return [
            'id' => $this->id,
            'name' => $this->name,
            'email' => $this->email,
            'email_verified' => $this->email_verified_at !== null,
            'avatar_url' => $this->avatarUrl(),
            'status' => $this->status,
            'role' => $role,
            'roles' => $this->getRoleNames()->values(),
            'organization_role' => Roles::toOrganizationRole($role),
            'last_login_at' => $this->last_login_at?->toIso8601String(),
        ];
    }
}
