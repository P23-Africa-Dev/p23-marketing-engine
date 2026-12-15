<?php

namespace App\Services\Customers;

use App\Models\Crm\CrmLead;
use App\Models\User;
use Illuminate\Support\Collection;

/**
 * Round-robin owner for leads that arrive from the P23 Africa website.
 *
 * Candidates are active users holding the first configured role that has
 * anyone in it (customers.intake.assign_roles, default staff → supervisor →
 * admin). The next lead goes to the candidate whose most recent website lead
 * is oldest (never-assigned first), so the rotation needs no extra state and
 * survives people joining or leaving.
 */
class WebsiteLeadAssigner
{
    /** Lead sources the intake creates. */
    public const SOURCES = ['website', 'noel54', 'funding_directory'];

    public function next(int $organizationId): ?User
    {
        $candidates = $this->candidates();
        if ($candidates->isEmpty()) {
            return null;
        }

        $lastAssigned = CrmLead::withTrashed()
            ->where('organization_id', $organizationId)
            ->whereIn('source', self::SOURCES)
            ->whereIn('assigned_to_user_id', $candidates->pluck('id'))
            ->groupBy('assigned_to_user_id')
            ->selectRaw('assigned_to_user_id, max(id) as last_lead_id')
            ->pluck('last_lead_id', 'assigned_to_user_id');

        return $candidates
            ->sortBy(fn (User $user) => [(int) ($lastAssigned[$user->id] ?? 0), $user->id])
            ->first();
    }

    /**
     * @return Collection<int, User>
     */
    public function candidates(): Collection
    {
        foreach ((array) config('customers.intake.assign_roles', []) as $role) {
            $users = User::query()
                ->where('status', User::STATUS_ACTIVE)
                ->whereHas('roles', fn ($q) => $q->where('name', $role))
                ->orderBy('id')
                ->get();
            if ($users->isNotEmpty()) {
                return $users;
            }
        }

        return collect();
    }
}
