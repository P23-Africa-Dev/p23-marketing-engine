<?php

namespace App\Services\WhatsApp;

use App\Models\User;
use App\Models\WhatsApp\WhatsAppConversation;
use App\Services\Crm\CrmLeadService;
use Illuminate\Database\Eloquent\Builder;

/**
 * Who sees which chats: admins and supervisors see every conversation;
 * staff see chats for leads they can see in the CRM or that are assigned
 * to them (same rule as CRM lead visibility).
 */
class WhatsAppAccess
{
    public function __construct(private readonly CrmLeadService $crm) {}

    public function canManage(User $user): bool
    {
        return $this->crm->canManage($user);
    }

    public function assertCanManage(User $user): void
    {
        abort_unless($this->canManage($user), 403, 'Only admins and supervisors can change WhatsApp settings.');
    }

    /**
     * @return Builder<WhatsAppConversation>
     */
    public function conversations(User $user): Builder
    {
        $query = WhatsAppConversation::query()->where('organization_id', $this->crm->org()->id);
        if ($this->canManage($user)) {
            return $query;
        }

        $leadIds = $this->crm->visibleLeads($user)->select('crm_leads.id');

        return $query->where(fn (Builder $q) => $q->whereIn('crm_lead_id', $leadIds)->orWhere('assigned_user_id', $user->id));
    }

    public function findConversation(User $user, int $id): WhatsAppConversation
    {
        return $this->conversations($user)->with(['lead', 'assignee'])->findOrFail($id);
    }
}
