<?php

namespace Tests\Feature\WhatsApp;

use App\Models\Crm\CrmLead;
use App\Models\Crm\CrmLeadActivity;
use App\Models\WhatsApp\WhatsAppConversation;
use App\Models\WhatsApp\WhatsAppMessage;
use App\Models\WhatsApp\WhatsAppSetting;
use App\Models\WhatsApp\WhatsAppTemplate;
use App\Models\WhatsApp\WhatsAppWebhookEvent;
use App\Notifications\NewWhatsAppReplyNotification;
use App\Notifications\WhatsAppAdminAlertNotification;
use App\Support\Roles;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;

class WhatsAppWebhookTest extends WhatsAppTestCase
{
    public function test_meta_handshake_needs_the_verify_token(): void
    {
        $this->get('/api/v1/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=12345')
            ->assertOk()->assertSee('12345');
        $this->get('/api/v1/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=12345')
            ->assertForbidden();
    }

    public function test_deliveries_are_verified_and_fail_closed(): void
    {
        $payload = $this->messagesPayload([$this->textMessage('2348012345678', 'Hi', 'wamid.IN1')]);

        $this->postWebhook($payload, 'wrong-secret')->assertStatus(401);
        $this->call('POST', '/api/v1/webhooks/whatsapp', [], [], [], ['CONTENT_TYPE' => 'application/json'], json_encode($payload))
            ->assertStatus(401);

        config(['whatsapp.app_secret' => '']);
        $this->postWebhook($payload)->assertStatus(503);

        $this->assertSame(0, WhatsAppWebhookEvent::query()->count());
        $this->assertSame(0, WhatsAppMessage::query()->count());
    }

    public function test_a_reply_lands_on_the_lead_once_and_pings_the_rep_once(): void
    {
        Notification::fake();
        $rep = $this->user(Roles::STAFF, 'Tunde');
        $this->as($this->user());
        $leadId = $this->createLead(['assigned_to_user_id' => $rep->id])['id'];

        $first = $this->messagesPayload([$this->textMessage('2348012345678', 'Yes, chat here', 'wamid.IN1')], [], 'Folake');
        $this->postWebhook($first)->assertOk();
        $this->postWebhook($first)->assertOk(); // Meta retries: ignored.
        $this->postWebhook($this->messagesPayload([$this->textMessage('2348012345678', 'When can we talk?', 'wamid.IN2')], [], 'Folake'))->assertOk();

        $conversation = WhatsAppConversation::query()->sole();
        $this->assertSame($leadId, $conversation->crm_lead_id);
        $this->assertSame('Folake', $conversation->profile_name);
        $this->assertSame(2, $conversation->unread_count);
        $this->assertTrue($conversation->windowOpen());
        $this->assertSame('inbound', $conversation->opt_in_source);
        $this->assertSame(2, WhatsAppMessage::query()->where('direction', 'in')->count());
        $this->assertSame(1, CrmLeadActivity::query()->where('crm_lead_id', $leadId)->where('type', 'whatsapp')->count());
        $this->assertSame('WhatsApp reply', CrmLead::query()->find($leadId)->last_interaction);

        Notification::assertSentToTimes($rep, NewWhatsAppReplyNotification::class, 1);
        $this->assertSame(3, WhatsAppWebhookEvent::query()->where('status', 'processed')->count());
    }

    public function test_events_are_relayed_byte_for_byte_to_the_old_site(): void
    {
        config(['whatsapp.relay_url' => 'https://old.test/api/whatsapp/webhook', 'whatsapp.relay_enabled' => true]);
        $payload = $this->messagesPayload([$this->textMessage('2348012345678', 'Hello', 'wamid.IN9')]);
        $raw = json_encode($payload);

        $this->postWebhook($payload)->assertOk();

        Http::assertSent(fn ($request) => $request->url() === 'https://old.test/api/whatsapp/webhook'
            && $request->body() === $raw
            && $request->header('X-Hub-Signature-256')[0] === 'sha256='.hash_hmac('sha256', $raw, self::SECRET));
        $this->assertSame('relayed', WhatsAppWebhookEvent::query()->sole()->relay_status);
    }

    public function test_stop_opts_the_number_out_and_confirms_once(): void
    {
        $this->postWebhook($this->messagesPayload([$this->textMessage('2348012345678', 'STOP', 'wamid.IN3')]))->assertOk();

        $conversation = WhatsAppConversation::query()->sole();
        $this->assertNotNull($conversation->opted_out_at);
        $this->assertCount(1, $this->sentMessagePayloads());
        $this->assertSame('system', WhatsAppMessage::query()->where('direction', 'out')->sole()->trigger);

        // Writing again later re-opens the chat.
        $this->postWebhook($this->messagesPayload([$this->textMessage('2348012345678', 'Actually, one question', 'wamid.IN4')]))->assertOk();
        $this->assertNull($conversation->fresh()->opted_out_at);
    }

