<?php

namespace Tests\Feature\Crm;

use App\Models\User;
use App\Support\Roles;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * POST /api/v1/crm/emails/assist: the compose panel's Enhance and Regenerate.
 */
class EmailDraftAssistTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
        config(['services.glm.api_key' => 'test', 'services.glm.base_url' => 'https://glm.example.com']);
    }

    private function user(string $role = Roles::STAFF, string $name = 'Ada'): User
    {
        $user = User::factory()->create(['name' => $name]);
        $user->assignRole($role);

        return $user;
    }

    private function fakeModel(array $draft): void
    {
        Http::fake(['glm.example.com/*' => Http::response(['choices' => [['message' => ['content' => json_encode($draft)]]]])]);
    }

    public function test_enhances_a_draft_with_the_lead_as_context(): void
    {
        $rep = $this->user();
        Sanctum::actingAs($rep);
        $lead = $this->postJson('/api/v1/crm/leads', ['name' => 'Chidi Okeke', 'company_name' => 'Kano Foods'])->assertCreated()->json('data.lead');
        $this->fakeModel(['subject' => 'Entering Kenya', 'body_text' => 'Hi Chidi, ... Ada']);

        $this->postJson('/api/v1/crm/emails/assist', ['mode' => 'enhance', 'lead_id' => $lead['id'], 'subject' => 'hi', 'body_text' => 'hey want to talk?'])
            ->assertOk()
            ->assertJsonPath('data.subject', 'Entering Kenya')
            ->assertJsonPath('data.body_text', 'Hi Chidi, ... Ada');

        Http::assertSent(function (Request $request) {
            $context = $request['messages'][1]['content'];

            return str_contains($context, 'Kano Foods') && str_contains($context, 'hey want to talk?') && str_contains($context, 'Ada');
        });
    }

    public function test_enhance_needs_a_draft_and_leads_must_be_visible(): void
    {
        $admin = $this->user(Roles::ADMIN, 'Boss');
        Sanctum::actingAs($admin);
        $lead = $this->postJson('/api/v1/crm/leads', ['name' => 'Private lead'])->assertCreated()->json('data.lead');

        Sanctum::actingAs($this->user());
        $this->postJson('/api/v1/crm/emails/assist', ['mode' => 'enhance'])->assertUnprocessable();
        $this->postJson('/api/v1/crm/emails/assist', ['mode' => 'regenerate', 'lead_id' => $lead['id']])->assertNotFound();
    }

    public function test_explains_when_ai_is_not_configured_or_fails(): void
    {
        Sanctum::actingAs($this->user());

        Http::fake(['glm.example.com/*' => Http::response('boom', 500)]);
        $this->postJson('/api/v1/crm/emails/assist', ['mode' => 'regenerate'])->assertStatus(502);

        config(['services.glm.api_key' => '']);
        $this->postJson('/api/v1/crm/emails/assist', ['mode' => 'regenerate'])->assertStatus(503)
            ->assertJsonPath('message', 'AI drafting is not set up on this server.');
    }
}
