<?php

namespace App\Support\Reporting;

use App\Services\Insights\AnomalyDetector;
use App\Services\Insights\InsightsService;
use App\Services\Insights\SpeedToLead;

/**
 * Plain-English definitions of every Insights figure, sent with the page for
 * its ⓘ hints. Change them with the services they describe.
 *
 * @see InsightsService
 * @see AnomalyDetector
 * @see SpeedToLead
 */
final class InsightMetricDefinitions
{
    /** @return array<string, array{what: string, how: string, note: string}> */
    public static function all(): array
    {
        $cohort = 'Counts the leads that first contacted P23 in the period. Recent leads have had less time to qualify and win, so a short period looks worse than a long one.';

        return [
            'insights.anomalies' => [
                'what' => 'Days when a metric moved well outside its normal range: website visits (by source and country), new leads (by source), the share of website forms left unfinished, engagement on each social account, and leads answered after the response-time target.',
                'how' => 'Each day is compared with the same metric over the previous '.config('insights.anomaly.baseline_days').' days. Normal is the middle value of those days; a day is flagged when it is '.config('insights.anomaly.threshold').' or more typical day-to-day swings away from normal.',
                'note' => 'Checked every morning for the day before (UTC). Unfinished forms and late answers are judged a day or more later, once the abandon delay or the target has passed, and are listed on the day the forms were started or the leads arrived. Small numbers (under '.config('insights.anomaly.min_count').' a day) are not flagged. Settings → Insights.',
            ],
            'insights.speed_to_lead' => [
                'what' => 'How long new leads wait for the team\'s first response.',
                'how' => 'From when the lead is in the CRM to the first call, email, WhatsApp or meeting by a team member. Sequence emails and automatic WhatsApp greetings do not count.',
                'note' => 'Clock hours, nights and weekends included. Target: '.config('insights.speed_to_lead.sla_hours').' hours (Settings → Insights).',
            ],
            'insights.within_target' => [
                'what' => 'The share of leads answered within the response-time target.',
                'how' => 'Leads answered within the target ÷ leads whose target has passed (answered or not).',
                'note' => 'Leads that arrived less than the target ago are left out until they are answered or the target passes.',
            ],
            'insights.overdue' => [
                'what' => 'Open leads from the last 30 days still waiting for a first response past the target.',
                'how' => 'Not won, not lost, and no call, email, WhatsApp or meeting by a team member yet.',
                'note' => 'Hot leads past the target also alert their owner (Settings → Insights).',
            ],
            'insights.velocity' => [
                'what' => 'How leads move from first contact to won.',
                'how' => 'The share of leads reaching each stage, and the middle number of days each step took, for leads that reached it.',
                'note' => $cohort,
            ],
            'insights.stalled' => [
                'what' => 'Open leads that have not changed stage for a long time.',
                'how' => 'Not won or lost, and in the same stage for '.config('insights.velocity.stalled_days').' days or more (Settings → Insights).',
                'note' => 'All open leads you can see, whenever they arrived.',
            ],
            'insights.source_quality' => [
                'what' => 'Which lead sources bring leads that buy, not just the most leads.',
                'how' => 'Per Lead Source Split slice: leads, the share that qualified and was won, and the revenue those customers produced ÷ leads.',
                'note' => $cohort,
            ],
            'insights.website_channels' => [
                'what' => 'Website leads by the traffic source of the visit that sent the form.',
                'how' => 'The same quality figures, for website leads only, by last-touch traffic source.',
                'note' => '"Not matched to a visit" are website leads the visit matcher could not tie to a session.',
            ],
            'insights.demand' => [
                'what' => 'Where interest in P23 comes from, and where it is growing.',
                'how' => 'Website visits by country against the previous period of the same length, with leads, ebook downloads, consultation applications, wins and revenue from each country.',
                'note' => 'A lead\'s country is its website visit\'s country, else its location. Downloads and consultations take the country of the lead they became. Revenue uses the customer\'s country. "Rising" = visits up '.config('insights.demand.rising_percent').'% or more with at least '.config('insights.demand.min_sessions').' visits.',
            ],
            'insights.content' => [
                'what' => 'Which website pages turn visits into leads and revenue.',
                'how' => 'Visits that landed on the page, website leads whose credited visit landed there, and what those leads became.',
                'note' => 'Pages with many landings and no leads are listed as missed opportunities.',
            ],
            'insights.guides' => [
                'what' => 'Which ebooks bring leads that buy.',
                'how' => 'Downloads in the period, and the leads those downloads became: how many qualified, were won, and the revenue they produced.',
                'note' => 'A download counts once it is linked to a CRM lead; the same person can download more than one ebook.',
            ],
            'insights.events' => [
                'what' => 'Which events bring leads that buy.',
                'how' => 'Seats booked in the period for each event, and the leads those bookings became.',
                'note' => 'The 10 events with the most revenue, then leads.',
            ],
            'insights.social_posts' => [
                'what' => 'Which social posts bring visits, leads and revenue.',
                'how' => 'Visits and leads of the period that came through the post\'s tracked link: the same utm_campaign, and the same utm_content when the link has one.',
                'note' => 'Only posts with a tracked link, published up to 90 days before the period. A campaign tag several posts share without utm_content cannot be credited to one post, so those posts are left out.',
            ],
        ];
    }
}
