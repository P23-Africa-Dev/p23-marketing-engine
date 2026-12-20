<?php

namespace App\Services\Reporting;

use App\Models\Customers\CustomerEngagement;

/**
 * Revenue a CRM lead produced: every engagement that is not cancelled, of
 * the customer the lead became, in GBP. Shared by Campaigns and Insights.
 */
class LeadRevenue
{
    /**
     * @param  list<int>  $leadIds
     * @return array<int, float> revenue in GBP by lead id
     */
    public function byLead(array $leadIds): array
    {
        $out = [];
        foreach (array_chunk($leadIds, 500) as $chunk) {
            CustomerEngagement::query()->notCancelled()->whereIn('crm_lead_id', $chunk)
                ->get(['id', 'crm_lead_id', 'value', 'currency', 'value_usd'])
                ->each(function (CustomerEngagement $e) use (&$out) {
                    $out[$e->crm_lead_id] = ($out[$e->crm_lead_id] ?? 0.0) + $e->gbp();
                });
        }

        return $out;
    }
}
