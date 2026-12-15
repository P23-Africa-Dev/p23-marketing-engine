<?php

namespace Tests\Feature\WhatsApp;

use App\Models\Crm\CrmLead;
use App\Models\User;
use App\Models\WhatsApp\WhatsAppConversation;
use App\Models\WhatsApp\WhatsAppMessage;
use App\Models\WhatsApp\WhatsAppSetting;
use App\Models\WhatsApp\WhatsAppTemplate;
use App\Services\Outreach\OutreachWhatsAppSendService;
use App\Services\WhatsApp\WhatsAppSendRefused;
use App\Support\OrgContext;
use App\Support\Roles;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;

class WhatsAppApiTest extends WhatsAppTestCase
{
    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = $this->user(Roles::ADMIN, 'Ada Admin');
    }

    public function test_only_managers_change_settings_and_welcomes_need_an_approved_template(): void
    {
        $staff = $this->user(Roles::STAFF, 'Sam');
        $this->as($staff)->putJson('/api/v1/whatsapp/settings', ['greeting_enabled' => true])->assertForbidden();
        $this->as($staff)->getJson('/api/v1/whatsapp/settings')->assertOk()->assertJsonPath('data.can_manage', false);

        $this->as($this->admin)->putJson('/api/v1/whatsapp/settings', ['greeting_enabled' => true])
            ->assertStatus(422)->assertJsonPath('success', false);

        $template = $this->approvedTemplate();
        $this->putJson('/api/v1/whatsapp/settings', [
            'greeting_enabled' => true,
            'greeting_template_id' => $template->id,
            'greeting_variable_map' => ['1' => 'first_name', '2' => 'company'],
            'greeting_sources' => ['contact_submissions', 'consultation_applications'],
        ])->assertOk()
            ->assertJsonPath('data.greeting_enabled', true)
            ->assertJsonPath('data.greeting_variable_map.2', 'company')
            ->assertJsonPath('data.templates.0.sendable', true);

        $this->putJson('/api/v1/whatsapp/settings', ['greeting_variable_map' => ['1' => 'password']])->assertStatus(422);
    }

    public function test_status_reports_the_number_and_resume_clears_a_pause(): void
    {
        $this->enableGreetings(['paused_at' => now(), 'paused_reason' => 'Quality dropped']);

        $this->as($this->admin)->getJson('/api/v1/whatsapp/status')->assertOk()
            ->assertJsonPath('data.configured', true)
            ->assertJsonPath('data.number.verified_name', 'P23 Africa')
            ->assertJsonPath('data.number.quality_rating', 'GREEN')
            ->assertJsonPath('data.paused', true);

        $this->putJson('/api/v1/whatsapp/settings', ['resume' => true])->assertOk()->assertJsonPath('data.paused', false);
    }

    public function test_starter_template_is_submitted_and_selected_and_sync_pulls_existing_ones(): void
    {
        $this->as($this->admin)->postJson('/api/v1/whatsapp/templates/starter')->assertOk();

        Http::assertSent(fn ($r) => $r->method() === 'POST' && str_ends_with($r->url(), '/WABA/message_templates')
            && $r['name'] === 'p23_enquiry_received' && $r['category'] === 'UTILITY'
            && $r['components'][1]['buttons'][0]['type'] === 'QUICK_REPLY');
        $starter = WhatsAppTemplate::query()->where('name', 'p23_enquiry_received')->sole();
        $this->assertSame('PENDING', $starter->status);
        $this->assertSame(2, $starter->variable_count);
        $this->assertSame($starter->id, WhatsAppSetting::for($this->orgId())->greeting_template_id);

        $this->postJson('/api/v1/whatsapp/templates/sync')->assertOk();
        $this->assertTrue(WhatsAppTemplate::query()->where('name', 'follow_up')->sole()->isApproved());
    }

    public function test_a_rep_starts_a_chat_from_the_lead_with_a_template_then_replies_inside_the_window(): void
    {
        $template = $this->approvedTemplate('follow_up', 1);
        $lead = $this->as($this->admin)->createLead(['phone' => '+44 07911 123456']);

        $this->getJson("/api/v1/crm/leads/{$lead['id']}/whatsapp")->assertOk()
            ->assertJsonPath('data.phone_valid', true)
            ->assertJsonPath('data.thread', null)
            ->assertJsonPath('data.lead_fields.first_name', 'Folake');

        $this->postJson("/api/v1/crm/leads/{$lead['id']}/whatsapp", ['type' => 'text', 'body' => 'Hi'])
            ->assertStatus(422)->assertJsonPath('code', 'window_closed');

        $this->postJson("/api/v1/crm/leads/{$lead['id']}/whatsapp", ['type' => 'template', 'template_id' => $template->id, 'variables' => ['Folake']])
            ->assertCreated()
            ->assertJsonPath('data.message.body', 'Hi Folake!');
        $this->assertSame('447911123456', $this->sentMessagePayloads()[0]['to']);

        $conversation = WhatsAppConversation::query()->sole();
        $this->assertSame('manual', $conversation->opt_in_source);

        // They reply: free text is allowed for 24 hours.
        $this->postWebhook($this->messagesPayload([$this->textMessage('447911123456', 'Thanks!', 'wamid.R1')]));
        $this->postJson("/api/v1/whatsapp/conversations/{$conversation->id}/messages", ['type' => 'text', 'body' => 'Great, when suits you?'])
            ->assertCreated()->assertJsonPath('data.conversation.window_open', true);
        $this->assertSame('text', $this->sentMessagePayloads()[1]['type']);

        $thread = $this->getJson("/api/v1/whatsapp/conversations/{$conversation->id}")->assertOk()->json('data');
        $this->assertSame(['out', 'in', 'out'], array_column($thread['messages'], 'direction'));

        $this->travel(25)->hours();
        $this->postJson("/api/v1/whatsapp/conversations/{$conversation->id}/messages", ['type' => 'text', 'body' => 'Still there?'])
            ->assertStatus(422)->assertJsonPath('code', 'window_closed');
    }

    public function test_staff_only_see_chats_for_their_leads(): void
    {
        $sam = $this->user(Roles::STAFF, 'Sam');
        $kemi = $this->user(Roles::STAFF, 'Kemi');
        $this->as($this->admin);
        $samLead = $this->createLead(['assigned_to_user_id' => $sam->id, 'phone' => '+234 801 000 0001', 'email' => 'a@a.com']);
        $this->createLead(['assigned_to_user_id' => $kemi->id, 'phone' => '+234 801 000 0002', 'email' => 'b@b.com']);

        $this->postWebhook($this->messagesPayload([$this->textMessage('2348010000001', 'Hi Sam', 'wamid.S1')]));
        $this->postWebhook($this->messagesPayload([$this->textMessage('2348010000002', 'Hi Kemi', 'wamid.K1')]));
        $this->postWebhook($this->messagesPayload([$this->textMessage('2348099999999', 'Who is this?', 'wamid.U1')]));

        $this->getJson('/api/v1/whatsapp/conversations')->assertOk()->assertJsonCount(3, 'data.items')->assertJsonPath('data.unread', 3);

        $items = $this->as($sam)->getJson('/api/v1/whatsapp/conversations')->assertOk()->json('data.items');
        $this->assertCount(1, $items);
        $this->assertSame($samLead['id'], $items[0]['lead']['id']);
        $kemiChat = WhatsAppConversation::query()->where('wa_id', '2348010000002')->value('id');
        $this->getJson("/api/v1/whatsapp/conversations/{$kemiChat}")->assertNotFound();
        $this->getJson('/api/v1/whatsapp/conversations?filter=mine')->assertJsonCount(1, 'data.items');
    }

    public function test_reading_unknown_numbers_and_turning_them_into_leads(): void
    {
        $this->postWebhook($this->messagesPayload([$this->textMessage('2348099999999', 'Saw your post', 'wamid.U2')], [], 'Bola'));
        $conversation = WhatsAppConversation::query()->sole();
        $this->assertNull($conversation->crm_lead_id);

        $this->as($this->admin)->getJson('/api/v1/whatsapp/conversations?filter=unread&q=bola')->assertJsonCount(1, 'data.items');
        $this->postJson("/api/v1/whatsapp/conversations/{$conversation->id}/read")->assertOk()->assertJsonPath('data.unread_count', 0);
        Http::assertSent(fn ($r) => ($r->data()['status'] ?? null) === 'read' && $r['message_id'] === 'wamid.U2');

        $this->postJson("/api/v1/whatsapp/conversations/{$conversation->id}/lead", ['company_name' => 'Bola Foods'])
            ->assertOk()->assertJsonPath('data.lead.name', 'Bola');
        $lead = CrmLead::query()->sole();
        $this->assertSame('whatsapp', $lead->source);
        $this->assertSame('+2348099999999', $lead->phone);
        $this->assertSame($lead->id, WhatsAppMessage::query()->sole()->crm_lead_id);
    }

    public function test_attachments_are_uploaded_then_served_through_signed_links(): void
    {
        Storage::fake('local');
        $this->postWebhook($this->messagesPayload([$this->textMessage('2348012345678', 'Send the deck', 'wamid.D1')]));
        $conversation = WhatsAppConversation::query()->sole();

        $response = $this->as($this->admin)->post("/api/v1/whatsapp/conversations/{$conversation->id}/messages", [
            'type' => 'media',
            'file' => UploadedFile::fake()->create('deck.pdf', 120, 'application/pdf'),
            'caption' => 'Our deck',
        ], ['Accept' => 'application/json'])->assertCreated();

        $sent = $this->sentMessagePayloads()[0];
        $this->assertSame('document', $sent['type']);
        $this->assertSame(['id' => 'MEDIA1', 'caption' => 'Our deck', 'filename' => 'deck.pdf'], $sent['document']);

        $outbound = WhatsAppMessage::query()->where('direction', 'out')->sole();
        $link = $this->getJson("/api/v1/whatsapp/conversations/{$conversation->id}")->json('data.messages.1.media.url');
        $this->assertNotNull($link);
        $this->get($link)->assertOk();
        $this->get('/api/v1/whatsapp/media/'.$outbound->id)->assertForbidden();
        $this->assertNotNull($response->json('data.message.id'));
    }

    public function test_cold_outreach_drafts_respect_the_24_hour_rule(): void
    {
        $service = app(OutreachWhatsAppSendService::class);
        $this->assertTrue($service->isConfigured());

        $this->expectException(WhatsAppSendRefused::class);
        $service->queueWhatsApp(OrgContext::workspace(), $this->admin, '+234 801 234 5678', 'Hello from P23');
    }
}
