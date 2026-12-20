<?php

namespace App\Support\Reporting;

use App\Services\Campaigns\CampaignReportService;

/**
 * Plain-English definitions of every Campaigns figure, sent with the page for
 * its ⓘ hints and written into the CSV. Change them with CampaignReportService.
 *
 * @see CampaignReportService
 */
final class CampaignMetricDefinitions
{
    /** @return array<string, array{what: string, how: string, note: string}> */
    public static function all(): array
    {
        $touch = 'Last touch credits the visit that sent the form; first touch credits the same visitor\'s earliest visit (Settings → Website analytics → First touch looks back).';

        return [
            'campaign.sessions' => [
                'what' => 'Website visits that arrived through the campaign\'s tracked links.',
                'how' => 'Sessions in the period whose landing link carried this utm_campaign (letter case ignored).',
                'note' => 'Bots are left out, as on the Analytics page.',
            ],
            'campaign.leads' => [
                'what' => 'Website leads credited to the campaign.',
                'how' => 'Leads that first contacted P23 in the period and whose credited visit carried this utm_campaign.',
                'note' => $touch,
            ],
            'campaign.qualified' => [
                'what' => 'Credited leads that are worth pursuing.',
                'how' => 'Credited leads that have reached Qualified or later (won included).',
                'note' => 'Counted from the lead\'s stage dates, so it does not drop when a lead moves on.',
            ],
            'campaign.won' => [
                'what' => 'Credited leads that became customers.',
                'how' => 'Credited leads with a conversion date.',
                'note' => 'Conversion rate = won ÷ credited leads.',
            ],
            'campaign.revenue' => [
                'what' => 'Money from customers the campaign brought in.',
                'how' => 'Every engagement (paid consultation, purchase, membership, won deal) of the credited leads, in British pounds, cancelled ones left out.',
                'note' => 'Includes engagements that started after the period, so recent campaigns grow into their revenue.',
            ],
            'campaign.spend' => [
                'what' => 'What the campaign has cost so far.',
                'how' => 'Entered by the team on the campaign. It is not split by period.',
                'note' => 'Use All time to compare spend with everything the campaign produced.',
            ],
            'campaign.cpl' => [
                'what' => 'Cost per lead.',
                'how' => 'Spend ÷ credited leads.',
                'note' => 'Blank when the campaign has no leads yet.',
            ],
            'campaign.roas' => [
                'what' => 'Return on ad spend.',
                'how' => 'Revenue ÷ spend. 3.0× means £3 of revenue for every £1 spent.',
                'note' => 'Blank when no spend is entered.',
            ],
            'campaign.untracked' => [
                'what' => 'Campaign tags seen in traffic that no campaign uses yet.',
                'how' => 'utm_campaign values on sessions or credited leads in the period that match no campaign.',
                'note' => 'Add one as a campaign to give it a budget and see its return.',
            ],
        ];
    }
}
