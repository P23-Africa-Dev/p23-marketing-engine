<?php

namespace Tests\SalesEngine\Feature;

use App\Models\Crm\CrmLead;
use App\Models\Lead;
use Tests\SalesEngine\SalesEngineTestCase as TestCase;

class MetricsTest extends TestCase
{
    public function test_metrics_split_draft_and_saved_leads(): void
    {
        [, $org] = $this->actingAsOrgMember();

        Lead::query()->create([
            'organization_id' => $org->id,
            'name' => 'Draft Lead',
            'stage' => 'new',
            'save_status' => 'draft',
        ]);

        $saved = Lead::query()->create([
            'organization_id' => $org->id,
            'name' => 'Saved Lead',
            'stage' => 'new',
            'save_status' => 'saved',
        ]);
        // In the marketing engine "in CRM" means saved to the native CRM.
        CrmLead::query()->create([
            'organization_id' => $org->id,
            'discovery_lead_id' => $saved->id,
            'name' => 'Saved Lead',
        ]);

        $this->withHeaders($this->orgHeaders($org))
            ->getJson('/api/v1/metrics')
            ->assertOk()
            ->assertJsonPath('data.leads_discovered', 1)
            ->assertJsonPath('data.leads_pending_review', 1)
            ->assertJsonPath('data.leads_in_crm', 1);
    }
}
