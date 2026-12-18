<?php

namespace Tests\Feature\Crm;

use App\Models\Crm\CrmLead;
use App\Models\User;
use App\Support\Crm\LeadOrigin;
use App\Support\OrgContext;
use App\Support\Roles;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** One lead source (LeadOrigin) for the add form, the lead details, the filter and analytics. */
class LeadSourceTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
        $this->admin = User::factory()->create();
        $this->admin->assignRole(Roles::ADMIN);
        Sanctum::actingAs($this->admin);
    }

    private function lead(array $attrs): CrmLead
    {
        return CrmLead::query()->forceCreate(array_merge([
            'organization_id' => OrgContext::workspace()->id, 'name' => 'Lead '.uniqid(), 'status' => 'new', 'priority' => 'medium',
        ], $attrs));
    }

    public function test_every_way_leads_arrive_gets_one_origin(): void
    {
        $cases = [
            ['noel54', 'brn_form', 'noel54'],
            ['event', 'event_seat', 'event'],
            ['website', 'website_form', 'website_contact'],
            ['website', 'consultation_form', 'website_consultation'],
            ['funding_directory', 'website_purchase', 'funding_directory'],
            ['whatsapp', 'whatsapp', 'whatsapp'],
            ['smart_lead', 'smart_lead', 'smart_leads'],
            ['social_media', 'social_listening', 'social_listening'],
            ['customer_expansion', 'customer', 'customer_expansion'],
            // Imports keep the spreadsheet's source; known ones map, the rest stay "Bulk import".
            ['sales_engine', 'import', 'smart_leads'],
            ['Referral', 'import', 'referral'],
            ['Cold Outreach', 'import', 'cold_outreach'],
            ['Website', 'import', 'website_other'],
            ['Trade Event', 'import', 'import'],
            ['bulk_import', 'import', 'import'],
            ['agent upload', 'import', 'import'],
            ['manager upload', 'import', 'import'],
            // Typed in by hand.
            ['manual', 'manual', 'manual'],
            ['agent_upload', 'manual', 'manual'],
            ['website', 'manual', 'website_other'],
            [null, null, 'manual'],
        ];
        foreach ($cases as [$source, $capture, $origin]) {
            $this->assertSame($origin, LeadOrigin::resolve($source, $capture), json_encode([$source, $capture]));
            if ($capture !== null) {
                $this->assertSame($origin, $this->lead(['source' => $source, 'capture_method' => $capture])->origin);
            }
        }
        $this->assertSame('Trade Event', LeadOrigin::detail('Trade Event', 'import'));
        // Re-importing an exported file maps the labels back.
        $this->assertSame('noel54', LeadOrigin::resolve('NOEL54 / BRN application', 'import'));
        $this->assertNull(LeadOrigin::detail('Website · Contact form', 'website_contact'));
        $this->assertNull(LeadOrigin::detail('website', 'website_contact'));
    }

    public function test_the_api_sends_the_same_source_and_protects_system_sources(): void
    {
        $brn = $this->lead(['source' => 'noel54', 'capture_method' => 'brn_form', 'channel' => 'website']);
        $this->getJson("/api/v1/crm/leads/{$brn->id}")->assertOk()
            ->assertJsonPath('data.lead.origin', 'noel54')
            ->assertJsonPath('data.lead.origin_label', 'NOEL54 / BRN application')
            ->assertJsonPath('data.lead.source_editable', false);

        // Editing a website/BRN/event... lead can't rewrite where it came from.
        $this->patchJson("/api/v1/crm/leads/{$brn->id}", ['source' => 'manual', 'name' => 'Renamed'])->assertOk();
        $this->assertSame('noel54', $brn->fresh()->origin);
        $this->assertSame('Renamed', $brn->fresh()->name);

        // A lead typed in by hand can be given a real source.
        $id = $this->postJson('/api/v1/crm/leads', ['name' => 'Ada', 'source' => 'referral', 'channel' => 'linkedin'])
            ->assertSuccessful()->json('data.lead.id') ?? CrmLead::query()->where('name', 'Ada')->value('id');
        $lead = CrmLead::query()->findOrFail($id);
        $this->assertSame(['referral', 'manual', 'linkedin'], [$lead->origin, $lead->capture_method, $lead->channel]);
        $this->patchJson("/api/v1/crm/leads/{$id}", ['source' => 'cold_outreach'])->assertOk()
            ->assertJsonPath('data.lead.origin_label', 'Cold outreach');
        // Saving without a source keeps the one it has.
        $this->patchJson("/api/v1/crm/leads/{$id}", ['source' => null])->assertOk();
        $this->assertSame('cold_outreach', $lead->fresh()->origin);
    }

    public function test_the_filter_and_source_list_use_the_same_origins(): void
    {
        $this->lead(['source' => 'website', 'capture_method' => 'website_form']);
        $this->lead(['source' => 'website', 'capture_method' => 'consultation_form']);
        $this->lead(['source' => 'Website', 'capture_method' => 'import']);
        $this->lead(['source' => 'Trade Event', 'capture_method' => 'import']);
        $this->lead(['source' => 'noel54', 'capture_method' => 'brn_form']);

        $count = fn (string $source) => $this->getJson('/api/v1/crm/leads/board?source='.urlencode($source))->assertOk()->json('data.total');
        $this->assertSame(3, $count('website'));
        $this->assertSame(1, $count('website_contact'));
        $this->assertSame(1, $count('contact_form'));
        $this->assertSame(1, $count('import'));
        $this->assertSame(1, $count('Trade Event'));
        $this->assertSame(1, $count('noel54'));

        $list = $this->getJson('/api/v1/crm/leads/sources')->assertOk()->json('data');
        $this->assertSame(3, collect($list['groups'])->firstWhere('key', 'website')['count']);
        $this->assertSame(1, collect($list['sources'])->firstWhere('key', 'import')['count']);
        $this->assertSame(array_keys(LeadOrigin::ORIGINS), collect($list['sources'])->pluck('key')->all());
    }
}
