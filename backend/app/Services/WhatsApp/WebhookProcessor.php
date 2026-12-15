<?php

namespace App\Services\WhatsApp;

use App\Jobs\DownloadWhatsAppMediaJob;
use App\Models\User;
use App\Models\WhatsApp\WhatsAppConversation;
use App\Models\WhatsApp\WhatsAppMessage;
use App\Models\WhatsApp\WhatsAppSetting;
use App\Models\WhatsApp\WhatsAppTemplate;
use App\Notifications\NewWhatsAppReplyNotification;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * Applies one webhook delivery. Safe to run more than once on the same
 * payload: inbound messages are unique by wamid and delivery statuses only
 * move forward.
 */
class WebhookProcessor
{
    /** Status updates whose message we could not find (maybe not saved yet). */
    private int $unmatchedStatuses = 0;

    public function __construct(
        private readonly ConversationResolver $resolver,
        private readonly WhatsAppMessenger $messenger,
        private readonly WhatsAppTimeline $timeline,
        private readonly WhatsAppAlerts $alerts,
    ) {}

    /**
     * @param  array<string, mixed>  $payload
     * @return int status updates that matched no message
     */
    public function process(array $payload, int $organizationId): int
    {
        $this->unmatchedStatuses = 0;
        if (($payload['object'] ?? null) !== 'whatsapp_business_account') {
            return 0;
        }
        $ownNumber = (string) config('whatsapp.phone_number_id');

        foreach ((array) ($payload['entry'] ?? []) as $entry) {
            foreach ((array) ($entry['changes'] ?? []) as $change) {
                $field = (string) ($change['field'] ?? '');
                $value = (array) ($change['value'] ?? []);

                if ($field === 'messages') {
                    // The WABA may hold other numbers: only ours belongs here.
                    $numberId = (string) ($value['metadata']['phone_number_id'] ?? '');
                    if ($ownNumber !== '' && $numberId !== '' && $numberId !== $ownNumber) {
                        continue;
                    }
                    $this->messages($value, $organizationId);
                    $this->statuses($value);
                } elseif ($field === 'message_template_status_update') {
                    $this->templateStatus($value, $organizationId);
                } elseif ($field === 'phone_number_quality_update') {
                    $this->quality($value, $organizationId);
                }
            }
        }

        return $this->unmatchedStatuses;
    }

    // -----------------------------------------------------------------
    // Inbound messages
    // -----------------------------------------------------------------

    /**
     * @param  array<string, mixed>  $value
     */
    private function messages(array $value, int $organizationId): void
    {
        $names = [];
        foreach ((array) ($value['contacts'] ?? []) as $contact) {
            $names[(string) ($contact['wa_id'] ?? '')] = $contact['profile']['name'] ?? null;
        }

        foreach ((array) ($value['messages'] ?? []) as $raw) {
            $raw = (array) $raw;
            $from = preg_replace('/\D+/', '', (string) ($raw['from'] ?? '')) ?? '';
            $wamid = (string) ($raw['id'] ?? '');
            $type = (string) ($raw['type'] ?? 'unknown');
            if ($from === '' || $wamid === '' || in_array($type, ['reaction', 'system', 'ephemeral'], true)) {
                continue;
            }
            if (WhatsAppMessage::query()->where('wamid', $wamid)->exists()) {
                continue;
            }

            $conversation = $this->resolver->forWaId($organizationId, $from, $names[$from] ?? null);
            $previousInbound = $conversation->last_inbound_at;
            [$body, $media, $storedType] = $this->extract($raw, $type);

            try {
                $message = WhatsAppMessage::query()->create([
                    'organization_id' => $organizationId,
                    'conversation_id' => $conversation->id,
                    'crm_lead_id' => $conversation->crm_lead_id,
                    'direction' => WhatsAppMessage::DIRECTION_IN,
                    'type' => $storedType,
                    'body' => $body,
                    'media' => $media,
                    'wamid' => $wamid,
                    'reply_to_wamid' => $raw['context']['id'] ?? null,
                    'status' => WhatsAppMessage::STATUS_RECEIVED,
                    'sent_at' => $this->time($raw['timestamp'] ?? null),
                ]);
            } catch (UniqueConstraintViolationException) {
                continue;
            }

            $at = $message->sent_at ?? now();
            $conversation->forceFill([
                'last_inbound_at' => $at,
                'last_message_at' => $at,
                'last_message_preview' => Str::limit(WhatsAppMessenger::preview($message), 250, '…'),
                'unread_count' => $conversation->unread_count + 1,
                'reachability' => WhatsAppConversation::REACHABILITY_REACHABLE,
                'status' => 'open',
                'opted_in_at' => $conversation->opted_in_at ?? $at,
                'opt_in_source' => $conversation->opt_in_source ?? 'inbound',
            ])->save();

            if ($media !== null) {
                DownloadWhatsAppMediaJob::dispatch($message->id);
            }

            if ($this->isOptOut($body)) {
                $this->optOut($conversation);
            } elseif ($conversation->opted_out_at) {
                // They wrote to us again: replying in this chat is fine.
                $conversation->forceFill(['opted_out_at' => null])->save();
            }

            $this->timeline->inbound($conversation, $message);
            $this->notifyRep($conversation, $message, $previousInbound);
        }
    }

