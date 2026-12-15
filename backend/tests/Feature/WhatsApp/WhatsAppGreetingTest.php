<?php

namespace Tests\Feature\WhatsApp;

use App\Legacy\Sync\LegacyUpserter;
use App\Models\Crm\CrmLead;
use App\Models\Crm\CrmLeadActivity;
use App\Models\WhatsApp\WhatsAppConversation;
use App\Models\WhatsApp\WhatsAppMessage;
use App\Services\Customers\LegacyIntakeService;
use App\Support\Roles;
use Illuminate\Support\Facades\Notification;

/**
 * The automatic WhatsApp welcome for website enquiries, driven through the
 * real legacy intake (bridge upsert → intake → greeting job).
 */
class WhatsAppGreetingTest extends WhatsAppTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->user(Roles::STAFF, 'Tunde Bello');
    }

    /**
     * @param  array<string, mixed>  $overrides
     */
    private function contact(int $id, array $overrides = []): void
    {
        app(LegacyUpserter::class)->upsert('contact_submissions', [array_merge([
            'id' => $id,
            'name' => 'Ama Mensah',
            'company_name' => 'Savanna Agro',
            'email' => 'ama'.$id.'@savannaagro.com',
            'phone' => '24 123 4567',
            'country_code' => '+233',
            'services' => json_encode(['Market Entry & Expansion', 'Finding & Verifying Distributors']),
            'message' => 'We want to enter Nigeria.',
            'budget_range' => 1600,
            'status' => 'submitted',
            'submitted_at' => now()->toDateTimeString(),
            'created_at' => now()->toDateTimeString(),
            'updated_at' => now()->toDateTimeString(),
        ], $overrides)]);
    }

    public function test_a_fresh_contact_form_enquiry_gets_the_welcome_template(): void
    {
        $this->enableGreetings();
        $this->contact(1);

        $lead = CrmLead::query()->sole();
        $sent = $this->sentMessagePayloads();
        $this->assertCount(1, $sent);
        $this->assertSame('233241234567', $sent[0]['to']);
        $this->assertSame('template', $sent[0]['type']);
        $this->assertSame('p23_enquiry_received', $sent[0]['template']['name']);
        $this->assertSame(
            ['Ama', 'Market Entry & Expansion and more'],
            array_column($sent[0]['template']['components'][0]['parameters'], 'text'),
        );

        $message = WhatsAppMessage::query()->sole();
        $this->assertSame(WhatsAppMessage::TRIGGER_GREETING, $message->trigger);
        $this->assertSame(WhatsAppMessage::STATUS_SENT, $message->status);
        $this->assertSame('wamid.OUT1', $message->wamid);
        $this->assertSame($lead->id, $message->crm_lead_id);
        $this->assertSame('Hi Ama, thanks for contacting P23 Africa about Market Entry & Expansion and more.', $message->body);

        $conversation = WhatsAppConversation::query()->sole();
        $this->assertSame($lead->id, $conversation->crm_lead_id);
        $this->assertSame('website_form', $conversation->opt_in_source);
        $this->assertSame(WhatsAppConversation::REACHABILITY_REACHABLE, $conversation->reachability);
        $this->assertSame(1, CrmLeadActivity::query()->where('crm_lead_id', $lead->id)->where('title', 'WhatsApp welcome sent')->count());

        // The bridge re-sends the same record: nothing more goes out.
        $this->contact(1, ['updated_at' => now()->addMinute()->toDateTimeString()]);
        app(LegacyIntakeService::class)->process('contact_submissions', [1]);
        $this->assertCount(1, $this->sentMessagePayloads());
    }

    public function test_nothing_is_sent_while_welcomes_are_off_paused_or_for_other_forms(): void
    {
        $this->contact(2);
        $this->assertSame([], $this->sentMessagePayloads());

        $this->enableGreetings(['paused_at' => now(), 'paused_reason' => 'Quality']);
        $this->contact(3, ['phone' => '24 000 0003']);
        $this->assertSame([], $this->sentMessagePayloads());

        $this->enableGreetings(['greeting_sources' => ['brn_submissions']]);
        $this->contact(4, ['phone' => '24 000 0004']);
        $this->assertSame([], $this->sentMessagePayloads());

        $this->assertSame(3, CrmLead::query()->count());
        $this->assertSame(0, WhatsAppMessage::query()->count());
    }

    public function test_old_records_and_enquiries_without_a_usable_phone_are_skipped(): void
    {
        $this->enableGreetings();
        // Re-synced history (older than the freshness window).
        $this->contact(5, ['submitted_at' => now()->subDays(3)->toDateTimeString(), 'phone' => '24 000 0005']);
        $this->contact(6, ['phone' => null, 'country_code' => null]);
        $this->contact(7, ['phone' => '12', 'country_code' => null]);

        $this->assertSame([], $this->sentMessagePayloads());
        $this->assertSame(3, CrmLead::query()->count());
    }

    public function test_a_backfill_never_messages_anyone(): void
    {
        $this->enableGreetings();
        config(['customers.intake.enabled' => false]);
        $this->contact(8);
        config(['customers.intake.enabled' => true]);

        app(LegacyIntakeService::class)->process('contact_submissions', null, null, false, notify: false);

        $this->assertSame(1, CrmLead::query()->count());
        $this->assertSame([], $this->sentMessagePayloads());
    }

    public function test_one_welcome_per_number_and_a_daily_cap(): void
    {
        $this->enableGreetings();
        $this->contact(9);
        // Same number, new enquiry (different email): within the cooldown.
        $this->contact(10, ['email' => 'other@savannaagro.com']);
        $this->assertCount(1, $this->sentMessagePayloads());

        config(['whatsapp.greeting.daily_cap' => 1]);
        $this->contact(11, ['email' => 'kofi@agro.com', 'phone' => '24 999 1111']);
        $this->assertCount(1, $this->sentMessagePayloads());
    }

    public function test_a_number_not_on_whatsapp_is_remembered_and_the_lead_is_still_created(): void
    {
        $this->enableGreetings();
        $this->sendError = ['message' => 'Message Undeliverable.', 'code' => 131026];
        $this->contact(12);

        $lead = CrmLead::query()->sole();
        $message = WhatsAppMessage::query()->sole();
        $this->assertSame(WhatsAppMessage::STATUS_FAILED, $message->status);
        $this->assertSame('131026', $message->error_code);
        $this->assertSame(WhatsAppConversation::REACHABILITY_NOT_ON_WHATSAPP, WhatsAppConversation::query()->sole()->reachability);
        $this->assertSame(1, CrmLeadActivity::query()->where('crm_lead_id', $lead->id)->where('title', 'WhatsApp welcome not delivered')->count());

        // A later enquiry from the same number does not try again.
        $this->sendError = null;
        config(['whatsapp.greeting.cooldown_days' => 0]);
        $this->contact(13, ['email' => 'again@savannaagro.com']);
        $this->assertCount(1, $this->sentMessagePayloads());
    }

    public function test_a_whatsapp_outage_does_not_break_the_intake(): void
    {
        $this->enableGreetings();
        $this->sendError = ['message' => 'Service temporarily unavailable', 'code' => 131000];
        $this->sendErrorStatus = 503;
        $this->contact(14);

        $this->assertSame(1, CrmLead::query()->count());
        // Retryable: back in the queue, not failed.
        $this->assertSame(WhatsAppMessage::STATUS_QUEUED, WhatsAppMessage::query()->sole()->status);
    }

    public function test_variables_can_use_the_reps_name(): void
    {
        $this->enableGreetings(['greeting_variable_map' => ['1' => 'full_name', '2' => 'rep_first_name']]);
        $this->contact(15);

        $params = array_column($this->sentMessagePayloads()[0]['template']['components'][0]['parameters'], 'text');
        $this->assertSame(['Ama Mensah', 'Tunde'], $params);
    }
}
