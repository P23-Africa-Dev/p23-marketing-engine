<?php

namespace App\Services\WhatsApp;

use App\Models\Crm\CrmLead;
use App\Models\WhatsApp\WhatsAppConversation;
use App\Services\Crm\CrmLeadService;
use App\Support\OrgContext;
use Illuminate\Database\UniqueConstraintViolationException;

/**
 * Finds or creates the conversation for a number and keeps it linked to
 * the matching CRM lead (same phone matching as CRM duplicate detection).
 */
class ConversationResolver
{
    public function __construct(
        private readonly WhatsAppNumber $numbers,
        private readonly CrmLeadService $crm,
    ) {}

    public function forWaId(int $organizationId, string $waId, ?string $profileName = null): WhatsAppConversation
    {
        $waId = ltrim($waId, '+');
        $conversation = WhatsAppConversation::query()
            ->where('organization_id', $organizationId)->where('wa_id', $waId)->first();

        if (! $conversation) {
            try {
                $conversation = WhatsAppConversation::query()->create([
                    'organization_id' => $organizationId,
                    'wa_id' => $waId,
                    'phone_e164' => WhatsAppNumber::e164($waId),
                    'profile_name' => $profileName,
                ]);
            } catch (UniqueConstraintViolationException) {
                $conversation = WhatsAppConversation::query()
                    ->where('organization_id', $organizationId)->where('wa_id', $waId)->firstOrFail();
            }
        } elseif ($profileName && $conversation->profile_name !== $profileName) {
            $conversation->forceFill(['profile_name' => $profileName])->save();
        }

        if (! $conversation->crm_lead_id) {
            $this->linkLead($conversation);
        }

        return $conversation;
    }

    /**
     * The lead's conversation, or null when the lead has no usable number.
     */
    public function forLead(CrmLead $lead, bool $create = true): ?WhatsAppConversation
    {
        $existing = WhatsAppConversation::query()
            ->where('organization_id', $lead->organization_id)->where('crm_lead_id', $lead->id)
            ->orderByDesc('last_message_at')->first();
        if ($existing) {
            return $existing;
        }

        $waId = $this->numbers->waId($lead->phone, $lead->location);
        if ($waId === null) {
            return null;
        }

        $conversation = WhatsAppConversation::query()
            ->where('organization_id', $lead->organization_id)->where('wa_id', $waId)->first();
        if (! $conversation && ! $create) {
            return null;
        }

        $conversation ??= $this->forWaId($lead->organization_id, $waId);
        if (! $conversation->crm_lead_id) {
            $conversation->forceFill([
                'crm_lead_id' => $lead->id,
                'assigned_user_id' => $conversation->assigned_user_id ?? $lead->assigned_to_user_id,
            ])->save();
        }

        return $conversation;
    }

    public function linkLead(WhatsAppConversation $conversation): void
    {
        $previous = OrgContext::get();
        if (! $previous) {
            OrgContext::set(OrgContext::workspace());
        }
        try {
            $lead = $this->crm->findDuplicate(null, $conversation->phone_e164);
        } finally {
            OrgContext::set($previous);
        }
        if ($lead) {
            $conversation->forceFill([
                'crm_lead_id' => $lead->id,
                'assigned_user_id' => $conversation->assigned_user_id ?? $lead->assigned_to_user_id,
            ])->save();
            $conversation->setRelation('lead', $lead);
        }
    }
}
