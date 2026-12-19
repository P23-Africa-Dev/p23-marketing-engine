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

    /**
     * CRM Analytics page (CrmAutomationService::analytics), keyed by figure.
     *
     * @return array<string, array{what: string, how: string, note: string}>
     */
    public static function analytics(): array
    {
        $settings = app(CrmAutomationService::class)->settings();
        $inactive = (int) ($settings['inactivity_threshold_days'] ?? 7);
        $period = 'Leads created in the CRM in the selected period, with the source, stage and rep filters at the top.';
        $prev = 'The % compares with the same number of days just before.';
        $click = 'Click it to open these leads in the CRM.';

        $kpi = fn (string $what, string $how) => ['what' => $what, 'how' => $how.' '.$period, 'note' => $prev.' '.$click];

        return [
            'crmAnalytics.kpi.total' => $kpi('All new leads in the period.', 'Every lead, in every stage (won and lost included).'),
            'crmAnalytics.kpi.new' => $kpi('Leads still in the New stage.', 'Leads whose current stage is New.'),
            'crmAnalytics.kpi.contacted' => $kpi('Leads still in the Contacted stage.', 'Leads whose current stage is Contacted.'),
            'crmAnalytics.kpi.qualified' => $kpi('Leads still in the Qualified stage.', 'Leads whose current stage is Qualified (not those that moved past it).'),
            'crmAnalytics.kpi.converted' => $kpi('Leads that became customers.', 'Leads in a won stage.'),
            'crmAnalytics.kpi.lost' => $kpi('Leads marked lost.', 'Leads in a lost stage.'),
            'crmAnalytics.funnel' => [
                'what' => 'How far the period\'s leads have got through the stages.',
                'how' => 'A lead counts for every stage up to the one it is in now, so a Qualified lead also counts for New and Contacted. Lost leads are left out. The % is of all the period\'s leads.',
                'note' => $period.' Click a bar to open the leads that reached that stage.',
            ],
            'crmAnalytics.distribution' => [
                'what' => 'Which stage the period\'s leads are in right now.',
                'how' => 'Each lead counts once, in its current stage (won and lost included).',
                'note' => $period.' Click a stage to open its leads.',
            ],
            'crmAnalytics.sources' => [
                'what' => 'Where the period\'s leads came from, and how many became customers.',
                'how' => 'Volume = leads from each source (the same sources as the lead filter). Converted = those in a won stage.',
                'note' => $period.' Click a bar to open that source\'s leads.',
            ],
            'crmAnalytics.automation.reminders' => [
                'what' => 'Follow-up reminders created in the period.',
                'how' => 'Reminders on the leads you can see, created in the period: done = completed, overdue = not done and past their due time.',
                'note' => '',
            ],
            'crmAnalytics.automation.completion' => [
                'what' => 'Share of the period\'s reminders that were done.',
                'how' => 'Completed reminders ÷ reminders created in the period. Pending = not done yet.',
                'note' => '',
            ],
            'crmAnalytics.automation.hot' => [
                'what' => 'The period\'s leads flagged hot.',
                'how' => 'Leads created in the period that carry the hot flag (set by a hot trigger such as a repeat enquiry, a meeting or a quote request).',
                'note' => '',
            ],
            'crmAnalytics.automation.inactive' => [
                'what' => 'Open leads that have gone quiet.',
                'how' => "Leads not yet won or lost with no activity for more than {$inactive} days, whenever they were created (not only this period).",
                'note' => 'The number of days is set in CRM → Automation.',
            ],
            'crmAnalytics.automation.recovered' => [
                'what' => 'Lost leads brought back.',
                'how' => 'Leads whose recovery (the 30–60 day re-engagement queue) was marked recovered in the period.',
                'note' => '',
            ],
            'crmAnalytics.reps' => [
                'what' => 'How each rep is doing with the period\'s leads.',
                'how' => 'Assigned = the period\'s leads assigned to the rep. Completed follow-ups / overdue tasks = the rep\'s reminders created in the period that are done / not done and past due. Conversions = their assigned leads in a won stage (and % of assigned). Lost = their assigned leads in a lost stage.',
                'note' => $period.' Click a rep to open their leads.',
            ],
        ];
    }
}
