<?php

namespace App\Support\Reporting;

use App\Services\Crm\CrmAutomationService;
use App\Services\Crm\CrmLeadService;

/**
 * Plain-English definitions of the CRM Pipeline page figures, sent with the
 * leads analytics (data.definitions) for the ⓘ hints. They describe the code
 * that computes them (CrmLeadService::leadsAnalytics, leadsTrend, board and
 * serialize) and quote the current settings, so change them together.
 */
final class CrmMetricDefinitions
{
    /** @return array<string, array{what: string, how: string, note: string}> */
    public static function all(): array
    {
        $settings = app(CrmAutomationService::class)->settings();
        $inactive = (int) ($settings['inactivity_threshold_days'] ?? 7);
        $hot = CrmLeadService::hotScore();
        $arrived = 'Leads are dated by when they first contacted P23 (their original website submission), not the date they were imported.';

        return [
            'crm.totalLeads' => [
                'what' => 'How many leads are in the pipeline you are looking at.',
                'how' => 'Every lead in the selected pipeline that matches the search and filters, in every stage (won and lost included).',
                'note' => 'Staff see only the leads they added or are assigned to.',
            ],
            'crm.weekGrowth' => [
                'what' => 'Whether new leads are coming in faster or slower than last week.',
                'how' => 'New leads since Monday compared with the same part of last week (Monday up to the same day and time). The ring fills with the size of the change, up to 100%.',
                'note' => "If last week had none and this week has some, it shows 100%. {$arrived}",
            ],
            'crm.trend' => [
                'what' => 'New leads per day.',
                'how' => 'Leads that arrived each day of the chosen week or month, using the same pipeline and filters as the board. Use the arrows or the date picker to look back.',
                'note' => $arrived,
            ],
            'crm.team' => [
                'what' => 'Leads your team added themselves.',
                'how' => 'Leads created by a team member (added by hand or imported), not those that arrived automatically from the website or other sources. "Top" is the member who added the most.',
                'note' => 'Uses the same pipeline and filters as the board.',
            ],
            'crm.stage' => [
                'what' => 'The leads in this stage.',
                'how' => 'The badge counts the leads in the stage. The £ figure adds up their stated budgets, converted to pounds; leads with no budget add nothing.',
                'note' => "On each card: \"d in stage\" is the days since the lead entered this stage. Hot = fit score of {$hot} or more (Settings → Business rules → Hot leads), or a hot trigger from CRM → Automation (repeated enquiry, meeting or quote requested). Inactive = no activity for more than {$inactive} days and not yet won or lost (set in CRM → Automation).",
            ],
        ];
    }
}
