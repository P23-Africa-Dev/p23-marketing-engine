<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\TeamInvitation;
use App\Models\User;
use App\Support\AuthSession;
use App\Support\OrgContext;
use App\Support\Roles;
use App\Support\Workspace;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

/**
 * The page an invitation email links to: check the link, then set a name and
 * password to join (or rejoin) the workspace and get signed in.
 */
class InvitationController extends Controller
{
    private const INVALID = 'This invitation is no longer valid. Ask an admin to send a new one.';

    public function preview(Request $request): JsonResponse
    {
        $data = $request->validate(['token' => ['required', 'string', 'max:255']]);
        $invitation = TeamInvitation::findPendingByToken($data['token']);

        if (! $invitation) {
            return response()->json(['message' => self::INVALID], 404);
        }

        return response()->json([
            'data' => [
                'email' => $invitation->email,
                'role' => Roles::toOrganizationRole($invitation->role),
                'organization' => [
                    'id' => (int) config('marketing.organization.id'),
                    'name' => Workspace::name(),
                ],
            ],
        ]);
    }

    public function accept(Request $request): JsonResponse
    {
        $data = $request->validate([
            'token' => ['required', 'string', 'max:255'],
            'name' => ['required', 'string', 'min:2', 'max:255'],
            'password' => ['required', 'confirmed', Password::min(8)->letters()->numbers()],
        ]);

        $user = DB::transaction(function () use ($data) {
            $invitation = TeamInvitation::query()
                ->pending()
                ->where('token_hash', TeamInvitation::hashToken($data['token']))
                ->lockForUpdate()
                ->first();

            if (! $invitation) {
                throw ValidationException::withMessages(['token' => self::INVALID]);
            }

            $user = User::query()->where('email', $invitation->email)->first();
            if ($user && $user->isActive() && $user->primaryRole() !== null) {
                throw ValidationException::withMessages([
                    'token' => 'You already have an account. Sign in with your email and password instead.',
                ]);
            }

            // A new person, or someone removed earlier coming back.
            $user ??= new User(['email' => $invitation->email]);
            $user->name = trim($data['name']);
            $user->password = $data['password'];
            $user->status = User::STATUS_ACTIVE;
            $user->email_verified_at ??= now();
            $user->save();

            $user->syncRoles([$invitation->role]);
            OrgContext::resolveForUser($user);

            $invitation->forceFill(['accepted_at' => now()])->save();

            return $user;
        });

        return response()->json(AuthSession::issue($user->fresh('roles')), 201);
    }
}
