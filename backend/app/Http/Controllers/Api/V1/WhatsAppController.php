<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\WhatsApp\WhatsAppConversation;
use App\Models\WhatsApp\WhatsAppMessage;
use App\Models\WhatsApp\WhatsAppSetting;
use App\Models\WhatsApp\WhatsAppTemplate;
use App\Services\WhatsApp\TemplateService;
use App\Services\WhatsApp\WhatsAppAccess;
use App\Services\WhatsApp\WhatsAppApiException;
use App\Services\WhatsApp\WhatsAppClient;
use App\Services\WhatsApp\WhatsAppLeadGreeter;
use App\Services\WhatsApp\WhatsAppNumberInfo;
use App\Support\OrgContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * WhatsApp connection status, the welcome-message settings and templates.
 */
class WhatsAppController extends Controller
{
    public function __construct(
        private readonly WhatsAppClient $client,
        private readonly WhatsAppAccess $access,
        private readonly WhatsAppNumberInfo $numberInfo,
    ) {}

    public function status(Request $request): JsonResponse
    {
        $orgId = OrgContext::require()->id;
        $settings = WhatsAppSetting::for($orgId);
        if ($this->client->isConfigured()) {
            $this->numberInfo->refreshIfStale($settings);
        }
        $info = (array) ($settings->number_info ?? []);
        $since = now()->subDays(7);

        return $this->success('WhatsApp status', [
            'configured' => $this->client->isConfigured(),
            'can_manage' => $this->access->canManage($request->user()),
            'number' => $this->client->isConfigured() ? [
                'display_phone_number' => $info['display_phone_number'] ?? null,
                'verified_name' => $info['verified_name'] ?? null,
                'quality_rating' => $info['quality_rating'] ?? null,
                'messaging_limit_tier' => $info['messaging_limit_tier'] ?? null,
                'error' => $info['error'] ?? null,
            ] : null,
            'greeting_enabled' => $settings->greeting_enabled,
            'paused' => $settings->isPaused(),
            'paused_reason' => $settings->paused_reason,
            'stats' => [
                'welcomes_today' => WhatsAppMessage::query()->where('organization_id', $orgId)
                    ->where('trigger', WhatsAppMessage::TRIGGER_GREETING)->where('created_at', '>=', now()->startOfDay())->count(),
                'welcomes_7d' => WhatsAppMessage::query()->where('organization_id', $orgId)
                    ->where('trigger', WhatsAppMessage::TRIGGER_GREETING)->where('status', '!=', WhatsAppMessage::STATUS_FAILED)
                    ->where('created_at', '>=', $since)->count(),
                'replies_7d' => WhatsAppConversation::query()->where('organization_id', $orgId)
                    ->where('last_inbound_at', '>=', $since)->count(),
            ],
            'unread' => $this->access->conversations($request->user())->where('unread_count', '>', 0)->count(),
        ]);
    }

    public function settings(Request $request): JsonResponse
    {
        return $this->success('WhatsApp settings', $this->settingsPayload($request));
    }

