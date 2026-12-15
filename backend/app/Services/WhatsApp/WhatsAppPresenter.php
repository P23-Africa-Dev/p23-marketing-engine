<?php

namespace App\Services\WhatsApp;

use App\Models\WhatsApp\WhatsAppConversation;
use App\Models\WhatsApp\WhatsAppMessage;
use Illuminate\Support\Facades\URL;

/**
 * API shapes for conversations and messages.
 */
class WhatsAppPresenter
{
    /**
     * @return array<string, mixed>
     */
    public static function conversation(WhatsAppConversation $c): array
    {
        $lead = $c->lead;
        $assigneeId = $lead?->assigned_to_user_id ?? $c->assigned_user_id;

        return [
            'id' => $c->id,
            'wa_id' => $c->wa_id,
            'phone' => $c->phone_e164,
            'name' => $c->displayName(),
            'profile_name' => $c->profile_name,
            'lead' => $lead ? [
                'id' => $lead->id,
                'name' => $lead->name,
                'company_name' => $lead->company_name,
                'status' => $lead->status,
            ] : null,
            'assigned_user_id' => $assigneeId,
            'assignee_name' => $assigneeId ? ($lead?->assignee?->name ?? $c->assignee?->name) : null,
            'reachability' => $c->reachability,
            'opted_out' => $c->isOptedOut(),
            'opt_in_source' => $c->opt_in_source,
            'window_open' => $c->windowOpen(),
            'window_closes_at' => $c->windowClosesAt()?->toIso8601String(),
            'last_message_preview' => $c->last_message_preview,
            'last_message_at' => $c->last_message_at?->toIso8601String(),
            'unread_count' => $c->unread_count,
            'status' => $c->status,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function message(WhatsAppMessage $m): array
    {
        $media = (array) ($m->media ?? []);

        return [
            'id' => $m->id,
            'direction' => $m->direction,
            'type' => $m->type,
            'body' => $m->body,
            'template_name' => $m->template_name,
            'status' => $m->status,
            'error_message' => $m->status === WhatsAppMessage::STATUS_FAILED ? $m->error_message : null,
            'trigger' => $m->trigger,
            'sender_name' => $m->sender?->name,
            'media' => $media === [] ? null : [
                'mime' => $media['mime'] ?? null,
                'filename' => $media['filename'] ?? null,
                'size' => $media['size'] ?? null,
                'voice' => (bool) ($media['voice'] ?? false),
                'url' => ! empty($media['path'])
                    ? URL::temporarySignedRoute('whatsapp.media', now()->addMinutes(60), ['message' => $m->id])
                    : null,
                'pending' => empty($media['path']) && empty($media['error']),
                'error' => $media['error'] ?? null,
            ],
            'created_at' => $m->created_at?->toIso8601String(),
            'sent_at' => $m->sent_at?->toIso8601String(),
            'delivered_at' => $m->delivered_at?->toIso8601String(),
            'read_at' => $m->read_at?->toIso8601String(),
        ];
    }
}