    /**
     * @param  array<string, mixed>  $raw
     * @return array{0: ?string, 1: ?array<string, mixed>, 2: string}
     */
    private function extract(array $raw, string $type): array
    {
        return match ($type) {
            'text' => [(string) ($raw['text']['body'] ?? ''), null, 'text'],
            'button' => [(string) ($raw['button']['text'] ?? $raw['button']['payload'] ?? ''), null, 'button'],
            'interactive' => [(string) ($raw['interactive']['button_reply']['title'] ?? $raw['interactive']['list_reply']['title'] ?? ''), null, 'button'],
            'image', 'document', 'audio', 'video', 'sticker' => [
                isset($raw[$type]['caption']) ? (string) $raw[$type]['caption'] : null,
                array_filter([
                    'meta_id' => $raw[$type]['id'] ?? null,
                    'mime' => $raw[$type]['mime_type'] ?? null,
                    'filename' => $raw[$type]['filename'] ?? null,
                    'voice' => $raw[$type]['voice'] ?? null,
                ], fn ($v) => $v !== null),
                $type,
            ],
            'location' => [trim(implode(', ', array_filter([
                $raw['location']['name'] ?? null,
                $raw['location']['address'] ?? null,
                isset($raw['location']['latitude']) ? $raw['location']['latitude'].','.$raw['location']['longitude'] : null,
            ]))), null, 'location'],
            'contacts' => [collect((array) ($raw['contacts'] ?? []))->map(fn ($c) => trim(($c['name']['formatted_name'] ?? '').' '.($c['phones'][0]['phone'] ?? '')))->implode('; '), null, 'contacts'],
            default => ['[Unsupported message type: '.$type.']', null, 'unsupported'],
        };
    }

    private function isOptOut(?string $body): bool
    {
        $normalized = mb_strtolower(trim((string) $body, " \t\n\r\0\x0B.!"));

        return $normalized !== '' && in_array($normalized, (array) config('whatsapp.opt_out_keywords', []), true);
    }

    private function optOut(WhatsAppConversation $conversation): void
    {
        if ($conversation->opted_out_at) {
            return;
        }
        try {
            $this->messenger->sendText(
                $conversation,
                'You will not receive further WhatsApp messages from P23 Africa. Send us a message any time if you need us.',
                null,
                trigger: WhatsAppMessage::TRIGGER_SYSTEM,
            );
        } catch (WhatsAppSendRefused) {
            // Not configured: still record the opt-out.
        }
        $conversation->forceFill(['opted_out_at' => now()])->save();
    }

    private function notifyRep(WhatsAppConversation $conversation, WhatsAppMessage $message, ?Carbon $previousInbound): void
    {
        $quiet = (int) config('whatsapp.reply_notify_quiet_minutes', 120);
        if ($previousInbound && $previousInbound->gt(now()->subMinutes($quiet))) {
            return;
        }
        if (! WhatsAppSetting::for($conversation->organization_id)->notify_rep_on_reply) {
            return;
        }
        $userId = $conversation->lead?->assigned_to_user_id ?? $conversation->assigned_user_id;
        $user = $userId ? User::query()->find($userId) : null;
        if ($user && $user->status === User::STATUS_ACTIVE) {
            $user->notify(new NewWhatsAppReplyNotification($conversation, $message));
        }
    }

    // -----------------------------------------------------------------
    // Delivery statuses
    // -----------------------------------------------------------------

    /**
     * @param  array<string, mixed>  $value
     */
    private function statuses(array $value): void
    {
        foreach ((array) ($value['statuses'] ?? []) as $status) {
            $status = (array) $status;
            $message = WhatsAppMessage::query()->with('conversation', 'lead')->where('wamid', (string) ($status['id'] ?? ''))->first();
            if (! $message) {
                $this->unmatchedStatuses++;

                continue;
            }
            $this->applyStatus($message, $status);
        }
    }

