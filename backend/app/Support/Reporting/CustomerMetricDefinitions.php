<?php

namespace App\Support\Reporting;

use App\Support\CustomerEngines;

/**
 * Plain-English definitions of the Customers page figures, sent with the
 * overview (data.definitions) for the ⓘ hints. They describe the code that
 * computes them (CustomerMetricsService, CustomerHealthService,
 * CustomerService) and quote the current Settings → Business rules values,
 * so change them together with the formulas.
 */
final class CustomerMetricDefinitions
{
    /** @return array<string, array{what: string, how: string, note: string}> */
    public static function all(int $periodDays = 30, bool $scoped = false): array
    {
        $h = (array) config('customers.health');
        $atRisk = (int) ($h['at_risk_below'] ?? 65);
        $renewal = (int) ($h['renewal_window_days'] ?? 45);
        $grace = (int) ($h['term_grace_days'] ?? 30);
        $oneOff = (int) ($h['one_off_live_days'] ?? 180);
        $onboarding = (int) ($h['onboarding_days'] ?? 30);
        $engines = implode(', ', array_map(fn ($e) => $e['label'], CustomerEngines::all()));
        $mine = $scoped ? ' You see the customers you own.' : '';
        $rules = 'Thresholds are set in Settings → Business rules → Customer health.';

        return [
            'customers.total' => [
                'what' => 'Customers P23 has now.'.$mine,
                'how' => 'Every customer except churned ones. A lead becomes a customer when a deal is won in the CRM or a paid website purchase arrives.',
                'note' => "The change compares with the number {$periodDays} days ago. \"Converted\" counts customers who became customers in the last {$periodDays} days.",
            ],
            'customers.engines' => [
                'what' => 'How many customers each business engine has.',
                'how' => "A customer is counted under every engine ({$engines}) where they have a live (not cancelled) deal, so the engines can add up to more than the total.",
                'note' => 'Click an engine to filter the list.',
            ],
            'customers.active' => [
                'what' => 'Customers in good standing.',
                'how' => 'Onboarding, Active and Renewal due customers. At-risk and churned customers are not counted.',
                'note' => "The share is of all current customers. The change compares with the daily snapshot from {$periodDays} days ago (not shown to staff, whose list is their own).",
            ],
            'customers.avgLtv' => [
                'what' => 'What an average customer has bought from P23 so far.',
                'how' => 'Mean lifetime value of current (non-churned) customers. Lifetime value = the sum of their live deals; cancelled deals are left out. Shown in pounds, converted from other currencies.',
                'note' => "The change compares with the daily snapshot from {$periodDays} days ago.",
            ],
            'customers.churn' => [
                'what' => 'How many customers P23 lost.',
                'how' => "Customers who churned in the last {$periodDays} days ÷ customers P23 had {$periodDays} days ago.",
                'note' => "Lower is better. The change is in percentage points against the {$periodDays} days before. A customer churns when nothing is live any more: memberships end more than {$grace} days ago, and no one-off purchase or activity in {$oneOff} days.",
            ],
            'customers.atRisk' => [
                'what' => 'Customers whose health has dropped.',
                'how' => "Health score below {$atRisk} (and no renewal currently due, which takes priority).",
                'note' => "Click to list them. {$rules}",
            ],
            'customers.renewalDue' => [
                'what' => 'Customers with a membership or other term to renew.',
                'how' => "A term ending within the next {$renewal} days, or ended in the last {$grace} days, with no renewal recorded yet.",
                'note' => "Click to list them. {$rules}",
            ],
            'customers.col.ltv' => [
                'what' => 'Everything this customer has bought from P23.',
                'how' => 'The sum of their live deals and purchases, in pounds. Cancelled deals are left out.',
                'note' => '',
            ],
            'customers.col.health' => self::health($atRisk),
            'customers.col.status' => [
                'what' => 'Where the customer stands, worked out daily.',
                'how' => "Checked in this order: Churned (nothing live), Renewal due (term ends within {$renewal} days), At risk (health below {$atRisk}), Onboarding (first {$onboarding} days, or onboarding steps still open), otherwise Active.",
                'note' => $rules,
            ],
            'customers.col.lastActivity' => [
                'what' => 'The most recent contact with this customer.',
                'how' => 'The latest activity recorded on the customer (calls, meetings, notes, deals, purchases, feedback); automatic status changes don\'t count.',
                'note' => 'Long gaps lower the health score.',
            ],
            'customers.accountLtv' => [
                'what' => 'Everything this customer has bought from P23.',
                'how' => 'The sum of their live deals and purchases, in pounds. Cancelled deals are left out.',
                'note' => 'The line below adds up the deals that started in the last 90 days.',
            ],
            'customers.dealsWon' => [
                'what' => 'Deals and purchases this customer has made.',
                'how' => 'Every deal or paid purchase recorded for the customer, except cancelled ones.',
                'note' => '',
            ],
            'customers.openOpps' => [
                'what' => 'Open sales opportunities with this customer.',
                'how' => 'CRM leads linked to this customer that are not yet won or lost.',
                'note' => 'An open opportunity adds to the health score (Momentum).',
            ],
            'customers.health' => self::health($atRisk),
            'customers.activeEngines' => [
                'what' => 'The business engines this customer currently buys from.',
                'how' => 'Engines with a live (not cancelled) deal. Owning more engines raises the health score.',
                'note' => '',
            ],
            'customers.timeline' => [
                'what' => 'The latest things that happened with this customer.',
                'how' => 'Deals, status changes, activities and emails, newest first.',
                'note' => '',
            ],
            'customers.contacts' => [
                'what' => 'People to talk to at this customer.',
                'how' => 'People linked to the customer, with their role and email.',
                'note' => '',
            ],
        ];
    }

    /** @return array{what: string, how: string, note: string} */
    private static function health(int $atRisk): array
    {
        return [
            'what' => 'How healthy the relationship is, out of 100.',
            'how' => 'Recent contact (up to 30) + contract & renewal (25) + engines owned (15) + momentum: a purchase in 90 days or an open opportunity (15) + engagement: touchpoints in 90 days (15). Poor event feedback takes 10 off.',
            'note' => "Green from 70, amber from 50. Below {$atRisk} the customer is At risk. Point at a customer's health in its panel for their breakdown.",
        ];
    }
}
