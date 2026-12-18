<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Business engines
    |--------------------------------------------------------------------------
    |
    | P23 Africa's three revenue engines. billing_type and term_months are the
    | defaults for a new engagement in that engine (Membership renews yearly).
    |
    */

    'engines' => [
        'b2b_market_entry' => [
            'label' => 'B2B Market Entry',
            'color' => '#6366f1',
            'billing_type' => 'one_off',
            'term_months' => null,
            'keywords' => ['b2b', 'market entry', 'expansion', 'advisory'],
        ],
        'membership' => [
            'label' => 'Membership',
            'color' => '#c084fc',
            'billing_type' => 'term',
            'term_months' => 12,
            'keywords' => ['member', 'noel', 'brn', 'network'],
        ],
        'paid_programmes' => [
            'label' => 'Paid Programmes',
            'color' => '#34d399',
            'billing_type' => 'one_off',
            'term_months' => null,
            'keywords' => ['programme', 'program', 'cohort', 'consult', 'course', 'training'],
        ],
    ],

    // Used when neither the deal nor its pipeline names an engine.
    'default_engine' => 'b2b_market_entry',

    /*
    |--------------------------------------------------------------------------
    | Currency
    |--------------------------------------------------------------------------
    |
    | Lifetime value and KPIs are reported in USD. Legacy website money is GBP
    | (consultations) and USD (Funding Directory). Approximate rates; update
    | as needed.
    |
    */

    'fx_to_usd' => [
        'USD' => 1.0,
        'GBP' => (float) env('CUSTOMERS_FX_GBP', 1.27),
        'EUR' => (float) env('CUSTOMERS_FX_EUR', 1.08),
        'NGN' => (float) env('CUSTOMERS_FX_NGN', 0.00065),
        'KES' => 0.0077,
        'GHS' => 0.066,
        'ZAR' => 0.054,
        'CAD' => 0.73,
        'AUD' => 0.65,
    ],

    /*
    |--------------------------------------------------------------------------
    | Health and status thresholds
    |--------------------------------------------------------------------------
    */

    'health' => [
        // Below this a customer is "At risk" (matches Email Automation's customer_health_drop trigger).
        'at_risk_below' => 65,
        // A term engagement ending within this many days makes the customer "Renewal due".
        'renewal_window_days' => 45,
        // New customers are "Onboarding" for this many days.
        'onboarding_days' => 30,
        // Term engagements stay live this long after ending (renewal grace).
        'term_grace_days' => 30,
        // One-off buyers stay live this long after the purchase or their last activity.
        'one_off_live_days' => 180,
        // Days without activity that fire the inactivity automation event.
        'inactivity_days' => 21,
    ],

    /*
    |--------------------------------------------------------------------------
    | Membership tier prices (USD per term)
    |--------------------------------------------------------------------------
    |
    | NOEL54 billing happens on noel54.com, so approved BRN members get a
    | configured value instead of an observed payment.
    |
    */

    'membership_tiers' => [
        'silver' => (float) env('CUSTOMERS_TIER_SILVER_USD', 0),
        'gold' => (float) env('CUSTOMERS_TIER_GOLD_USD', 0),
        'platinum' => (float) env('CUSTOMERS_TIER_PLATINUM_USD', 0),
    ],

    /*
    |--------------------------------------------------------------------------
    | Legacy website intake
    |--------------------------------------------------------------------------
    */

    'intake' => [
        'enabled' => (bool) env('CUSTOMERS_LEGACY_INTAKE_ENABLED', true),
        // Legacy resources the intake processes; remove one to switch it off.
        'resources' => array_values(array_filter(array_map('trim', explode(',', (string) env(
            'CUSTOMERS_LEGACY_INTAKE_RESOURCES',
            'contact_submissions,quiz_submissions,quiz_drafts,contact_drafts,consultation_applications,consultation_payments,scheduled_sessions,brn_submissions,ultimate_funding_downloads,seats,event_feedback,playbook_downloads,sales_book_downloads',
        ))))),
        // An unfinished assessment or contact form with an email becomes a CRM
        // lead once nobody has touched it for this many hours (and no finished
        // form with that email arrived).
        'draft_abandon_hours' => (int) env('CUSTOMERS_DRAFT_ABANDON_HOURS', 24),
        // Readiness assessment tier → lead priority / hot flag. Tiers in
        // neither list get medium priority, except tier1 (low).
        'assessment_high_tiers' => ['tier3', 'tier4'],
        'assessment_hot_tiers' => ['tier4'],
        // $50 Funding Directory buyers become CRM leads, not customers, unless enabled.
        'funding_directory_creates_customer' => (bool) env('CUSTOMERS_FUNDING_DIRECTORY_CREATES_CUSTOMER', false),
        // Contact form budget routing (GBP), mirroring the old site's config/contact.php.
        'budget_routes' => [
            'discovery_above' => 2500,
            'consultation_from' => 1500,
        ],
        // New website leads go to these roles in turn (the person whose last
        // website lead is oldest gets the next one). Falls back to the next
        // role when nobody active holds the first.
        'assign_roles' => array_values(array_filter(array_map('trim', explode(',', (string) env(
            'CUSTOMERS_INTAKE_ASSIGN_ROLES',
            'staff,supervisor,admin',
        ))))),
        // Email the assigned rep when a website lead arrives.
        'notify_assignee' => (bool) env('CUSTOMERS_INTAKE_NOTIFY_ASSIGNEE', true),
    ],

    /*
    |--------------------------------------------------------------------------
    | Automation fallback
    |--------------------------------------------------------------------------
    |
    | Until Email Automation consumes the automation_events outbox, these
    | event types create a CRM reminder for the account owner. Remove a type
    | from the list once an Email Automation workflow handles it.
    |
    */

    'automation' => [
        'fallback_reminders' => (bool) env('CUSTOMERS_FALLBACK_REMINDERS', true),
        'fallback_types' => [
            'customer.status_changed',
            'customer.health_dropped',
            'customer.inactive',
            'engagement.renewal_window',
        ],
    ],

    // Personal mailbox domains: never used to match a company.
    'free_email_domains' => [
        'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.co.uk', 'hotmail.com', 'hotmail.co.uk', 'outlook.com',
        'live.com', 'msn.com', 'icloud.com', 'me.com', 'aol.com', 'proton.me', 'protonmail.com', 'ymail.com',
        'mail.com', 'gmx.com', 'yandex.com', 'zoho.com',
    ],

];
