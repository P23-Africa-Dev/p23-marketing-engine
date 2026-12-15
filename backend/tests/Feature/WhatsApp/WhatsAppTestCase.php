<?php

namespace Tests\Feature\WhatsApp;

use App\Models\WhatsApp\WhatsAppSetting;
use App\Models\WhatsApp\WhatsAppTemplate;
use App\Support\OrgContext;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Testing\TestResponse;
use Tests\Feature\Customers\CustomersTestCase;

abstract class WhatsAppTestCase extends CustomersTestCase
{
    protected const SECRET = 'test-app-secret';

    protected const GRAPH = 'https://graph.test/v25.0';

    protected int $wamidSeq = 0;

    /** @var array<string, mixed>|null Meta error returned by /messages */
    protected ?array $sendError = null;

    protected int $sendErrorStatus = 400;

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'whatsapp.enabled' => true,
            'whatsapp.phone_number_id' => 'PNID',
            'whatsapp.business_account_id' => 'WABA',
            'whatsapp.access_token' => 'token',
            'whatsapp.app_secret' => self::SECRET,
            'whatsapp.verify_token' => 'verify-me',
            'whatsapp.base_url' => 'https://graph.test',
            'whatsapp.graph_version' => 'v25.0',
            'whatsapp.relay_url' => null,
            'whatsapp.relay_enabled' => false,
        ]);

        Http::fake(function (Request $request) {
            $url = $request->url();
            if (str_starts_with($url, self::GRAPH.'/PNID/messages')) {
                if (($request->data()['status'] ?? null) === 'read') {
                    return Http::response(['success' => true]);
                }
                if ($this->sendError !== null) {
                    return Http::response(['error' => $this->sendError], $this->sendErrorStatus);
                }

                return Http::response(['messages' => [['id' => 'wamid.OUT'.(++$this->wamidSeq)]]]);
            }
            if (str_starts_with($url, self::GRAPH.'/MEDIA9')) {
                return Http::response(['url' => 'https://lookaside.test/file', 'mime_type' => 'image/jpeg']);
            }
            if ($url === 'https://lookaside.test/file') {
                return Http::response('JPEGDATA', 200, ['Content-Type' => 'image/jpeg']);
            }
            if (str_starts_with($url, self::GRAPH.'/PNID/media')) {
                return Http::response(['id' => 'MEDIA1']);
            }
            if (str_starts_with($url, self::GRAPH.'/PNID')) {
                return Http::response(['display_phone_number' => '+44 20 0000 0000', 'verified_name' => 'P23 Africa', 'quality_rating' => 'GREEN', 'messaging_limit_tier' => 'TIER_1K']);
            }
            if (str_starts_with($url, self::GRAPH.'/WABA/message_templates')) {
                if ($request->method() === 'POST') {
                    return Http::response(['id' => 'TPL_NEW', 'status' => 'PENDING', 'category' => 'UTILITY']);
                }

                return Http::response(['data' => [[
                    'id' => 'TPL1', 'name' => 'follow_up', 'language' => 'en', 'status' => 'APPROVED', 'category' => 'MARKETING',
                    'components' => [['type' => 'BODY', 'text' => 'Hello {{1}}, following up.']],
                ]], 'paging' => ['cursors' => ['after' => 'x']]]);
            }

            return Http::response(['ok' => true]);
        });
    }

    protected function orgId(): int
    {
        return OrgContext::workspace()->id;
    }

    protected function approvedTemplate(string $name = 'p23_enquiry_received', int $vars = 2): WhatsAppTemplate
    {
        $body = $vars === 2 ? 'Hi {{1}}, thanks for contacting P23 Africa about {{2}}.' : 'Hi {{1}}!';

        return WhatsAppTemplate::query()->updateOrCreate([
            'organization_id' => $this->orgId(),
            'name' => $name,
            'language' => 'en',
        ], [
            'meta_template_id' => 'T-'.$name,
            'category' => 'UTILITY',
            'status' => 'APPROVED',
            'components' => [['type' => 'BODY', 'text' => $body], ['type' => 'BUTTONS', 'buttons' => [['type' => 'QUICK_REPLY', 'text' => 'Yes, chat here']]]],
            'variable_count' => $vars,
        ]);
    }

    /**
     * @param  array<string, mixed>  $overrides
     */
    protected function enableGreetings(array $overrides = []): WhatsAppSetting
    {
        $template = $this->approvedTemplate();
        $settings = WhatsAppSetting::for($this->orgId());
        $settings->forceFill(array_merge([
            'greeting_enabled' => true,
            'greeting_template_id' => $template->id,
            'greeting_variable_map' => ['1' => 'first_name', '2' => 'enquiry_topic'],
            'greeting_sources' => ['contact_submissions'],
        ], $overrides))->save();

        return $settings;
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    protected function postWebhook(array $payload, ?string $secret = self::SECRET): TestResponse
    {
        $raw = json_encode($payload);

        return $this->call('POST', '/api/v1/webhooks/whatsapp', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_X_HUB_SIGNATURE_256' => 'sha256='.hash_hmac('sha256', $raw, (string) $secret),
        ], $raw);
    }

    /**
     * @param  list<array<string, mixed>>  $messages
     * @param  list<array<string, mixed>>  $statuses
     * @return array<string, mixed>
     */
    protected function messagesPayload(array $messages = [], array $statuses = [], string $profileName = 'Ama'): array
    {
        $value = ['messaging_product' => 'whatsapp', 'metadata' => ['phone_number_id' => 'PNID']];
        if ($messages !== []) {
            $value['contacts'] = [['wa_id' => $messages[0]['from'], 'profile' => ['name' => $profileName]]];
            $value['messages'] = $messages;
        }
        if ($statuses !== []) {
            $value['statuses'] = $statuses;
        }

        return ['object' => 'whatsapp_business_account', 'entry' => [['id' => 'WABA', 'changes' => [['field' => 'messages', 'value' => $value]]]]];
    }

    /**
     * @return array<string, mixed>
     */
    protected function textMessage(string $from, string $body, string $id): array
    {
        return ['from' => $from, 'id' => $id, 'timestamp' => (string) now()->timestamp, 'type' => 'text', 'text' => ['body' => $body]];
    }

    /**
     * @return list<array<string, mixed>>
     */
    protected function sentMessagePayloads(): array
    {
        return Http::recorded()
            ->filter(fn ($pair) => str_starts_with($pair[0]->url(), self::GRAPH.'/PNID/messages') && ($pair[0]->data()['status'] ?? null) !== 'read')
            ->map(fn ($pair) => $pair[0]->data())->values()->all();
    }
}
