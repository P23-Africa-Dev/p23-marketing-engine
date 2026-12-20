<?php

/*
| Website & Social media analytics (/analytics).
|
| Every rule that turns raw website visits into a figure lives here, so the
| definitions shown in the info hints (AnalyticsMetricDefinitions) and the
| code always agree. Page keys are the website's ClickTracker route names.
*/

return [

    // Seconds the page is cached per range (0 = off).
    'cache_seconds' => (int) env('ANALYTICS_CACHE_SECONDS', 300),

    // Visits from the same visitor more than this many minutes apart start a new session.
    'session_gap_minutes' => 30,

    // A lead is tied to a session from the same IP that started at most this long before the form was sent.
    'ip_match_hours' => 24,

    // First touch: how far back before the matched visit the visitor's earliest session is looked for.
    'first_touch_days' => (int) env('ANALYTICS_FIRST_TOUCH_DAYS', 90),

    // A session is "engaged" with at least this many pages, or this much measured time.
    'engaged_min_pages' => 2,
    'engaged_min_seconds' => 30,

    // Same patterns as the website's App\Support\BotDetector (plus: a real browser always starts "Mozilla/").
    'bot_pattern' => '/curl|wget|python|httpclient|http-client|go-http|java\/|okhttp|axios|node-fetch|undici|libwww|scrapy|headless|phantomjs|puppeteer|playwright|selenium|bot\b|bot\/|crawl|spider|slurp|monitor|uptime|pingdom|lighthouse|preview|facebookexternalhit|semrush|ahrefs|guzzle|postman|insomnia/i',

    // The site's own hosts: a referrer from these is navigation inside the site, not a source.
    // Extra words that mark a browser as a bot (Settings → Website analytics), on top of bot_pattern.
    'extra_bot_keywords' => [],

    'own_hosts' => ['p23africa.com', 'www.p23africa.com', 'marketing.p23africa.com', 'localhost', '127.0.0.1'],

    // Traffic source classes, in donut order, with their colours.
    'sources' => [
        'organic_search' => ['label' => 'Organic Search', 'color' => '#2ae9c9'],
        'social' => ['label' => 'Social Media', 'color' => '#a855f7'],
        'direct' => ['label' => 'Direct & Brand', 'color' => '#b8f78e'],
        'referral' => ['label' => 'Referral Sites', 'color' => '#38bdf8'],
        'email' => ['label' => 'Email', 'color' => '#fbbf24'],
        'ai' => ['label' => 'AI Assistants', 'color' => '#f472b6'],
        'paid' => ['label' => 'Paid Ads', 'color' => '#f87171'],
    ],

    // Referrer hosts (without "www.") per class. Android app referrers arrive as package names.
    'search_hosts' => [
        'google.', 'bing.com', 'yahoo.com', 'search.yahoo.com', 'baidu.com', 'yandex.', 'duckduckgo.com', 'ecosia.org',
        'search.brave.com', 'com.google.android.googlequicksearchbox', 'com.google.android.gm.lite',
    ],
    'email_hosts' => ['com.google.android.gm', 'mail.google.com', 'outlook.live.com', 'outlook.office.com', 'mail.yahoo.com', 'com.microsoft.office.outlook'],
    'ai_hosts' => ['chatgpt.com', 'chat.openai.com', 'perplexity.ai', 'gemini.google.com', 'copilot.microsoft.com', 'claude.ai', 'you.com'],

    // Social platforms: the six with their own analytics page, then others counted as social.
    'platforms' => [
        'linkedin' => ['label' => 'LinkedIn', 'color' => '#0A66C2', 'hosts' => ['linkedin.com', 'lnkd.in', 'com.linkedin.android'], 'utm' => ['linkedin', 'linkedin.company', 'li']],
        'x' => ['label' => 'X (Twitter)', 'color' => '#38bdf8', 'hosts' => ['x.com', 't.co', 'twitter.com', 'mobile.twitter.com'], 'utm' => ['x', 'twitter', 'tw']],
        'instagram' => ['label' => 'Instagram', 'color' => '#E1306C', 'hosts' => ['instagram.com', 'l.instagram.com'], 'utm' => ['ig', 'instagram']],
        'youtube' => ['label' => 'YouTube', 'color' => '#FF0000', 'hosts' => ['youtube.com', 'm.youtube.com', 'youtu.be'], 'utm' => ['youtube', 'yt']],
        'tiktok' => ['label' => 'TikTok', 'color' => '#25F4EE', 'hosts' => ['tiktok.com', 'vm.tiktok.com'], 'utm' => ['tiktok', 'tt']],
        'facebook' => ['label' => 'Facebook', 'color' => '#1877F2', 'hosts' => ['facebook.com', 'm.facebook.com', 'l.facebook.com', 'lm.facebook.com', 'fb.com', 'fb.me'], 'utm' => ['facebook', 'fb']],
    ],
    'other_social' => [
        'threads' => ['label' => 'Threads', 'hosts' => ['threads.net', 'threads.com'], 'utm' => ['threads']],
        'whatsapp' => ['label' => 'WhatsApp', 'hosts' => ['wa.me', 'web.whatsapp.com', 'com.whatsapp'], 'utm' => ['whatsapp', 'wa']],
        'pinterest' => ['label' => 'Pinterest', 'hosts' => ['pinterest.com', 'pin.it'], 'utm' => ['pinterest']],
        'reddit' => ['label' => 'Reddit', 'hosts' => ['reddit.com', 'out.reddit.com'], 'utm' => ['reddit']],
    ],

    // utm_medium values that decide the class on their own.
    'utm_medium_classes' => [
        'social' => ['social', 'social-media', 'social_media', 'sm', 'organic_social', 'social-organic'],
        'email' => ['email', 'e-mail', 'newsletter'],
        'paid' => ['cpc', 'ppc', 'paid', 'paid_social', 'paidsocial', 'paid-social', 'display', 'ads'],
        'organic_search' => ['organic'],
        'referral' => ['referral', 'partner'],
    ],

    // Ad click ids that ad platforms add to the landing URL. Any of them marks the
    // visit as a paid ad click, even when the referrer (google.com, linkedin.com…)
    // or a UTM tag would say otherwise. Value = the social platform, or null.
    'paid_click_ids' => [
        'gclid' => null,      // Google Ads
        'gbraid' => null,     // Google Ads (iOS app campaigns)
        'wbraid' => null,     // Google Ads (iOS web campaigns)
        'dclid' => null,      // Google Display & Video 360
        'msclkid' => null,    // Microsoft Advertising (Bing)
        'li_fat_id' => 'linkedin',
        'ttclid' => 'tiktok',
        'twclid' => 'x',
    ],

    // Pages that show buying intent (pricing, services, market entry, applications, playbooks).
    'high_intent_routes' => [
        'Contact_Page', 'Service_Page', 'Market_Entry_Page', 'Market_Entry_Nigeria_Page', 'Market_Entry_Ghana_Page',
        'NOEL_Form_Page', 'BRN_Page', 'BRN_Form_Submission', 'Founders_Playbook_Page', 'Funding_Readiness_Playbook_Page',
        'Ultimate_Funding_Playbook_Page', 'Distributor_Partner_Page', 'Outbound_Sales_Page', 'Commercial_Sales_Team_Page',
        'After_Sales_Support_Page', 'Sales_Page', 'African_Expansion_Landing_Page', 'African_Expansion_Guide_Download', 'Event_Page',
    ],

    // Which business engine a page belongs to (regex on the route name, first match wins); else "General".
    'engine_routes' => [
        'b2b_market_entry' => '/^(Service_Page|Market_Entry.*|Distributor_Partner_Page|Outbound_Sales_Page|Commercial_Sales_Team_Page|After_Sales_Support_Page|Sales_Page|African_Expansion.*)$/',
        'membership' => '/^(NOEL.*|BRN.*)$/',
        'paid_programmes' => '/^(Founders_Playbook_Page|Funding_Readiness_Playbook_Page|Ultimate_Funding_Playbook_Page|Student_Page|Quiz.*|Consultation.*)$/',
    ],
    'general_engine_label' => 'General',

    // CRM leads that came in through a website form.
    'website_capture_methods' => ['website_form', 'quiz_form', 'website_form_draft', 'consultation_form', 'website_purchase', 'brn_form', 'event_seat'],

    // Answers to "How did you hear about us?" that name a social platform.
    'social_referral_answers' => [
        'linkedin' => 'linkedin', 'tiktok/instagram' => null, 'instagram' => 'instagram', 'tiktok' => 'tiktok',
        'facebook' => 'facebook', 'x' => 'x', 'twitter' => 'x', 'youtube' => 'youtube',
    ],

    /*
     * "Tracked CTAs" before the website stores CTA clicks: completed actions,
     * each counted from its own record. `route` = the page it happens on, for
     * the completion rate (actions ÷ human views of that page); null when the
     * form is on many pages, so no rate is shown.
     */
    'completed_actions' => [
        'contact' => ['label' => 'Contact enquiry sent', 'target' => 'Contact page form', 'tag' => 'B2B Market Entry', 'route' => 'Contact_Page'],
        'quiz' => ['label' => 'Readiness assessment completed', 'target' => 'Market Entry Readiness Assessment', 'tag' => 'B2B Market Entry', 'route' => 'Quiz_Start_Page'],
        'consultation' => ['label' => 'Consultation application', 'target' => 'Consultation booking flow', 'tag' => 'Paid Programmes', 'route' => null],
        'brn' => ['label' => 'NOEL / BRN membership application', 'target' => 'NOEL interest form', 'tag' => 'Membership', 'route' => 'NOEL_Form_Page'],
        'playbook' => ['label' => "Founders' Playbook download", 'target' => 'Playbook download form (site-wide)', 'tag' => 'Lead Magnet', 'route' => null],
        'sales_book' => ['label' => 'Sales Book download', 'target' => 'Sales book download form (site-wide)', 'tag' => 'Lead Magnet', 'route' => null],
        'funding' => ['label' => 'Ultimate Funding Directory purchase', 'target' => 'Ultimate Funding Playbook page', 'tag' => 'Paid Programmes', 'route' => 'Ultimate_Funding_Playbook_Page'],
        'seat' => ['label' => 'Event seat booked', 'target' => 'Event pages', 'tag' => 'Events', 'route' => 'Event_Page'],
    ],

    // Readable names for CTA keys the website sends (others are shown prettified).
    'cta_labels' => [
        'book_consultation' => 'Book a consultation',
        'download_founders_playbook' => "Download Founders' Playbook",
        'download_funding_playbook' => 'Download Funding Readiness Playbook',
        'download_ultimate_funding' => 'Buy Ultimate Funding Directory',
        'download_sales_book' => 'Download Sales Book',
        'download_expansion_guide' => 'Download African Expansion Guide',
        'apply_noel' => 'Apply for NOEL membership',
        'apply_brn' => 'Apply for BRN',
        'register_event' => 'Register for an event',
        'submit_contact' => 'Send contact enquiry',
        'whatsapp_click' => 'WhatsApp chat',
        'email_click' => 'Email link',
    ],
];