    /**
     * @param  array<string, mixed>  $status
     */
    private function applyStatus(WhatsAppMessage $message, array $status): void
    {
        $new = (string) ($status['status'] ?? '');
        $at = $this->time($status['timestamp'] ?? null) ?? now();

        if ($new === 'failed') {
            if (in_array($message->status, [WhatsAppMessage::STATUS_DELIVERED, WhatsAppMessage::STATUS_READ, WhatsAppMessage::STATUS_FAILED], true)) {
                return;
            }
            $error = (array) ($status['errors'][0] ?? []);
            $code = isset($error['code']) ? (int) $error['code'] : null;
            $detail = (string) ($error['error_data']['details'] ?? $error['message'] ?? $error['title'] ?? 'Delivery failed');
            $message->forceFill([
                'status' => WhatsAppMessage::STATUS_FAILED,
                'error_code' => $code !== null ? (string) $code : null,
                'error_message' => mb_substr(WhatsAppApiException::friendly($code, $detail), 0, 500),
                'failed_at' => $at,
            ])->save();
            if (WhatsAppApiException::classify($code) === WhatsAppApiException::KIND_NOT_ON_WHATSAPP) {
                $message->conversation->forceFill(['reachability' => WhatsAppConversation::REACHABILITY_NOT_ON_WHATSAPP])->save();
            }
            $this->timeline->outcome($message);

            return;
        }

        $rank = WhatsAppMessage::STATUS_RANK[$new] ?? null;
        if ($rank === null || $message->status === WhatsAppMessage::STATUS_FAILED
            || $rank <= (WhatsAppMessage::STATUS_RANK[$message->status] ?? -1)) {
            return;
        }

        $fill = ['status' => $new];
        $fill['sent_at'] = $message->sent_at ?? $at;
        if ($rank >= WhatsAppMessage::STATUS_RANK[WhatsAppMessage::STATUS_DELIVERED]) {
            $fill['delivered_at'] = $message->delivered_at ?? $at;
        }
        if ($new === WhatsAppMessage::STATUS_READ) {
            $fill['read_at'] = $at;
        }
        $message->forceFill($fill)->save();

        if ($message->conversation->reachability !== WhatsAppConversation::REACHABILITY_REACHABLE) {
            $message->conversation->forceFill(['reachability' => WhatsAppConversation::REACHABILITY_REACHABLE])->save();
        }
    }

    // -----------------------------------------------------------------
    // Templates and number quality
    // -----------------------------------------------------------------

    /**
     * @param  array<string, mixed>  $value
     */
    private function templateStatus(array $value, int $organizationId): void
    {
        $query = WhatsAppTemplate::query()->where('organization_id', $organizationId);
        $metaId = (string) ($value['message_template_id'] ?? '');
        $template = $metaId !== '' ? (clone $query)->where('meta_template_id', $metaId)->first() : null;
        $template ??= (clone $query)->where('name', (string) ($value['message_template_name'] ?? ''))
            ->where('language', (string) ($value['message_template_language'] ?? ''))->first();
        if (! $template) {
            return;
        }

        $event = strtoupper((string) ($value['event'] ?? ''));
        $reason = (string) ($value['reason'] ?? '');
        $template->forceFill([
            'status' => $event !== '' ? $event : $template->status,
            'rejected_reason' => $reason !== '' && strtoupper($reason) !== 'NONE' ? $reason : null,
            'synced_at' => now(),
        ])->save();
    }

    /**
     * @param  array<string, mixed>  $value
     */
    private function quality(array $value, int $organizationId): void
    {
        $settings = WhatsAppSetting::for($organizationId);
        $event = strtoupper((string) ($value['event'] ?? ''));
        $settings->forceFill(['number_info' => array_merge((array) $settings->number_info, [
            'quality_event' => $event,
            'messaging_limit_tier' => $value['current_limit'] ?? ($settings->number_info['messaging_limit_tier'] ?? null),
        ])])->save();

        if (in_array($event, ['FLAGGED', 'DOWNGRADE'], true) && $settings->greeting_enabled && ! $settings->isPaused()) {
            $reason = $event === 'FLAGGED'
                ? 'WhatsApp flagged the number’s quality (people are blocking or reporting messages).'
                : 'WhatsApp lowered the number’s messaging limit.';
            $settings->forceFill(['paused_at' => now(), 'paused_reason' => $reason])->save();
            Log::warning('WhatsApp greetings paused', ['event' => $event]);
            $this->alerts->greetingsPaused($reason);
        }
    }

    private function time(mixed $timestamp): ?Carbon
    {
        if (! is_numeric($timestamp)) {
            return null;
        }
        $at = Carbon::createFromTimestamp((int) $timestamp);

        return $at->isFuture() ? now() : $at;
    }
}
