<?php

namespace App\Services\WhatsApp;

use App\Models\Crm\CrmLead;
use App\Models\Crm\CrmLeadActivity;
use App\Models\WhatsApp\WhatsAppConversation;
use App\Models\WhatsApp\WhatsAppMessage;
use Illuminate\Support\Str;

/**
 * WhatsApp milestones on the CRM lead timeline. Inbound messages are
 * grouped: a new entry only after a quiet spell, so a chat does not flood
 * the timeline.
 */
class WhatsAppTimeline
{
    public function inbound(WhatsAppConversation $conversation, WhatsAppMessage $message): void
    {
        $lead = $conversation->lead;
        if (! $lead) {
            return;
        }

        $lead->forceFill([
            'last_activity_at' => now(),
            'last_interaction' => 'WhatsApp reply',
            'last_interaction_at' => now(),
        ])->saveQuietly();

        $recent = CrmLeadActivity::query()
            ->where('crm_lead_id', $lead->id)->where('type', 'whatsapp')
            ->where('meta->direction', 'in')
            ->where('happened_at', '>=', now()->subMinutes((int) config('whatsapp.timeline_burst_minutes', 30)))
            ->exists();
        if ($recent) {
            return;
        }

        $this->add($lead, 'Replied on WhatsApp', WhatsAppMessenger::preview($message), [
            'direction' => 'in', 'conversation_id' => $conversation->id, 'message_id' => $message->id,
        ]);
    }

    public function outcome(WhatsAppMessage $message): void
    {
        $lead = $message->lead;
        if (! $lead || $message->trigger === WhatsAppMessage::TRIGGER_SYSTEM) {
            return;
        }

        if ($message->status === WhatsAppMessage::STATUS_FAILED) {
            if ($message->trigger !== WhatsAppMessage::TRIGGER_GREETING) {
                return;
            }
            $this->add($lead, 'WhatsApp welcome not delivered', (string) $message->error_message, [
                'direction' => 'out', 'message_id' => $message->id, 'failed' => true,
            ]);

            return;
        }

        $title = match ($message->trigger) {
            WhatsAppMessage::TRIGGER_GREETING => 'WhatsApp welcome sent',
            WhatsAppMessage::TRIGGER_OUTREACH => 'WhatsApp outreach sent',
            default => null,
        };
        // Rep-to-lead chat messages already live in the WhatsApp tab; only
        // the first message of a new exchange goes on the timeline.
        if ($title === null) {
            $recentOut = CrmLeadActivity::query()
                ->where('crm_lead_id', $lead->id)->where('type', 'whatsapp')
                ->where('meta->direction', 'out')
                ->where('happened_at', '>=', now()->subMinutes((int) config('whatsapp.timeline_burst_minutes', 30)))
                ->exists();
            if ($recentOut) {
                return;
            }
            $title = 'WhatsApp message sent';
        }

        $lead->forceFill(['last_activity_at' => now()])->saveQuietly();
        $this->add($lead, $title, WhatsAppMessenger::preview($message), [
            'direction' => 'out', 'message_id' => $message->id,
        ], $message->sent_by_user_id);
    }

    /**
     * @param  array<string, mixed>  $meta
     */
    private function add(CrmLead $lead, string $title, string $description, array $meta, ?int $userId = null): void
    {
        CrmLeadActivity::query()->create([
            'organization_id' => $lead->organization_id,
            'crm_lead_id' => $lead->id,
            'created_by_user_id' => $userId,
            'type' => 'whatsapp',
            'title' => $title,
            'description' => Str::limit($description, 500),
            'happened_at' => now(),
            'meta' => array_merge(['source' => 'whatsapp'], $meta),
        ]);
    }
}