    public function test_delivery_statuses_only_move_forward_and_unreachable_numbers_are_flagged(): void
    {
        $conversation = WhatsAppConversation::query()->create([
            'organization_id' => $this->orgId(), 'wa_id' => '2348012345678', 'phone_e164' => '+2348012345678',
        ]);
        $make = fn (string $wamid) => WhatsAppMessage::query()->create([
            'organization_id' => $this->orgId(), 'conversation_id' => $conversation->id, 'direction' => 'out',
            'type' => 'text', 'body' => 'Hi', 'status' => 'sent', 'wamid' => $wamid,
        ]);
        $a = $make('wamid.A');
        $b = $make('wamid.B');
        $status = fn (string $id, string $s, array $extra = []) => array_merge(['id' => $id, 'status' => $s, 'timestamp' => (string) now()->timestamp, 'recipient_id' => '2348012345678'], $extra);

        $this->postWebhook($this->messagesPayload([], [$status('wamid.A', 'read'), $status('wamid.A', 'delivered')]))->assertOk();
        $this->assertSame('read', $a->fresh()->status);
        $this->assertNotNull($a->fresh()->delivered_at);

        $this->postWebhook($this->messagesPayload([], [$status('wamid.B', 'failed', ['errors' => [['code' => 131026, 'title' => 'Message undeliverable']]])]))->assertOk();
        $this->assertSame('failed', $b->fresh()->status);
        $this->assertStringContainsString('not on WhatsApp', (string) $b->fresh()->error_message);
        $this->assertSame(WhatsAppConversation::REACHABILITY_NOT_ON_WHATSAPP, $conversation->fresh()->reachability);

        // A status for a message the old site sent is ignored.
        $this->postWebhook($this->messagesPayload([], [$status('wamid.UNKNOWN', 'delivered')]))->assertOk();
        $this->assertSame('processed', WhatsAppWebhookEvent::query()->latest('id')->first()->status);
    }

    public function test_template_approval_and_quality_drops_are_applied(): void
    {
        Notification::fake();
        $admin = $this->user(Roles::ADMIN, 'Admin');
        $template = WhatsAppTemplate::query()->create([
            'organization_id' => $this->orgId(), 'meta_template_id' => '777', 'name' => 'p23_enquiry_received',
            'language' => 'en', 'status' => 'PENDING', 'components' => [], 'variable_count' => 2,
        ]);
        $change = fn (string $field, array $value) => ['object' => 'whatsapp_business_account', 'entry' => [['id' => 'WABA', 'changes' => [['field' => $field, 'value' => $value]]]]];

        $this->postWebhook($change('message_template_status_update', [
            'event' => 'APPROVED', 'message_template_id' => 777, 'message_template_name' => 'p23_enquiry_received', 'message_template_language' => 'en', 'reason' => 'NONE',
        ]))->assertOk();
        $this->assertSame('APPROVED', $template->fresh()->status);

        $this->enableGreetings();
        $this->postWebhook($change('phone_number_quality_update', ['display_phone_number' => '442000000000', 'event' => 'FLAGGED', 'current_limit' => 'TIER_1K']))->assertOk();
        $settings = WhatsAppSetting::for($this->orgId());
        $this->assertTrue($settings->isPaused());
        Notification::assertSentTo($admin, WhatsAppAdminAlertNotification::class);
    }

    public function test_other_numbers_on_the_business_account_are_ignored(): void
    {
        $payload = $this->messagesPayload([$this->textMessage('2348012345678', 'Hello', 'wamid.IN5')]);
        $payload['entry'][0]['changes'][0]['value']['metadata']['phone_number_id'] = 'SOMEONE_ELSE';

        $this->postWebhook($payload)->assertOk();
        $this->assertSame(0, WhatsAppMessage::query()->count());
    }

    public function test_inbound_media_is_downloaded_to_private_storage(): void
    {
        Storage::fake('local');

        $this->postWebhook($this->messagesPayload([[
            'from' => '2348012345678', 'id' => 'wamid.IMG', 'timestamp' => (string) now()->timestamp,
            'type' => 'image', 'image' => ['id' => 'MEDIA9', 'mime_type' => 'image/jpeg', 'caption' => 'Our factory'],
        ]]))->assertOk();

        $message = WhatsAppMessage::query()->sole();
        $this->assertSame('image', $message->type);
        $this->assertSame('Our factory', $message->body);
        Storage::disk('local')->assertExists($message->media['path']);
    }
}
