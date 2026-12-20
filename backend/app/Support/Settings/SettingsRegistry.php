<?php

namespace App\Support\Settings;

/**
 * Settings → Business rules: every rule P23 can tune, defined once.
 *
 * A field's `key` is the config path it overrides (its default is that config
 * value, so nothing changes until someone saves). Optional:
 *  - `paths`: '{key}' template when one field spans several config paths
 *    (for example each platform's referrer hosts);
 *  - `transform` 'wildcard_regex': the field edits page patterns such as
 *    "Market_Entry*", the config holds the equivalent regex;
 *  - `org_column`: stored on the organisation row instead (monthly limits).
 *
 * `hint` is what the ⓘ shows: what the rule is and what changing it does.
 * Groups list the background recalculation a save needs (`recalc`).
 *
 * Adding a rule: add a field here and read it with config() as before.
 */
class SettingsRegistry
{
    /** Background recalculations a group can queue (see RecalculateAfterSettingsChange). */
    public const RECALC_LABELS = [
        'analytics_sessions' => 'Rebuilding website sessions and lead matches',
        'hot_flags' => 'Re-flagging hot leads',
        'customer_health' => 'Recomputing customer health and status',
    ];

    /** @return array<int, array<string, mixed>> */
    public static function groups(): array
    {
        $roles = [
            ['value' => 'staff', 'label' => 'Staff'],
            ['value' => 'supervisor', 'label' => 'Supervisor'],
            ['value' => 'admin', 'label' => 'Admin'],
        ];
        $engineOptions = collect((array) config('customers.engines'))
            ->map(fn (array $e, string $k) => ['value' => $k, 'label' => (string) ($e['label'] ?? $k)])->values()->all();
        $engineKeys = collect($engineOptions)->map(fn (array $o) => ['key' => $o['value'], 'label' => $o['label']])->all();
        $platformKeys = collect((array) config('analytics.platforms'))
            ->map(fn (array $p, string $k) => ['key' => $k, 'label' => (string) $p['label']])->values()->all();

        return [
            [
                'id' => 'hot_leads',
                'title' => 'Hot leads & scoring',
                'description' => 'When a lead counts as hot, and how the dashboard ranks hot leads.',
                'icon' => 'flame',
                'recalc' => ['hot_flags'],
                'fields' => [
                    [
                        'key' => 'reporting.hot_leads.flag_score', 'type' => 'int', 'min' => 1, 'max' => 100, 'unit' => 'points',
                        'label' => 'Fit score that makes a lead hot',
                        'hint' => ['what' => 'A lead whose fit score (Smart Leads / Social Listening) reaches this is flagged Hot as soon as it lands.',
                            'how' => 'Lowering it flags more leads hot and puts them on the board\'s Hot filter. Saving re-checks every lead; leads already hot stay hot.'],
                    ],
                    [
                        'key' => 'reporting.hot_leads.temperatures', 'type' => 'number_map', 'min' => 0, 'max' => 100, 'unit' => 'points',
                        'keys' => [['key' => 'Hot', 'label' => 'Hot from'], ['key' => 'Warm', 'label' => 'Warm from'], ['key' => 'Moderate', 'label' => 'Moderate from']],
                        'label' => 'Temperature bands',
                        'hint' => ['what' => 'The score each label starts at on the dashboard\'s Hot Leads card.',
                            'how' => 'A lead with a score from the Hot value up is labelled Hot, then Warm, then Moderate. Keep Hot ≥ Warm ≥ Moderate.'],
                    ],
                    [
                        'key' => 'reporting.hot_leads.min_score', 'type' => 'int', 'min' => 0, 'max' => 100, 'unit' => 'points',
                        'label' => 'Lowest score listed',
                        'hint' => ['what' => 'Leads scoring below this are left off the Hot Leads card.',
                            'how' => 'Raise it to show only the strongest leads; lower it to see more.'],
                    ],
                    [
                        'key' => 'reporting.hot_leads.limit', 'type' => 'int', 'min' => 5, 'max' => 200, 'unit' => 'leads',
                        'label' => 'Hot leads listed',
                        'hint' => ['what' => 'How many leads the Hot Leads card (and its "See all") lists, best first.',
                            'how' => 'Only changes how many are shown, not which leads are hot.'],
                    ],
                    [
                        'key' => 'reporting.hot_leads.intent_points', 'type' => 'number_map', 'min' => 0, 'max' => 100, 'unit' => 'points',
                        'keys' => [
                            ['key' => 'flagged_hot', 'label' => 'Flagged hot in the CRM'],
                            ['key' => 'budget_stated', 'label' => 'Budget given'],
                            ['key' => 'priority_high', 'label' => 'Priority high'],
                            ['key' => 'priority_urgent', 'label' => 'Priority urgent'],
                            ['key' => 'qualified', 'label' => 'Reached Qualified or later'],
                            ['key' => 'repeat_enquiry', 'label' => 'More than one website enquiry'],
                            ['key' => 'recent_7_days', 'label' => 'Activity in the last 7 days'],
                            ['key' => 'recent_30_days', 'label' => 'Activity in the last 30 days'],
                        ],
                        'label' => 'Intent points (leads without a fit score)',
                        'hint' => ['what' => 'Website and manual leads have no fit score, so the dashboard builds one from facts on the lead, adding these points (capped at 100).',
                            'how' => 'Give more points to the signals that predict a sale for P23. "Urgent" replaces "high", and "30 days" replaces "7 days".'],
                    ],
                ],
            ],
            [
                'id' => 'intake',
                'title' => 'Website lead intake & routing',
                'description' => 'What happens when an enquiry, application or download arrives from p23africa.com.',
                'icon' => 'inbox',
                'recalc' => [],
                'fields' => [
                    [
                        'key' => 'customers.intake.enabled', 'type' => 'bool',
                        'label' => 'Create CRM leads from the website',
                        'hint' => ['what' => 'Turns website submissions into CRM leads and customers automatically.',
                            'how' => 'Switch off to stop new leads arriving from the website; visits are still measured. Nothing already created is removed.'],
                    ],
                    [
                        'key' => 'customers.intake.budget_routes.discovery_above', 'type' => 'money', 'min' => 0, 'max' => 10000000,
                        'label' => 'Discovery call above',
                        'hint' => ['what' => 'A contact enquiry with a budget above this is routed to a discovery call and flagged Hot.',
                            'how' => 'Raise it so only larger budgets get a discovery call. Applies to enquiries that arrive after saving.'],
                    ],
                    [
                        'key' => 'customers.intake.budget_routes.consultation_from', 'type' => 'money', 'min' => 0, 'max' => 10000000,
                        'label' => 'Paid consultation from',
                        'hint' => ['what' => 'Enquiries with a budget from this amount (up to the discovery-call amount) are routed to a paid consultation.',
                            'how' => 'Below it, the enquiry is treated as a general lead. Applies to enquiries that arrive after saving.'],
                    ],
                    [
                        'key' => 'customers.intake.resources', 'type' => 'multiselect',
                        'options' => [
                            ['value' => 'contact_submissions', 'label' => 'Contact enquiries'],
                            ['value' => 'quiz_submissions', 'label' => 'Readiness assessments'],
                            ['value' => 'quiz_drafts', 'label' => 'Unfinished readiness assessments'],
                            ['value' => 'contact_drafts', 'label' => 'Unfinished contact forms'],
                            ['value' => 'consultation_applications', 'label' => 'Consultation applications'],
                            ['value' => 'consultation_payments', 'label' => 'Consultation payments'],
                            ['value' => 'scheduled_sessions', 'label' => 'Scheduled sessions'],
                            ['value' => 'brn_submissions', 'label' => 'NOEL / BRN applications'],
                            ['value' => 'ultimate_funding_downloads', 'label' => 'Funding Directory purchases'],
                            ['value' => 'seats', 'label' => 'Event seat bookings'],
                            ['value' => 'event_feedback', 'label' => 'Event feedback'],
                            ['value' => 'playbook_downloads', 'label' => 'Playbook downloads'],
                            ['value' => 'sales_book_downloads', 'label' => 'Sales Book downloads'],
                        ],
                        'label' => 'Website forms that create leads',
                        'hint' => ['what' => 'Which website records become CRM leads or customers.',
                            'how' => 'Untick one (for example playbook downloads) to stop it creating leads. The records are still mirrored and counted in Analytics.'],
                    ],
                    [
                        'key' => 'customers.intake.draft_abandon_hours', 'type' => 'int', 'min' => 1, 'max' => 720, 'unit' => 'hours',
                        'label' => 'Unfinished form becomes a lead after',
                        'hint' => ['what' => 'A readiness assessment or contact form left unfinished, with an email, becomes a CRM lead ("Website · Unfinished form") once nobody has touched it for this long.',
                            'how' => 'Shorter means faster follow-up but more leads that would have finished on their own. If they finish later, the finished form updates the same lead. Switch it off by unticking the unfinished forms above.'],
                    ],
                    [
                        'key' => 'customers.intake.assessment_high_tiers', 'type' => 'multiselect', 'options' => [['value' => 'tier1', 'label' => 'Early Exploration'], ['value' => 'tier2', 'label' => 'Building Momentum'], ['value' => 'tier3', 'label' => 'Almost Market-Ready'], ['value' => 'tier4', 'label' => 'Ready to Execute']],
                        'label' => 'Readiness tiers given high priority',
                        'hint' => ['what' => 'Readiness assessment leads in these tiers get high priority. Others get medium, and Early Exploration low.',
                            'how' => 'The readier the company, the closer it is to buying market-entry work. Applies to assessments that arrive after saving.'],
                    ],
                    [
                        'key' => 'customers.intake.assessment_hot_tiers', 'type' => 'multiselect', 'options' => [['value' => 'tier1', 'label' => 'Early Exploration'], ['value' => 'tier2', 'label' => 'Building Momentum'], ['value' => 'tier3', 'label' => 'Almost Market-Ready'], ['value' => 'tier4', 'label' => 'Ready to Execute']],
                        'label' => 'Readiness tiers flagged hot',
                        'hint' => ['what' => 'Readiness assessment leads in these tiers are flagged Hot as soon as they land.',
                            'how' => 'Add Almost Market-Ready to put more assessment leads on the Hot filter. Applies to assessments that arrive after saving.'],
                    ],
                    [
                        'key' => 'customers.intake.assign_roles', 'type' => 'multiselect', 'ordered' => true, 'options' => $roles, 'minItems' => 1,
                        'label' => 'Who receives new website leads',
                        'hint' => ['what' => 'New website leads are shared in turn among active people with these roles (whoever had the oldest last lead gets the next).',
                            'how' => 'Order matters: if nobody active holds the first role, the next role is used.'],
                    ],
                    [
                        'key' => 'customers.intake.notify_assignee', 'type' => 'bool',
                        'label' => 'Email the assigned rep',
                        'hint' => ['what' => 'Sends the assigned person an email when a website lead is given to them.',
                            'how' => 'Switch off if reps work from the CRM board and don\'t want the emails.'],
                    ],
                    [
                        'key' => 'customers.intake.funding_directory_creates_customer', 'type' => 'bool',
                        'label' => 'Funding Directory buyers become customers',
                        'hint' => ['what' => 'Whether a Funding Directory purchase creates a customer, or only a CRM lead.',
                            'how' => 'Off (default): buyers are leads to follow up. On: they are counted as customers with that purchase.'],
                    ],
                ],
            ],
            [
                'id' => 'customer_health',
                'title' => 'Customer health & renewals',
                'description' => 'When customers count as at risk, onboarding, due for renewal or inactive.',
                'icon' => 'heart-pulse',
                'recalc' => ['customer_health'],
                'fields' => [
                    [
                        'key' => 'customers.health.at_risk_below', 'type' => 'int', 'min' => 1, 'max' => 100, 'unit' => 'health',
                        'label' => 'At risk below',
                        'hint' => ['what' => 'A customer whose health score falls below this is "At risk", and Email Automation\'s health-drop trigger fires.',
                            'how' => 'Raise it to catch customers earlier. Saving recomputes every customer\'s status (without sending automation emails for the change itself).'],
                    ],
                    [
                        'key' => 'customers.health.renewal_window_days', 'type' => 'int', 'min' => 1, 'max' => 365, 'unit' => 'days',
                        'label' => 'Renewal due within',
                        'hint' => ['what' => 'A membership or other term ending within this many days makes the customer "Renewal due".',
                            'how' => 'Lengthen it to start renewal conversations earlier.'],
                    ],
                    [
                        'key' => 'customers.health.onboarding_days', 'type' => 'int', 'min' => 0, 'max' => 365, 'unit' => 'days',
                        'label' => 'Onboarding period',
                        'hint' => ['what' => 'New customers show as "Onboarding" for this many days.',
                            'how' => 'Match it to how long P23\'s onboarding really takes.'],
                    ],
                    [
                        'key' => 'customers.health.term_grace_days', 'type' => 'int', 'min' => 0, 'max' => 365, 'unit' => 'days',
                        'label' => 'Renewal grace after a term ends',
                        'hint' => ['what' => 'A membership stays live this long after its end date before it expires.',
                            'how' => 'Gives late renewals time before the customer drops out of revenue and counts.'],
                    ],
                    [
                        'key' => 'customers.health.one_off_live_days', 'type' => 'int', 'min' => 1, 'max' => 1095, 'unit' => 'days',
                        'label' => 'One-off buyers stay active for',
                        'hint' => ['what' => 'A customer with only one-off purchases stays active this long after the purchase or their last activity.',
                            'how' => 'After that they are counted as lapsed.'],
                    ],
                    [
                        'key' => 'customers.health.inactivity_days', 'type' => 'int', 'min' => 1, 'max' => 365, 'unit' => 'days',
                        'label' => 'Inactive after',
                        'hint' => ['what' => 'Days without any activity before a customer counts as inactive and the inactivity automation fires.',
                            'how' => 'Shorten it to follow up sooner.'],
                    ],
                ],
            ],
            [
                'id' => 'engines',
                'title' => 'Business engines & pricing',
                'description' => 'P23\'s three business engines, membership prices and exchange rates.',
                'icon' => 'layers',
                'recalc' => ['customer_health'],
                'fields' => [
                    [
                        'key' => 'customers.engines', 'type' => 'engines',
                        'label' => 'Engines',
                        'hint' => ['what' => 'Name, colour, billing and keywords of each business engine.',
                            'how' => 'Keywords place a deal in an engine when its pipeline doesn\'t say. Billing "term" with months makes it a renewing engagement (for example Membership, 12 months).'],
                    ],
                    [
                        'key' => 'customers.default_engine', 'type' => 'select', 'options' => $engineOptions,
                        'label' => 'Default engine',
                        'hint' => ['what' => 'Used when neither the deal nor its pipeline names an engine.',
                            'how' => 'Pick the engine most of P23\'s unlabelled deals belong to.'],
                    ],
                    [
                        'key' => 'customers.membership_tiers', 'type' => 'number_map', 'min' => 0, 'max' => 1000000, 'unit' => 'USD',
                        'keys' => [['key' => 'silver', 'label' => 'Silver'], ['key' => 'gold', 'label' => 'Gold'], ['key' => 'platinum', 'label' => 'Platinum']],
                        'label' => 'NOEL54 membership price per term (USD)',
                        'hint' => ['what' => 'NOEL54 is billed on noel54.com, so an approved member\'s value comes from these prices.',
                            'how' => 'Used for members approved from now on and in recalculated lifetime values. 0 = no value recorded.'],
                    ],
                    [
                        'key' => 'customers.fx_to_usd', 'type' => 'number_map', 'min' => 0.000001, 'max' => 100000, 'step' => 'any', 'allowAdd' => true,
                        'keyPattern' => '/^[A-Z]{3}$/', 'addLabel' => 'Add currency (ISO code)',
                        'label' => 'Exchange rates (1 unit = USD)',
                        'hint' => ['what' => 'Converts deals in other currencies to a common base before figures are shown in pounds.',
                            'how' => 'Update when rates move a lot. Applies to deals recorded from now on; recorded deals keep the rate used then.'],
                        'note' => 'USD must stay 1.',
                    ],
                ],
            ],
            [
                'id' => 'attribution',
                'title' => 'Lead sources',
                'description' => 'How a lead is put into Website, Referrals, Events, Partnerships or Others on the dashboard.',
                'icon' => 'git-branch',
                'recalc' => [],
                'fields' => [
                    [
                        'key' => 'reporting.sources', 'type' => 'label_colors',
                        'label' => 'Source names and colours',
                        'hint' => ['what' => 'How each lead source is named and coloured on the dashboard.',
                            'how' => 'Renaming doesn\'t change which leads belong to it; the lists below decide that.'],
                    ],
                    self::list('reporting.attribution.website_capture_methods', 'Website: capture methods', 'Leads captured by these methods count as Website.'),
                    self::list('reporting.attribution.website_sources', 'Website: source values', 'Leads whose source is one of these count as Website.'),
                    self::list('reporting.attribution.referral_answers', 'Referrals: "how did you hear" answers', 'A lead answering one of these counts as a Referral (checked first).'),
                    self::list('reporting.attribution.referral_sources', 'Referrals: source values', 'Leads whose source is one of these count as Referrals.'),
                    self::list('reporting.attribution.event_capture_methods', 'Events: capture methods', 'Leads captured by these methods count as Events.'),
                    self::list('reporting.attribution.event_sources', 'Events: source values', 'Leads whose source is one of these count as Events.'),
                    self::list('reporting.attribution.partnership_capture_methods', 'Partnerships: capture methods', 'Leads captured by these methods count as Partnerships.'),
                    self::list('reporting.attribution.partnership_sources', 'Partnerships: source values', 'Leads whose source is one of these count as Partnerships.'),
                ],
            ],
            [
                'id' => 'dashboard',
                'title' => 'Dashboard & forecast',
                'description' => 'The revenue forecast on the Executive Dashboard and what it shows.',
                'icon' => 'trending-up',
                'recalc' => [],
                'fields' => [
                    [
                        'key' => 'reporting.forecast.history_months', 'type' => 'int', 'min' => 3, 'max' => 36, 'unit' => 'months',
                        'label' => 'Forecast looks back',
                        'hint' => ['what' => 'How many months of paid revenue the forecast learns its trend from.',
                            'how' => 'Shorter follows recent change faster; longer is steadier.'],
                    ],
                    [
                        'key' => 'reporting.forecast.full_confidence_transactions', 'type' => 'int', 'min' => 5, 'max' => 1000, 'unit' => 'payments',
                        'label' => 'Payments for full confidence',
                        'hint' => ['what' => 'The forecast\'s confidence reaches 100% once the look-back period has this many paid transactions.',
                            'how' => 'Lower it if P23 has few, large deals.'],
                    ],
                    [
                        'key' => 'reporting.activity_limit', 'type' => 'int', 'min' => 1, 'max' => 20, 'unit' => 'items',
                        'label' => 'Recent activity items',
                        'hint' => ['what' => 'How many items the dashboard\'s Recent Activity card shows.',
                            'how' => 'Display only.'],
                    ],
                ],
            ],
            [
                'id' => 'website_analytics',
                'title' => 'Website analytics',
                'description' => 'How website visits become sessions, and which visits count as engaged or high intent.',
                'icon' => 'globe',
                'recalc' => ['analytics_sessions'],
                'fields' => [
                    [
                        'key' => 'analytics.session_gap_minutes', 'type' => 'int', 'min' => 5, 'max' => 240, 'unit' => 'minutes',
                        'label' => 'New session after',
                        'hint' => ['what' => 'Minutes without a page view before the visitor\'s next view starts a new session (when the website sent no session id).',
                            'how' => 'The usual standard is 30. Saving rebuilds all sessions.'],
                    ],
                    [
                        'key' => 'analytics.first_touch_days', 'type' => 'int', 'min' => 1, 'max' => 365, 'unit' => 'days',
                        'label' => 'First touch looks back',
                        'hint' => ['what' => 'For each website lead, the visitor\'s earliest visit within this many days before the visit that sent the form is its first touch. Campaigns can credit leads by first or last touch.',
                            'how' => 'Longer credits more leads to the campaign that first brought the visitor. Saving rebuilds sessions and re-matches leads.'],
                    ],
                    [
                        'key' => 'analytics.engaged_min_pages', 'type' => 'int', 'min' => 1, 'max' => 20, 'unit' => 'pages',
                        'label' => 'Engaged with at least',
                        'hint' => ['what' => 'A session that views this many pages counts as engaged.',
                            'how' => 'Engaged sessions feed the Engaged Sessions card and the funnels. Saving rebuilds all sessions.'],
                    ],
                    [
                        'key' => 'analytics.engaged_min_seconds', 'type' => 'int', 'min' => 5, 'max' => 3600, 'unit' => 'seconds',
                        'label' => '…or measured time of at least',
                        'hint' => ['what' => 'A session with this much measured time on page also counts as engaged.',
                            'how' => 'Time is only measured on visits since mid-December 2026.'],
                    ],
                    [
                        'key' => 'analytics.ip_match_hours', 'type' => 'int', 'min' => 1, 'max' => 168, 'unit' => 'hours',
                        'label' => 'Match a lead to a visit within',
                        'hint' => ['what' => 'For older leads without a session id, the visit from the same device within this many hours before the form was sent is taken as the visit that brought them.',
                            'how' => 'Longer matches more leads but less surely. Saving re-matches leads.'],
                    ],
                    [
                        'key' => 'analytics.high_intent_routes', 'type' => 'list', 'itemPattern' => '/^[A-Za-z0-9_\-]+$/', 'placeholder' => 'Page name, e.g. Contact_Page',
                        'label' => 'High-intent pages',
                        'hint' => ['what' => 'A session that views one of these website pages counts as high intent.',
                            'how' => 'Add the pages that show buying intent (pricing, services, applications). Names are the website\'s page names, as listed in the Analytics landing-page table.'],
                    ],
                    [
                        'key' => 'analytics.engine_routes', 'type' => 'list_map', 'transform' => 'wildcard_regex', 'keys' => $engineKeys,
                        'itemPattern' => '/^[A-Za-z0-9_\-*]+$/', 'placeholder' => 'Page name; * = any ending',
                        'label' => 'Pages per engine',
                        'hint' => ['what' => 'Which website pages belong to which business engine, for the engine filter on Analytics.',
                            'how' => 'Use * for "anything after", e.g. Market_Entry*. A page in no list counts as General.'],
                    ],
                    [
                        'key' => 'analytics.own_hosts', 'type' => 'list', 'itemPattern' => '/^[a-z0-9.\-]+$/', 'placeholder' => 'Domain, e.g. p23africa.com',
                        'label' => 'P23\'s own domains',
                        'hint' => ['what' => 'Visits referred by these domains are navigation inside P23\'s own sites, not a traffic source.',
                            'how' => 'Add any new P23 domain or subdomain, or it will show up as a referral site.'],
                    ],
                    [
                        'key' => 'analytics.extra_bot_keywords', 'type' => 'list', 'itemPattern' => '/^[A-Za-z0-9 _.\-\/]+$/', 'placeholder' => 'Text in the browser name',
                        'label' => 'Extra bot keywords',
                        'hint' => ['what' => 'Visits whose browser name contains one of these words are treated as bots and left out, on top of the built-in list.',
                            'how' => 'Use it when a monitoring tool or scraper inflates visits.'],
                    ],
                    [
                        'key' => 'analytics.cta_labels', 'type' => 'text_map', 'allowAdd' => true, 'keyPattern' => '/^[a-z0-9_]+$/', 'addLabel' => 'Add CTA key',
                        'label' => 'CTA names',
                        'hint' => ['what' => 'Readable names for the button keys the website sends (data-track="…"), shown in Tracked CTAs.',
                            'how' => 'Name a new key when the website tags a new button; unnamed keys are shown tidied up.'],
                    ],
                ],
            ],
            [
                'id' => 'traffic_sources',
                'title' => 'Traffic sources & social accounts',
                'description' => 'How a visit\'s referrer or UTM tags decide its source, and how much is fetched from connected accounts.',
                'icon' => 'share',
                'recalc' => ['analytics_sessions'],
                'fields' => [
                    [
                        'key' => 'analytics.platform_hosts', 'type' => 'list_map', 'paths' => 'analytics.platforms.{key}.hosts', 'keys' => $platformKeys,
                        'itemPattern' => '/^[a-z0-9.\-]+$/', 'placeholder' => 'Referrer domain',
                        'label' => 'Referrer domains per platform',
                        'hint' => ['what' => 'A visit referred by one of these domains is counted as coming from that platform.',
                            'how' => 'Add a platform\'s link shortener or app domain if its visits show as referral sites. Saving reclassifies all sessions.'],
                    ],
                    [
                        'key' => 'analytics.platform_utm', 'type' => 'list_map', 'paths' => 'analytics.platforms.{key}.utm', 'keys' => $platformKeys,
                        'itemPattern' => '/^[A-Za-z0-9._\-]+$/', 'placeholder' => 'utm_source value',
                        'label' => 'UTM sources per platform',
                        'hint' => ['what' => 'A link tagged utm_source=one of these is counted as that platform, whatever the referrer.',
                            'how' => 'Add the values P23 uses in its campaign links (for example "ig" for Instagram bio links).'],
                    ],
                    [
                        'key' => 'analytics.utm_medium_classes', 'type' => 'list_map',
                        'keys' => [
                            ['key' => 'social', 'label' => 'Social Media'], ['key' => 'email', 'label' => 'Email'], ['key' => 'paid', 'label' => 'Paid Ads'],
                            ['key' => 'organic_search', 'label' => 'Organic Search'], ['key' => 'referral', 'label' => 'Referral Sites'],
                        ],
                        'itemPattern' => '/^[A-Za-z0-9._\-]+$/', 'placeholder' => 'utm_medium value',
                        'label' => 'UTM mediums per source',
                        'hint' => ['what' => 'A link tagged utm_medium=one of these goes to that source class.',
                            'how' => 'For example add "whatsapp_broadcast" under Social Media if P23 tags broadcasts that way.'],
                    ],
                    self::list('analytics.search_hosts', 'Search engines', 'Referrers containing one of these count as Organic Search.', '/^[a-z0-9.\-]+$/'),
                    self::list('analytics.email_hosts', 'Email apps', 'Referrers from these count as Email.', '/^[a-z0-9.\-]+$/'),
                    self::list('analytics.ai_hosts', 'AI assistants', 'Referrers from these count as AI Assistants.', '/^[a-z0-9.\-]+$/'),
                    [
                        'key' => 'social_accounts.initial_days', 'type' => 'int', 'min' => 7, 'max' => 730, 'unit' => 'days',
                        'label' => 'History fetched on connect',
                        'hint' => ['what' => 'How far back figures are fetched when a social account is first connected.',
                            'how' => 'Platforms limit history (Facebook and Instagram about 2 years).'],
                    ],
                    [
                        'key' => 'social_accounts.daily_days', 'type' => 'int', 'min' => 1, 'max' => 30, 'unit' => 'days',
                        'label' => 'Days re-fetched each night',
                        'hint' => ['what' => 'The nightly sync fetches this many recent days again, because platforms revise recent figures.',
                            'how' => '7 is plenty for most platforms.'],
                    ],
                    [
                        'key' => 'social_accounts.max_posts', 'type' => 'int', 'min' => 5, 'max' => 200, 'unit' => 'posts',
                        'label' => 'Recent posts kept per account',
                        'hint' => ['what' => 'How many of an account\'s latest posts are fetched with their figures.',
                            'how' => 'More posts cost more API calls (X charges per post read).'],
                    ],
                ],
            ],
            [
                'id' => 'social_analytics',
                'title' => 'Social account analytics',
                'description' => 'How connected social accounts are shown and judged on the Analytics pages.',
                'icon' => 'share',
                'recalc' => [],
                'fields' => [
                    [
                        'key' => 'social_accounts.sync_every_hours', 'type' => 'int', 'min' => 1, 'max' => 24, 'unit' => 'hours',
                        'label' => 'Sync accounts every',
                        'hint' => ['what' => 'How often Facebook, Instagram, LinkedIn, YouTube and TikTok figures are fetched from the platforms.',
                            'how' => 'Default 3 hours. Syncing more often updates followers and per-post likes and comments sooner; daily views and engagement are finalised by the platforms about a day later whatever this is set to. Sync now in Settings → Social accounts fetches at once.'],
                    ],
                    [
                        'key' => 'social_accounts.x_sync_every_hours', 'type' => 'int', 'min' => 1, 'max' => 168, 'unit' => 'hours',
                        'label' => 'Sync X every',
                        'hint' => ['what' => 'How often X (Twitter) figures are fetched.',
                            'how' => 'Default 24 hours. X charges $0.001 for each post read, and each sync reads up to 50 posts: daily is about $1–2 a month, hourly about $35–40.'],
                    ],
                    [
                        'key' => 'social_accounts.split_layout', 'type' => 'bool',
                        'label' => 'Split platform pages',
                        'hint' => ['what' => 'Each social platform page shows "Measured on p23africa.com" (website visits and leads, always on) apart from "From your account" (followers, views, engagement and posts, once connected).',
                            'how' => 'On by default. Switch off to go back to the previous single layout; no figures change.'],
                    ],
                    [
                        'key' => 'social_accounts.idle_days', 'type' => 'int', 'min' => 7, 'max' => 365, 'unit' => 'days',
                        'label' => 'Quiet account after',
                        'hint' => ['what' => 'A connected account with no posts and no views in this many days is shown as quiet, with its true zeros explained.',
                            'how' => 'Default 90 days. Lower it to be told sooner when a Page, channel or profile goes quiet.'],
                    ],
                    [
                        'key' => 'social_accounts.insights_min_posts', 'type' => 'int', 'min' => 3, 'max' => 100, 'unit' => 'posts',
                        'label' => 'Content insights after',
                        'hint' => ['what' => 'Each platform page shows which post formats, days and times earn the most engagement per post, once the account has this many synced posts.',
                            'how' => 'Default 10. Fewer posts make the comparison unreliable, so the page says "Not enough posts yet" until then.'],
                    ],
                    [
                        'key' => 'social_accounts.alerts.enabled', 'type' => 'bool',
                        'label' => 'Email social alerts',
                        'hint' => ['what' => 'After each sync, emails the admins and anyone assigned social setup when an account needs reconnecting or failed to sync, its sign-in is about to expire, its followers drop, or a post takes off.',
                            'how' => 'On by default. Each alert is sent once, not every day.'],
                    ],
                    [
                        'key' => 'social_accounts.alerts.follower_drop_pct', 'type' => 'int', 'min' => 1, 'max' => 90, 'unit' => '%',
                        'label' => 'Follower drop alert',
                        'hint' => ['what' => 'Alert when an account has lost at least this share of its followers compared with its count 7 days earlier.',
                            'how' => 'Default 10%. Uses the follower counts the platform reported on each day; needs a count from 7 or more days ago.'],
                    ],
                    [
                        'key' => 'social_accounts.alerts.post_multiple', 'type' => 'int', 'min' => 2, 'max' => 20, 'unit' => '× median',
                        'label' => 'Standout post alert',
                        'hint' => ['what' => 'Alert when a post published in the last 7 days has at least this many times the engagements of the account\'s typical (median) post.',
                            'how' => 'Default 3×. Needs at least 5 earlier posts to compare with.'],
                    ],
                    [
                        'key' => 'social_accounts.alerts.token_days', 'type' => 'int', 'min' => 1, 'max' => 30, 'unit' => 'days',
                        'label' => 'Sign-in expiry warning',
                        'hint' => ['what' => 'Warn this many days before an account\'s sign-in expires and it can\'t renew itself (LinkedIn, for example, every 60 days).',
                            'how' => 'Default 7 days. Reconnecting in Settings → Social accounts renews it.'],
                    ],
                ],
            ],
            [
                'id' => 'reports',
                'title' => 'Reports',
                'description' => 'When scheduled reports are emailed, and how long generated files are kept.',
                'icon' => 'file-text',
                'recalc' => [],
                'fields' => [
                    [
                        'key' => 'reporting.schedule_timezone', 'type' => 'select',
                        'options' => [['value' => 'Africa/Lagos', 'label' => 'West Africa (Lagos)'], ['value' => 'Africa/Nairobi', 'label' => 'East Africa (Nairobi)'],
                            ['value' => 'Africa/Johannesburg', 'label' => 'South Africa (Johannesburg)'], ['value' => 'Africa/Cairo', 'label' => 'Egypt (Cairo)'],
                            ['value' => 'Europe/London', 'label' => 'UK (London)'], ['value' => 'UTC', 'label' => 'UTC']],
                        'label' => 'Schedule time zone',
                        'hint' => ['what' => 'A report scheduled for "Monday at 8" goes out at 8 in this time zone.',
                            'how' => 'Reports already scheduled move to the new time from their next send.'],
                    ],
                    [
                        'key' => 'reporting.report_history_days', 'type' => 'int', 'min' => 7, 'max' => 730, 'unit' => 'days',
                        'label' => 'Keep report files for',
                        'hint' => ['what' => 'Generated report files can be downloaded again from the history for this long, then they are deleted.',
                            'how' => 'The history keeps the entry (who ran what, when) after the file is gone.'],
                    ],
                ],
            ],
            [
                'id' => 'email_automation',
                'title' => 'Email automation',
                'description' => 'When automated sequence emails may go out, and how often one person can receive them.',
                'icon' => 'mail',
                'recalc' => [],
                'fields' => [
                    [
                        'key' => 'email_automation.send_window.timezone', 'type' => 'select',
                        'options' => [['value' => 'Africa/Lagos', 'label' => 'West Africa (Lagos)'], ['value' => 'Africa/Nairobi', 'label' => 'East Africa (Nairobi)'],
                            ['value' => 'Africa/Johannesburg', 'label' => 'South Africa (Johannesburg)'], ['value' => 'Africa/Cairo', 'label' => 'Egypt (Cairo)'],
                            ['value' => 'Europe/London', 'label' => 'UK (London)'], ['value' => 'UTC', 'label' => 'UTC']],
                        'label' => 'Send-window time zone',
                        'hint' => ['what' => 'The time zone the send window below is read in.',
                            'how' => 'Pick where most of the people you email are.'],
                    ],
                    [
                        'key' => 'email_automation.send_window.start_hour', 'type' => 'int', 'min' => 0, 'max' => 23, 'unit' => 'hour',
                        'label' => 'Send from',
                        'hint' => ['what' => 'Sequence emails are not sent before this hour (24-hour clock). An email due earlier waits until then.',
                            'how' => 'Mid-morning tends to get the most replies from business contacts.'],
                    ],
                    [
                        'key' => 'email_automation.send_window.end_hour', 'type' => 'int', 'min' => 1, 'max' => 24, 'unit' => 'hour',
                        'label' => 'Send until',
                        'hint' => ['what' => 'Sequence emails are not sent from this hour on. An email due later waits until the next window.',
                            'how' => 'Must be after "Send from".'],
                    ],
                    [
                        'key' => 'email_automation.send_window.weekdays_only', 'type' => 'bool',
                        'label' => 'Weekdays only',
                        'hint' => ['what' => 'Holds sequence emails due on a Saturday or Sunday until Monday\'s window.',
                            'how' => 'Switch off for event countdowns that must go out at weekends.'],
                    ],
                    [
                        'key' => 'email_automation.frequency_cap_hours', 'type' => 'int', 'min' => 0, 'max' => 720, 'unit' => 'hours',
                        'label' => 'One automated email per person every',
                        'hint' => ['what' => 'Someone in two sequences never gets more than one automated email in this many hours; the later one waits.',
                            'how' => 'Protects the mailbox\'s reputation and the contact\'s patience. 0 turns the cap off.'],
                    ],
                    [
                        'key' => 'email_automation.max_sends_per_run', 'type' => 'int', 'min' => 1, 'max' => 1000, 'unit' => 'emails',
                        'label' => 'Emails per five minutes',
                        'hint' => ['what' => 'The most sequence emails sent in one five-minute run; the rest go in the next run.',
                            'how' => 'Keeps within the connected mailboxes\' sending limits (Gmail allows about 2,000 a day).'],
                    ],
                ],
            ],
            [
                'id' => 'insights',
                'title' => 'Insights',
                'description' => 'When a change is flagged, the response-time target, and the weekly digest email.',
                'icon' => 'lightbulb',
                'recalc' => [],
                'fields' => [
                    [
                        'key' => 'insights.anomaly.baseline_days', 'type' => 'int', 'min' => 14, 'max' => 90, 'unit' => 'days',
                        'label' => 'Compare each day with the previous',
                        'hint' => ['what' => 'A day\'s visits and leads are judged against this many days before it.',
                            'how' => '28 days covers four of each weekday. Longer is steadier but slower to adjust to real growth.'],
                    ],
                    [
                        'key' => 'insights.anomaly.threshold', 'type' => 'select',
                        'options' => [['value' => '2.5', 'label' => 'Sensitive (2.5)'], ['value' => '3', 'label' => 'Balanced (3)'],
                            ['value' => '3.5', 'label' => 'Calm (3.5)'], ['value' => '4', 'label' => 'Only big moves (4)']],
                        'label' => 'Flag a change when it is',
                        'hint' => ['what' => 'How far from normal a day must be, in typical day-to-day swings, before it is flagged in "What changed".',
                            'how' => 'Lower flags more days (more false alarms); higher flags only big spikes and drops.'],
                    ],
                    [
                        'key' => 'insights.anomaly.min_count', 'type' => 'int', 'min' => 1, 'max' => 1000, 'unit' => 'a day',
                        'label' => 'Ignore metrics smaller than',
                        'hint' => ['what' => 'A metric is only flagged when the day or its normal level reaches this number.',
                            'how' => 'Stops alerts like "leads from events went from 1 to 3".'],
                    ],
                    [
                        'key' => 'insights.speed_to_lead.sla_hours', 'type' => 'int', 'min' => 1, 'max' => 168, 'unit' => 'hours',
                        'label' => 'Response-time target',
                        'hint' => ['what' => 'New leads should get a first call, email, WhatsApp or meeting within this many hours.',
                            'how' => 'Clock hours, nights and weekends included. Leads answered within an hour are far more likely to convert.'],
                    ],
                    [
                        'key' => 'insights.speed_to_lead.alert_hot_only', 'type' => 'bool',
                        'label' => 'Alert only for hot leads',
                        'hint' => ['what' => 'When on, only hot leads past the target alert their owner. When off, every lead does.',
                            'how' => 'Each lead alerts once. Unassigned leads alert admins and supervisors.'],
                    ],
                    [
                        'key' => 'insights.velocity.stalled_days', 'type' => 'int', 'min' => 3, 'max' => 180, 'unit' => 'days',
                        'label' => 'A lead is stalled after',
                        'hint' => ['what' => 'An open lead in the same stage for this long is listed as stalled.',
                            'how' => 'Set it a little longer than a normal step in your sales cycle.'],
                    ],
                    [
                        'key' => 'insights.demand.rising_percent', 'type' => 'int', 'min' => 5, 'max' => 500, 'unit' => '%',
                        'label' => 'A country is rising when visits grow',
                        'hint' => ['what' => 'On the demand map, a country is marked rising (or falling) when its visits change this much on the previous period.',
                            'how' => 'Only countries with enough visits are marked (next setting).'],
                    ],
                    [
                        'key' => 'insights.demand.min_sessions', 'type' => 'int', 'min' => 1, 'max' => 10000, 'unit' => 'visits',
                        'label' => 'Minimum visits to judge a country or page',
                        'hint' => ['what' => 'Countries and pages with fewer visits are not marked rising, falling or as a missed opportunity.',
                            'how' => 'Avoids reading too much into a handful of visits.'],
                    ],
                    [
                        'key' => 'insights.digest.enabled', 'type' => 'bool',
                        'label' => 'Send the weekly digest',
                        'hint' => ['what' => 'Emails admins and supervisors a summary of last week: visits, leads, wins, revenue, what changed and leads waiting.',
                            'how' => 'Sent at the day and hour below, in the Reports time zone.'],
                    ],
                    [
                        'key' => 'insights.digest.day', 'type' => 'select',
                        'options' => [['value' => '1', 'label' => 'Monday'], ['value' => '2', 'label' => 'Tuesday'], ['value' => '3', 'label' => 'Wednesday'],
                            ['value' => '4', 'label' => 'Thursday'], ['value' => '5', 'label' => 'Friday'], ['value' => '6', 'label' => 'Saturday'], ['value' => '7', 'label' => 'Sunday']],
                        'label' => 'Digest day',
                        'hint' => ['what' => 'The day the weekly digest is emailed.',
                            'how' => 'It always covers the seven full days before.'],
                    ],
                    [
                        'key' => 'insights.digest.hour', 'type' => 'int', 'min' => 0, 'max' => 23, 'unit' => 'hour',
                        'label' => 'Digest hour',
                        'hint' => ['what' => 'The hour the weekly digest is emailed (24-hour clock, Reports time zone).',
                            'how' => 'Early morning puts it at the top of the inbox for the Monday meeting.'],
                    ],
                ],
            ],
            [
                'id' => 'outreach_limits',
                'title' => 'Outreach & WhatsApp limits',
                'description' => 'Monthly usage limits and the WhatsApp greeting rules.',
                'icon' => 'send',
                'recalc' => [],
                'fields' => [
                    [
                        'key' => 'sales_engine.limits.searches_per_month', 'org_column' => 'search_limit_monthly', 'type' => 'int', 'min' => 0, 'max' => 100000, 'unit' => 'per month',
                        'label' => 'Lead searches',
                        'hint' => ['what' => 'Smart Leads and Social Listening searches allowed each month.',
                            'how' => 'Each search uses paid data providers; this caps the monthly spend.'],
                    ],
                    [
                        'key' => 'sales_engine.limits.outreach_emails_per_month', 'org_column' => 'outreach_email_limit_monthly', 'type' => 'int', 'min' => 0, 'max' => 100000, 'unit' => 'per month',
                        'label' => 'Outreach emails',
                        'hint' => ['what' => 'Outreach emails the Sales Engine may send each month.',
                            'how' => 'Protects the sending domain\'s reputation.'],
                    ],
                    [
                        'key' => 'sales_engine.limits.enrichment_lookups_per_month', 'org_column' => 'enrichment_limit_monthly', 'type' => 'int', 'min' => 0, 'max' => 100000, 'unit' => 'per month',
                        'label' => 'Enrichment lookups',
                        'hint' => ['what' => 'Contact and company enrichment lookups allowed each month.',
                            'how' => 'Each lookup uses a paid data provider.'],
                    ],
                    [
                        'key' => 'whatsapp.greeting.daily_cap', 'type' => 'int', 'min' => 0, 'max' => 1000, 'unit' => 'per day',
                        'label' => 'WhatsApp greetings per day',
                        'hint' => ['what' => 'The most automatic WhatsApp greetings sent to new leads in a day.',
                            'how' => 'Keeps within Meta\'s messaging limits for the number.'],
                    ],
                    [
                        'key' => 'whatsapp.greeting.cooldown_days', 'type' => 'int', 'min' => 0, 'max' => 365, 'unit' => 'days',
                        'label' => 'Don\'t greet the same number again for',
                        'hint' => ['what' => 'A number that was greeted isn\'t greeted again for this many days.',
                            'how' => 'Stops repeat enquiries getting the same greeting.'],
                    ],
                    [
                        'key' => 'whatsapp.greeting.max_age_hours', 'type' => 'int', 'min' => 1, 'max' => 720, 'unit' => 'hours',
                        'label' => 'Only greet leads newer than',
                        'hint' => ['what' => 'Leads older than this when the greeting would go out are skipped.',
                            'how' => 'A late "thanks for contacting us" reads badly.'],
                    ],
                    [
                        'key' => 'whatsapp.reply_notify_quiet_minutes', 'type' => 'int', 'min' => 0, 'max' => 1440, 'unit' => 'minutes',
                        'label' => 'Reply alert quiet period',
                        'hint' => ['what' => 'After alerting a rep about a WhatsApp reply, further replies in the same chat don\'t alert them again for this long.',
                            'how' => 'Shorter = more alerts during a live conversation.'],
                    ],
                    [
                        'key' => 'whatsapp.opt_out_keywords', 'type' => 'list', 'itemPattern' => '/^[a-z0-9 ]+$/', 'placeholder' => 'Word, lower case', 'minItems' => 1,
                        'label' => 'Opt-out words',
                        'hint' => ['what' => 'A WhatsApp message that is exactly one of these opts the contact out of further messages.',
                            'how' => 'Add local-language equivalents if P23\'s contacts use them.'],
                    ],
                ],
            ],
        ];
    }

    /** @return array<string, array<string, mixed>> field definitions by key, with their group id */
    public static function fields(): array
    {
        $fields = [];
        foreach (self::groups() as $group) {
            foreach ($group['fields'] as $field) {
                $fields[$field['key']] = $field + ['group' => $group['id']];
            }
        }

        return $fields;
    }

    public static function group(string $id): ?array
    {
        return collect(self::groups())->firstWhere('id', $id);
    }

    private static function list(string $key, string $label, string $what, string $pattern = '/^[A-Za-z0-9 _.\-\/]+$/'): array
    {
        return [
            'key' => $key, 'type' => 'list', 'itemPattern' => $pattern, 'placeholder' => 'Add a value', 'lowercase' => true,
            'label' => $label,
            'hint' => ['what' => $what, 'how' => 'Values are matched without regard to letter case.'],
        ];
    }
}
