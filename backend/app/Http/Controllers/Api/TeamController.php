<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\TeamInvitation;
use App\Models\User;
use App\Notifications\TeamInvitationNotification;
use App\Support\OrgContext;
use App\Support\Roles;
use App\Support\Workspace;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Settings › Team: the people in the workspace and pending invitations.
 *
 * Roles are exchanged as organization roles (owner/admin/member) and stored
 * as marketing roles (admin/supervisor/staff). Owners are never changed or
 * removed here, and nobody can change or remove themselves.
 */
class TeamController extends Controller
{
    public function members(): JsonResponse
    {
        $members = User::query()
            ->with('roles')
            ->whereHas('roles', fn ($q) => $q->whereIn('name', Roles::ALL))
            ->orderBy('name')
            ->get()
            ->sortBy(fn (User $user) => array_search($user->primaryRole(), Roles::ALL, true))
            ->values()
            ->map(fn (User $user) => $this->memberPayload($user));

        return response()->json(['data' => $members]);
    }

    public function updateMember(Request $request, User $user): JsonResponse
    {
        $data = $request->validate([
            'role' => ['required', Rule::in(['admin', 'member'])],
        ]);

        $this->ensureEditable($request->user(), $user);

        $user->syncRoles([Workspace::marketingRoleFor($data['role'])]);
        OrgContext::resolveForUser($user);

        return response()->json(['data' => $this->memberPayload($user->fresh('roles'))]);
    }

    /**
     * Removing keeps the account (its leads and CRM history stay intact) but
     * takes away every role, signs it out and blocks sign-in. Inviting the
     * same email again restores it.
     */
    public function removeMember(Request $request, User $user): JsonResponse
    {
        $this->ensureEditable($request->user(), $user);

        DB::transaction(function () use ($user) {
            $user->syncRoles([]);
            $user->forceFill(['status' => User::STATUS_SUSPENDED])->save();
            $user->tokens()->delete();
            $user->organizations()->detach();
        });

        return response()->json(['message' => 'Member removed.']);
    }

    public function invitations(): JsonResponse
    {
        $invitations = TeamInvitation::query()
            ->pending()
            ->latest()
            ->get()
            ->map(fn (TeamInvitation $invitation) => $this->invitationPayload($invitation));

        return response()->json(['data' => $invitations]);
    }

    public function invite(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email', 'max:255'],
            'role' => ['required', Rule::in(['admin', 'member'])],
        ]);
        $email = strtolower(trim($data['email']));

        $existing = User::query()->where('email', $email)->first();
        if ($existing && $existing->isActive() && $existing->primaryRole() !== null) {
            throw ValidationException::withMessages(['email' => 'This person is already a member of the workspace.']);
        }

        // Inviting the same email again refreshes the pending invitation.
        $invitation = TeamInvitation::query()->pending()->where('email', $email)->first()
            ?? new TeamInvitation(['email' => $email]);
        $invitation->role = Workspace::marketingRoleFor($data['role']);
        $invitation->invited_by = $request->user()->id;
        $token = $invitation->refreshToken();
        $invitation->save();

        $this->send($invitation, $token, $request->user());

        return response()->json(['data' => $this->invitationPayload($invitation)], 201);
    }

    public function resend(Request $request, TeamInvitation $invitation): JsonResponse
    {
        if ($invitation->accepted_at || $invitation->revoked_at) {
            return response()->json(['message' => 'This invitation is no longer active.'], 422);
        }

        $token = $invitation->refreshToken();
        $invitation->save();
        $this->send($invitation, $token, $request->user());

        return response()->json(['data' => $this->invitationPayload($invitation)]);
    }

    public function revoke(TeamInvitation $invitation): JsonResponse
    {
        if (! $invitation->accepted_at && ! $invitation->revoked_at) {
            $invitation->forceFill(['revoked_at' => now()])->save();
        }

        return response()->json(['message' => 'Invitation revoked.']);
    }

    private function ensureEditable(User $actor, User $target): void
    {
        abort_if($actor->is($target), 422, 'You cannot change your own access.');
        abort_if($target->primaryRole() === null, 404, 'This person is not a member of the workspace.');
        abort_if($target->hasRole(Roles::ADMIN), 403, 'Owners cannot be changed or removed here.');
    }

    private function send(TeamInvitation $invitation, string $token, User $inviter): void
    {
        Notification::route('mail', $invitation->email)
            ->notify(new TeamInvitationNotification($invitation, $token, Workspace::name(), $inviter->name));
    }

    /**
     * @return array<string, mixed>
     */
    private function memberPayload(User $user): array
    {
        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'avatar_url' => $user->avatarUrl(),
            'role' => Roles::toOrganizationRole($user->primaryRole()),
            'status' => $user->status,
            'joined_at' => $user->created_at?->toIso8601String(),
            'created_at' => $user->created_at?->toIso8601String(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function invitationPayload(TeamInvitation $invitation): array
    {
        return [
            'id' => $invitation->id,
            'email' => $invitation->email,
            'role' => Roles::toOrganizationRole($invitation->role),
            'status' => $invitation->isPending() ? 'pending' : ($invitation->accepted_at ? 'accepted' : 'revoked'),
            'expires_at' => $invitation->expires_at?->toIso8601String(),
            'created_at' => $invitation->created_at?->toIso8601String(),
        ];
    }
}
