<?php

namespace App\Services\WhatsApp;

use App\Jobs\SendLeadGreetingJob;
use App\Models\Crm\CrmLead;
use App\Models\User;
use App\Models\WhatsApp\WhatsAppMessage;
use App\Models\WhatsApp\WhatsAppSetting;
use App\Models\WhatsApp\WhatsAppTemplate;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * Sends a website enquirer the approved welcome template on WhatsApp, so the
 * conversation can continue there. Consent is taken from the enquiry itself
 * (they left their number to be contacted); a number that turns out not to
 * be on WhatsApp is remembered and never tried again.
 */
class WhatsAppLeadGreeter
{
    public function __construct(
        private readonly WhatsAppClient $client,
        private readonly ConversationResolver $resolver,
        private readonly WhatsAppMessenger $messenger,
    ) {}

    /**
     * Called by the website intake for every fresh enquiry. Never throws:
     * the intake must not fail because of WhatsApp.
     */
    public function queueFor(CrmLead $lead, string $resource, int $legacyId, mixed $happenedAt = null): void
    {
        try {
            if (! $this->client->isConfigured() || blank($lead->phone)) {
                return;
            }
            $settings = WhatsAppSetting::for($lead->organization_id);
            if (! $settings->greeting_enabled || $settings->isPaused() || ! in_array($resource, $settings->sources(), true)) {
                return;
            }
            $maxAge = (int) config('whatsapp.greeting.max_age_hours', 48);
            if ($happenedAt && Carbon::parse($happenedAt)->lt(now()->subHours($maxAge))) {
                return;
            }

            SendLeadGreetingJob::dispatch($lead->id, $resource.':'.$legacyId);
        } catch (\Throwable $e) {
            Log::warning('WhatsApp greeting could not be queued', ['lead_id' => $lead->id, 'error' => $e->getMessage()]);
        }
    }

    /**
     * Send the welcome now (runs in the job). Returns the message, or the
     * reason nothing was sent.
     */
    public function send(CrmLead $lead, string $ref): WhatsAppMessage|string
    {
        if (! $this->client->isConfigured()) {
            return 'not_configured';
        }
        $settings = WhatsAppSetting::for($lead->organization_id);
        if (! $settings->greeting_enabled) {
            return 'disabled';
        }
        if ($settings->isPaused()) {
            return 'paused';
        }
        $template = $settings->template;
        if (! $template || ! $template->isApproved() || ! $template->isSendable()) {
            return 'no_template';
        }

        $key = 'greeting:'.$ref;
        if (WhatsAppMessage::query()->where('idempotency_key', $key)->exists()) {
            return 'already_sent';
        }

        $conversation = $this->resolver->forLead($lead);
        if (! $conversation) {
            return 'no_valid_phone';
        }
        if ($conversation->isOptedOut()) {
            return 'opted_out';
        }
        if ($conversation->isUnreachable()) {
            return 'not_on_whatsapp';
        }

        $cooldown = (int) config('whatsapp.greeting.cooldown_days', 30);
        $recent = WhatsAppMessage::query()->where('conversation_id', $conversation->id)
            ->where('trigger', WhatsAppMessage::TRIGGER_GREETING)
            ->where('status', '!=', WhatsAppMessage::STATUS_FAILED)
            ->where('created_at', '>=', now()->subDays($cooldown))->exists();
        if ($recent) {
            return 'cooldown';
        }
        // Someone already chatting with us does not need a welcome.
        if ($conversation->windowOpen()) {
            return 'already_chatting';
        }

        $sentToday = WhatsAppMessage::query()->where('organization_id', $lead->organization_id)
            ->where('trigger', WhatsAppMessage::TRIGGER_GREETING)
            ->where('created_at', '>=', now()->startOfDay())->count();
        if ($sentToday >= (int) config('whatsapp.greeting.daily_cap', 200)) {
            return 'daily_cap';
        }

        if (! $conversation->opted_in_at) {
            $conversation->forceFill(['opted_in_at' => now(), 'opt_in_source' => 'website_form'])->save();
        }

        return $this->messenger->sendTemplate(
            $conversation,
            $template,
            $this->values($lead, $template, (array) ($settings->greeting_variable_map ?? [])),
            WhatsAppMessage::TRIGGER_GREETING,
            null,
            $key,
        );
    }

    /**
     * Template variable values for a lead, in order.
     *
     * @param  array<string|int, string>  $map  position → field
     * @return list<string>
     */
    public function values(CrmLead $lead, WhatsAppTemplate $template, array $map): array
    {
        $values = [];
        for ($i = 1; $i <= $template->variable_count; $i++) {
            $values[] = $this->field($lead, (string) ($map[$i] ?? $map[(string) $i] ?? ($i === 1 ? 'first_name' : 'enquiry_topic')));
        }

        return $values;
    }

    public function field(CrmLead $lead, string $field): string
    {
        $name = trim((string) $lead->name);

        return match ($field) {
            'first_name' => Str::of($name)->before(' ')->trim()->value() ?: 'there',
            'full_name' => $name !== '' ? $name : 'there',
            'company' => trim((string) $lead->company_name) ?: 'your company',
            'enquiry_topic' => self::topic($lead),
            'rep_first_name' => ($rep = $lead->assigned_to_user_id ? User::query()->find($lead->assigned_to_user_id) : null)
                ? (Str::of((string) $rep->name)->before(' ')->trim()->value() ?: 'our team')
                : 'our team',
            default => '-',
        };
    }

    private static function topic(CrmLead $lead): string
    {
        $interests = array_values(array_filter((array) (($lead->meta ?? [])['interests'] ?? [])));
        if ($interests === []) {
            return 'your enquiry';
        }
        $first = (string) $interests[0];

        return count($interests) > 1 ? $first.' and more' : $first;
    }

    /**
     * Sample values for the settings preview.
     *
     * @return array<string, string>
     */
    public static function sampleValues(): array
    {
        return [
            'first_name' => 'Ama',
            'full_name' => 'Ama Mensah',
            'company' => 'Savanna Agro',
            'enquiry_topic' => 'Market Entry & Expansion',
            'rep_first_name' => 'Tunde',
        ];
    }
}
