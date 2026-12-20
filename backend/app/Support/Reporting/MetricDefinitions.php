<?php

namespace App\Support\Reporting;

/**
 * Plain-English definitions of every Executive dashboard figure. They are
 * sent with the dashboard (data.definitions) for the info hints and written
 * into the CSV export, so both always describe the code that computes them
 * (ExecutiveDashboardService). Change them together with the formulas.
 *
 * Each entry: what (one line), how (how it is counted), note (comparison or
 * worked example).
 */
final class MetricDefinitions
{
    /** @return array<string, array{what: string, how: string, note: string}> */
    public static function all(): array
    {
        $prev = 'Compared with the same length of time just before.';

        return [
            'kpi.totalRevenue' => [
                'what' => 'Money received in the selected period.',
                'how' => 'Paid consultations, Funding Directory purchases and won deals, in British pounds (other currencies converted) and dated by when they started. Cancelled ones are left out.',
                'note' => $prev,
            ],
            'kpi.qualifiedLeads' => [
                'what' => 'New leads that are worth pursuing.',
                'how' => 'Leads that first contacted P23 in this period and have reached the Qualified stage or later (won included).',
                'note' => 'Leads are dated by their original website submission, not the date they were imported.',
            ],
            'kpi.conversionRate' => [
                'what' => 'How many new leads became customers.',
                'how' => 'Leads won ÷ all leads that first contacted P23 in this period.',
                'note' => 'Example: 5 won out of 50 leads = 10%. The change is the relative change of the rate.',
            ],
            'kpi.activeOpps' => [
                'what' => 'Live opportunities right now.',
                'how' => 'Leads that have reached Qualified or later and are not yet won or lost.',
                'note' => 'Compared with the number open at the end of the previous period.',
            ],
            'kpi.programmes' => [
                'what' => 'Paid programme purchases in the period.',
                'how' => 'Each paid programme engagement that started in the period, such as a paid strategy consultation.',
                'note' => $prev,
            ],
            'revenueFlow' => [
                'what' => 'Revenue over time for the period chosen on this card.',
                'how' => 'The period is split into 7 equal parts; each bar is the revenue received in that part. The bars add up to the total shown.',
                'note' => 'The change on a bar compares it with the same part of the previous period. 7D = one bar a day; 1Y = about 7 weeks a bar.',
            ],
            'engines' => [
                'what' => "Each business engine's share of revenue.",
                'how' => 'The percentage is the engine\'s revenue ÷ all revenue in the period. Active deals are open CRM leads tagged with that engine.',
                'note' => 'The arrow compares the engine\'s revenue with the previous period. Membership (NOEL54) is free, so it earns £0.',
            ],
            'hotLeads' => [
                'what' => 'Open leads showing the strongest buying intent.',
                'how' => 'Open leads flagged hot or scoring 40 or more. The score is the Smart Leads or Social Listening fit score when there is one; otherwise points for: flagged hot 40, budget given 15, high/urgent priority 10/15, qualified 15, repeat enquiry 10, activity in the last 7/30 days 10/5.',
                'note' => 'Hot = 80 or more, Warm = 60–79, Moderate = 40–59, Cold = under 40 (listed only when flagged hot). Highest score first; scroll the card or use See all for the rest.',
            ],
            'social' => [
                'what' => 'P23\'s social media at a glance: followers, views and engagement from the connected accounts, and the leads social brought.',
                'how' => 'Followers, views and engagement come from the accounts connected and counted in Settings → Social accounts, as each platform reports them; a platform that isn\'t connected shows "—". Leads from social are the period\'s leads whose website visit came from social media or who named a social platform as their source.',
                'note' => 'Open Analytics → Social for each platform\'s detail.',
            ],
            'leadSources' => [
                'what' => 'Where the period\'s new leads came from.',
                'how' => 'Each lead counts once. Referrals: answered "Referrals" on the website or added as a referral. Events: booked a seat at a P23 event. Partnerships: NOEL54 membership applications. Website: contact, consultation and Funding Directory forms. Others: WhatsApp, Smart Leads, manual entries and unknown.',
                'note' => 'Leads are dated by when they first contacted P23.',
            ],
            'funnel' => [
                'what' => 'How far the period\'s new leads have got.',
                'how' => 'Leads: first contacted P23 in the period. Engaged: had a two-way contact (call, email, WhatsApp, meeting) or moved past the first stage. Qualified: reached Qualified or later. Converted: won.',
                'note' => 'Each percentage is of all leads. A lead that skipped a stage still counts in it.',
            ],
            'activity' => [
                'what' => 'The latest things that happened in the period.',
                'how' => 'Lead: a new lead or a stage move. Opportunity: a lead reached Qualified, or Smart Leads / Social Listening found one. Deal: a B2B or Membership deal won. Programme: a paid programme bought.',
                'note' => 'Newest first. Staff see their own leads and customers.',
            ],
            'breakdown.regions' => [
                'what' => 'Where the period\'s revenue came from.',
                'how' => 'Revenue grouped by the customer\'s country. "Unknown" means the customer has no country recorded.',
                'note' => 'Growth compares each region with the same dates a year earlier. Regions add up to Total Revenue.',
            ],
            'forecast.projection' => [
                'what' => 'Expected revenue in the next 90 days.',
                'how' => 'Average daily revenue of the last 12 months × 90, plus the budgets of open qualified leads × the win rate. The daily average leaves out first deals won from CRM leads, because the pipeline part already forecasts new deals.',
                'note' => 'Win rate = qualified leads won ÷ those won or lost in the last 12 months; leads still open are not counted. A formula, not a promise: it assumes the coming months look like the last year.',
            ],
            'forecast.growth' => [
                'what' => 'How fast revenue is moving.',
                'how' => 'Revenue in the last 12 months compared with the 12 months before.',
                'note' => 'Shows 100% when the earlier 12 months had no revenue.',
            ],
            'forecast.coverage' => [
                'what' => 'How much open pipeline backs the forecast.',
                'how' => 'Budgets of open qualified leads ÷ the 90-day projection.',
                'note' => 'Example: 2.4x means the pipeline is 2.4 times the projection.',
            ],
            'forecast.months' => [
                'what' => 'The next three months, one by one.',
                'how' => 'Each month = the monthly run rate (without first deals won from leads) plus a third of the weighted pipeline. The band is ± how much that monthly revenue has varied over the last year.',
                'note' => 'Confidence rises with the number of paid transactions behind it (full at 60) and drops 5 points per month ahead.',
            ],
        ];
    }
}
