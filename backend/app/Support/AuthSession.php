<?php

namespace App\Support;

use App\Http\Resources\AuthUserResource;
use App\Models\User;

/**
 * Issues a bearer token and the session payload the frontend stores after
 * login (also used when someone accepts a team invitation).
 */
final class AuthSession
{
    /**
     * @return array<string, mixed>
     */
    public static function issue(User $user): array
    {
        $ttl = config('marketing.token_ttl_days');
        $token = $user->createToken(
            config('marketing.token_name'),
            ['*'],
            $ttl ? now()->addDays((int) $ttl) : null,
        );

        $user->forceFill(['last_login_at' => now()])->save();

        return [
            'token' => $token->plainTextToken,
            'token_type' => 'Bearer',
            'expires_at' => $token->accessToken->expires_at?->toIso8601String(),
            'user' => new AuthUserResource($user),
            'organization' => Workspace::organizationFor($user),
        ];
    }
}
