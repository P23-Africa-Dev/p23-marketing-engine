<?php

/*
|--------------------------------------------------------------------------
| Reporting (Executive dashboard and, later, /analytics)
|--------------------------------------------------------------------------
|
| Every figure on the dashboard is computed from these rules. The wording
| users see in the info hints lives in the frontend's
| lib/dashboard/metric-definitions.ts and must describe the same rules.
|
*/

return [

    // Seconds a computed dashboard is reused for the same user and period.
    'cache_seconds' => (int) env('REPORTING_CACHE_SECONDS', 60),

    // Reports page: scheduled reports go out at their hour in this time zone,
    // and generated files are kept this many days (Settings → Reports).
    'schedule_timezone' => env('REPORTS_TIMEZONE', 'Africa/Lagos'),
    'report_history_days' => 90,

    /*
    | Lead Source Split: the five slices, in display order, and how a lead is
    | placed in one. The first matching rule wins; anything else is "others".
    */
    'sources' => [
        'website' => ['label' => 'Website', 'color' => '#a855f7'],
        'referrals' => ['label' => 'Referrals', 'color' => '#2dd4bf'],
        'events' => ['label' => 'Events', 'color' => '#a3e635'],
        'partnerships' => ['label' => 'Partnerships', 'color' => '#fbbf24'],
        'others' => ['label' => 'Others', 'color' => '#f87171'],
    ],

    'attribution' => [
        // The website contact form's "How did you hear about us?" answer.
        'referral_answers' => ['referrals', 'referral'],
        'referral_sources' => ['referral', 'referrals'],
        'event_capture_methods' => ['event_seat'],
        'event_sources' => ['event', 'events'],
        'partnership_capture_methods' => ['brn_form'],
        'partnership_sources' => ['noel54', 'partner', 'partners', 'partnership'],
        'website_capture_methods' => ['website_form', 'quiz_form', 'website_form_draft', 'consultation_form', 'website_purchase'],
        'website_sources' => ['website', 'funding_directory'],
    ],

    /*
    | Hot leads. A lead's own score (Smart Leads / Social Listening fit) is used
    | when set; otherwise the intent score below is built from facts on the lead.
    */
    'hot_leads' => [
        // Up to this many are sent; the card scrolls, and "See all" lists the same set.
        'limit' => 50,
        // A fit score (Smart Leads / Social Listening) from this flags the lead hot.
        'flag_score' => 80,
        'min_score' => 40,
        'temperatures' => ['Hot' => 80, 'Warm' => 60, 'Moderate' => 40],
        'intent_points' => [
            'flagged_hot' => 40,          // the CRM flagged the lead hot (budget rule, reply, etc.)
            'budget_stated' => 15,        // a budget was given
            'priority_high' => 10,        // priority high
            'priority_urgent' => 15,      // priority urgent (instead of high)
            'qualified' => 15,            // reached the Qualified stage or later
            'repeat_enquiry' => 10,       // more than one website enquiry
            'recent_7_days' => 10,        // activity in the last 7 days
            'recent_30_days' => 5,        // activity in the last 30 days (instead of 7)
        ],
    ],

    /*
    | Recent Activity: how many items the card shows.
    */
    'activity_limit' => 4,

    /*
    | Revenue forecast (transparent formula, see ExecutiveDashboardService::forecast).
    */
    'forecast' => [
        'version' => '2026-12-20.1',
        'history_months' => 12,
        // Paid transactions in the history window needed for full confidence.
        'full_confidence_transactions' => 60,
    ],

    /*
    | Revenue by region: a customer's country (name or ISO code) → region.
    | Countries not listed are reported as "Other", a missing country as "Unknown".
    */
    'regions' => [
        'West Africa' => ['NG' => 'Nigeria', 'GH' => 'Ghana', 'CI' => "Côte d'Ivoire", 'SN' => 'Senegal', 'SL' => 'Sierra Leone', 'LR' => 'Liberia', 'GM' => 'Gambia', 'TG' => 'Togo', 'BJ' => 'Benin', 'BF' => 'Burkina Faso', 'ML' => 'Mali', 'NE' => 'Niger', 'GN' => 'Guinea', 'GW' => 'Guinea-Bissau', 'CV' => 'Cabo Verde', 'MR' => 'Mauritania'],
        'East Africa' => ['KE' => 'Kenya', 'RW' => 'Rwanda', 'UG' => 'Uganda', 'TZ' => 'Tanzania', 'ET' => 'Ethiopia', 'SO' => 'Somalia', 'SS' => 'South Sudan', 'BI' => 'Burundi', 'DJ' => 'Djibouti', 'ER' => 'Eritrea', 'MG' => 'Madagascar', 'MU' => 'Mauritius', 'SC' => 'Seychelles', 'KM' => 'Comoros'],
        'Southern Africa' => ['ZA' => 'South Africa', 'ZM' => 'Zambia', 'ZW' => 'Zimbabwe', 'BW' => 'Botswana', 'NA' => 'Namibia', 'MZ' => 'Mozambique', 'MW' => 'Malawi', 'LS' => 'Lesotho', 'SZ' => 'Eswatini', 'AO' => 'Angola'],
        'Central Africa' => ['CM' => 'Cameroon', 'CD' => 'DR Congo', 'CG' => 'Congo', 'GA' => 'Gabon', 'GQ' => 'Equatorial Guinea', 'CF' => 'Central African Republic', 'TD' => 'Chad', 'ST' => 'São Tomé and Príncipe'],
        'North Africa' => ['EG' => 'Egypt', 'MA' => 'Morocco', 'DZ' => 'Algeria', 'TN' => 'Tunisia', 'LY' => 'Libya', 'SD' => 'Sudan'],
        'Europe' => ['GB' => 'United Kingdom', 'IE' => 'Ireland', 'FR' => 'France', 'DE' => 'Germany', 'NL' => 'Netherlands', 'BE' => 'Belgium', 'ES' => 'Spain', 'PT' => 'Portugal', 'IT' => 'Italy', 'CH' => 'Switzerland', 'SE' => 'Sweden', 'NO' => 'Norway', 'DK' => 'Denmark', 'FI' => 'Finland', 'PL' => 'Poland', 'AT' => 'Austria'],
        'North America' => ['US' => 'United States', 'CA' => 'Canada', 'MX' => 'Mexico'],
        'Middle East' => ['AE' => 'United Arab Emirates', 'SA' => 'Saudi Arabia', 'QA' => 'Qatar', 'KW' => 'Kuwait', 'BH' => 'Bahrain', 'OM' => 'Oman', 'IL' => 'Israel', 'JO' => 'Jordan', 'LB' => 'Lebanon', 'TR' => 'Turkey'],
        'Asia Pacific' => ['CN' => 'China', 'IN' => 'India', 'JP' => 'Japan', 'SG' => 'Singapore', 'HK' => 'Hong Kong', 'MY' => 'Malaysia', 'AU' => 'Australia', 'NZ' => 'New Zealand', 'ID' => 'Indonesia', 'PH' => 'Philippines', 'KR' => 'South Korea', 'PK' => 'Pakistan', 'BD' => 'Bangladesh'],
    ],

    // Extra spellings seen in website forms.
    'country_aliases' => [
        'uk' => 'GB', 'england' => 'GB', 'scotland' => 'GB', 'wales' => 'GB', 'great britain' => 'GB',
        'usa' => 'US', 'united states of america' => 'US', 'america' => 'US',
        'uae' => 'AE', 'dubai' => 'AE', 'ivory coast' => 'CI', "cote d'ivoire" => 'CI',
        'drc' => 'CD', 'democratic republic of the congo' => 'CD', 'swaziland' => 'SZ',
    ],

];