    public function updateSettings(Request $request): JsonResponse
    {
        $this->access->assertCanManage($request->user());
        $orgId = OrgContext::require()->id;
        $data = $request->validate([
            'greeting_enabled' => ['sometimes', 'boolean'],
            'greeting_template_id' => ['sometimes', 'nullable', 'integer', Rule::exists('whatsapp_templates', 'id')->where('organization_id', $orgId)],
            'greeting_variable_map' => ['sometimes', 'array'],
            'greeting_variable_map.*' => ['string', Rule::in(WhatsAppSetting::VARIABLE_FIELDS)],
            'greeting_sources' => ['sometimes', 'array'],
            'greeting_sources.*' => ['string', Rule::in(WhatsAppSetting::GREETING_SOURCES)],
            'notify_rep_on_reply' => ['sometimes', 'boolean'],
            'resume' => ['sometimes', 'boolean'],
        ]);

        $settings = WhatsAppSetting::for($orgId);
        $settings->fill(collect($data)->except('resume')->all());
        if (! empty($data['resume'])) {
            $settings->forceFill(['paused_at' => null, 'paused_reason' => null]);
        }

        if ($settings->greeting_enabled) {
            if (! $this->client->isConfigured()) {
                throw ValidationException::withMessages(['greeting_enabled' => 'Connect WhatsApp before turning on welcome messages.']);
            }
            $template = $settings->greeting_template_id ? WhatsAppTemplate::query()->find($settings->greeting_template_id) : null;
            if (! $template || ! $template->isApproved() || ! $template->isSendable()) {
                throw ValidationException::withMessages(['greeting_template_id' => 'Pick a template WhatsApp has approved before turning on welcome messages.']);
            }
            if ($settings->sources() === []) {
                throw ValidationException::withMessages(['greeting_sources' => 'Choose at least one website form.']);
            }
        }
        $settings->save();

        return $this->success('WhatsApp settings saved.', $this->settingsPayload($request));
    }

    public function syncTemplates(Request $request, TemplateService $templates): JsonResponse
    {
        $this->access->assertCanManage($request->user());
        try {
            $count = $templates->sync(OrgContext::require()->id);
        } catch (WhatsAppApiException $e) {
            return $this->error($e->getMessage(), null, 502);
        }

        return $this->success("Synced {$count} template(s).", $this->settingsPayload($request));
    }

    public function createStarterTemplate(Request $request, TemplateService $templates): JsonResponse
    {
        $this->access->assertCanManage($request->user());
        try {
            $template = $templates->createStarter(OrgContext::require()->id);
        } catch (WhatsAppApiException $e) {
            return $this->error($e->getMessage(), null, 502);
        }

        $message = $template->isApproved()
            ? 'Template ready.'
            : 'Template sent to WhatsApp for approval. This usually takes a few minutes and up to 24 hours.';

        return $this->success($message, $this->settingsPayload($request));
    }

    /**
     * @return array<string, mixed>
     */
    private function settingsPayload(Request $request): array
    {
        $orgId = OrgContext::require()->id;
        $settings = WhatsAppSetting::for($orgId);
        $templates = WhatsAppTemplate::query()->where('organization_id', $orgId)
            ->orderByRaw("CASE WHEN status = 'APPROVED' THEN 0 ELSE 1 END")->orderBy('name')->get();

        return [
            'configured' => $this->client->isConfigured(),
            'can_manage' => $this->access->canManage($request->user()),
            'greeting_enabled' => $settings->greeting_enabled,
            'greeting_template_id' => $settings->greeting_template_id,
            'greeting_variable_map' => (object) ($settings->greeting_variable_map ?? []),
            'greeting_sources' => $settings->sources(),
            'notify_rep_on_reply' => $settings->notify_rep_on_reply,
            'paused' => $settings->isPaused(),
            'paused_reason' => $settings->paused_reason,
            'starter_template_name' => config('whatsapp.starter_template.name'),
            'templates' => $templates->map->toApi()->values(),
            'variable_fields' => collect(WhatsAppSetting::VARIABLE_FIELDS)->map(fn ($f) => [
                'key' => $f,
                'label' => match ($f) {
                    'first_name' => 'First name',
                    'full_name' => 'Full name',
                    'company' => 'Company',
                    'enquiry_topic' => 'What they asked about',
                    'rep_first_name' => 'Their rep’s first name',
                },
                'sample' => WhatsAppLeadGreeter::sampleValues()[$f],
            ])->values(),
            'sources' => [
                ['key' => 'contact_submissions', 'label' => 'Contact form'],
                ['key' => 'quiz_submissions', 'label' => 'Readiness assessment'],
                ['key' => 'consultation_applications', 'label' => 'Consultation application'],
                ['key' => 'brn_submissions', 'label' => 'NOEL54 membership application'],
            ],
        ];
    }
}
