<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\ChangePasswordRequest;
use App\Http\Requests\Auth\LoginRequest;
use App\Http\Requests\Auth\UpdateProfileRequest;
use App\Http\Resources\AuthUserResource;
use App\Models\User;
use App\Support\Workspace;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    /**
     * Exchange email + password for a bearer token.
     */
    public function login(LoginRequest $request): JsonResponse
    {
        $user = User::query()->where('email', strtolower($request->string('email')->trim()))->first();

        if (! $user || ! Hash::check($request->string('password'), $user->password)) {
            throw ValidationException::withMessages([
                'email' => 'These credentials do not match our records.',
            ]);
        }

        if (! $user->isActive()) {
            return response()->json([
                'message' => 'Your account has been suspended. Contact an administrator.',
                'code' => 'account_suspended',
            ], 403);
        }

        $ttl = config('marketing.token_ttl_days');
        $token = $user->createToken(
            config('marketing.token_name'),
            ['*'],
            $ttl ? now()->addDays((int) $ttl) : null,
        );

        $user->forceFill(['last_login_at' => now()])->save();

        return response()->json([
            'token' => $token->plainTextToken,
            'token_type' => 'Bearer',
            'expires_at' => $token->accessToken->expires_at?->toIso8601String(),
            'user' => new AuthUserResource($user),
            'organization' => Workspace::organizationFor($user),
        ]);
    }

    /**
     * Revoke the token used for this request.
     */
    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()?->delete();

        return response()->json(['message' => 'Logged out.']);
    }

    /**
     * Current user + the single P23 Africa workspace.
     */
    public function me(Request $request): JsonResponse
    {
        $user = $request->user();
        $organization = Workspace::organizationFor($user);

        return response()->json([
            'user' => new AuthUserResource($user),
            'organizations' => [$organization],
            'current_organization' => $organization,
            'onboarding_completed' => true,
        ]);
    }

    /**
     * Update name and/or avatar. Accepts JSON or multipart (use POST for
     * multipart, since PHP does not parse multipart bodies on PATCH).
     */
    public function updateMe(UpdateProfileRequest $request): JsonResponse
    {
        $user = $request->user();

        if ($request->filled('name')) {
            $user->name = $request->string('name')->trim()->toString();
        }

        if ($request->hasFile('avatar')) {
            $path = $request->file('avatar')->store('avatars', 'public');

            if ($user->avatar_path) {
                Storage::disk('public')->delete($user->avatar_path);
            }

            $user->avatar_path = $path;
        }

        $user->save();

        return response()->json(['user' => new AuthUserResource($user)]);
    }

    /**
     * Change password; revokes every other token of the user.
     */
    public function changePassword(ChangePasswordRequest $request): JsonResponse
    {
        $user = $request->user();
        $user->password = $request->string('password')->toString();
        $user->save();

        $currentId = $user->currentAccessToken()?->getKey();
        $user->tokens()->when($currentId, fn ($q) => $q->whereKeyNot($currentId))->delete();

        return response()->json(['message' => 'Password updated.']);
    }
}
