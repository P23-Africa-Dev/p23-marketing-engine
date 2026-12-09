<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Resend, Postmark, AWS, and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    /*
    | Smart Leads / Social Listening (ported from the Sales Engine)
    */

    'glm' => [
        'api_key' => env('GLM_API_KEY'),
        'base_url' => env('GLM_BASE_URL', 'https://api.z.ai/api/paas/v4'),
        'chat_model' => env('GLM_CHAT_MODEL', 'glm-5.2'),
        'research_model' => env('GLM_RESEARCH_MODEL', 'glm-5.2'),
        'extract_model' => env('GLM_EXTRACT_MODEL', 'glm-5'),
        'score_model' => env('GLM_SCORE_MODEL', 'glm-5.1'),
        'outreach_model' => env('GLM_OUTREACH_MODEL', 'glm-5.2'),
    ],

    'serper' => [
        'api_key' => env('SERPER_API_KEY'),
        'base_url' => env('SERPER_BASE_URL', 'https://google.serper.dev'),
        // Raise via env; ConfigMap defaults to 20 for freemium yield.
        'max_results' => (int) env('SERPER_MAX_RESULTS', 20),
        // Google Maps listings for company discovery (website + phone + address per business).
        'places_enabled' => (bool) env('SERPER_PLACES_ENABLED', true),
        // Maps depth: main business cities searched per country, and result pages per search
        // (a second page is only fetched when the first came back full).
        'places_cities' => (int) env('SERPER_PLACES_CITIES', 3),
        'places_pages' => (int) env('SERPER_PLACES_PAGES', 2),
    ],

    // Official company registers for director lookups (DirectorLookup).
    'companies_house' => [
        'api_key' => env('COMPANIES_HOUSE_API_KEY'),
        'base_url' => env('COMPANIES_HOUSE_BASE_URL', 'https://api.company-information.service.gov.uk'),
    ],

    'france_registry' => [
        'enabled' => (bool) env('FRANCE_REGISTRY_ENABLED', true),
        'base_url' => env('FRANCE_REGISTRY_BASE_URL', 'https://recherche-entreprises.api.gouv.fr'),
    ],

    'mono' => [
        'secret_key' => env('MONO_SECRET_KEY'),
        'base_url' => env('MONO_BASE_URL', 'https://api.withmono.com'),
    ],

    'fylings' => [
        'api_key' => env('FYLINGS_API_KEY'),
        'base_url' => env('FYLINGS_BASE_URL', 'https://api.fylings.com'),
    ],

    'apollo' => [
        'api_key' => env('APOLLO_API_KEY'),
    ],

    'hunter' => [
        'api_key' => env('HUNTER_API_KEY'),
    ],

    'contact_finder' => [
        // Concurrency driver for EnrichLeadContactsJob batches: process|fork|sync.
        'concurrency_driver' => env('CONTACT_FINDER_CONCURRENCY', 'process'),
        'batch_size' => (int) env('CONTACT_FINDER_BATCH_SIZE', 4),
        // Find contacts after leads are shown (EnrichLeadContactsJob) instead of inside the search run.
        'async' => (bool) env('CONTACT_FINDER_ASYNC', true),
        // A worker must consume this queue (see k8s/discovery-queue-worker-deployment.yaml).
        'queue' => env('CONTACT_FINDER_QUEUE', 'enrichment'),
        // Read top candidates' homepages as industry evidence before scoring (cached per domain).
        'evidence_check' => (bool) env('LEAD_EVIDENCE_CHECK', true),
        // Fill missing role/employer of people from their own LinkedIn result before scoring.
        'person_headlines' => (bool) env('LEAD_PERSON_HEADLINES', true),
        // Check the one contact email on a signal with Hunter's verifier (needs HUNTER_API_KEY).
        'verify_emails' => (bool) env('CONTACT_VERIFY_EMAILS', true),
    ],

    'bytemine' => [
        'api_key' => env('BYTEMINE_API_KEY'),
        'base_url' => env('BYTEMINE_BASE_URL', 'https://api.bytemine.ai/v1'),
    ],

    'cleanlist' => [
        'api_key' => env('CLEANLIST_API_KEY'),
        'base_url' => env('CLEANLIST_BASE_URL', 'https://api.cleanlist.ai/v1'),
    ],

    'youtube' => [
        'api_key' => env('YOUTUBE_API_KEY'),
    ],

    'x' => [
        'bearer_token' => env('X_BEARER_TOKEN'),
    ],

    'reddit' => [
        'client_id' => env('REDDIT_CLIENT_ID'),
        'client_secret' => env('REDDIT_CLIENT_SECRET'),
        'user_agent' => env('REDDIT_USER_AGENT', 'sales-engine/1.0'),
    ],

    'meta' => [
        'access_token' => env('META_ACCESS_TOKEN'),
        'app_id' => env('META_APP_ID'),
        'app_secret' => env('META_APP_SECRET'),
    ],

    'nominatim' => [
        'user_agent' => env('NOMINATIM_USER_AGENT', 'P23MarketingEngine/1.0'),
    ],

    'social_listening' => [
        // Search calls per organisation per day, shared by all its ICPs. A full scan
        // uses up to ~100, so 200 allowed only two scans a day.
        'daily_api_cap' => (int) env('SOCIAL_LISTENING_DAILY_API_CAP', 600),
        // Stage 2 discrete signal-type detection: how many active signal types (from
        // SignalTypeRegistry) get their own dedicated search query per run. Each one
        // is searched across every enabled source, so this directly multiplies API
        // call volume for the run — keep conservative.
        'max_signal_type_queries_per_run' => (int) env('SOCIAL_LISTENING_MAX_SIGNAL_TYPE_QUERIES', 8),
        // Global default for new SocialListeningSetting rows' icp_filter_enabled kill
        // switch (Stage 1 hard filter). Per-org/per-ICP override lives on the setting
        // row itself; this only controls what NEW settings rows default to.
        'icp_filter_enabled_default' => (bool) env('SOCIAL_LISTENING_ICP_FILTER_ENABLED_DEFAULT', true),
        // Per-run budgets. Search calls are spread across query families and
        // sources; the survivor target stops searching early once enough
        // plausible posts are in hand; the enrich cap bounds model calls.
        'max_search_calls_per_run' => (int) env('SOCIAL_LISTENING_MAX_SEARCH_CALLS', 30),
        'survivor_target' => (int) env('SOCIAL_LISTENING_SURVIVOR_TARGET', 45),
        'max_enrich_per_run' => (int) env('SOCIAL_LISTENING_MAX_ENRICH', 25),
        'max_reddit_hydrations_per_run' => (int) env('SOCIAL_LISTENING_MAX_REDDIT_HYDRATIONS', 20),
    ],

    'chat' => [
        'history_window' => (int) env('CHAT_HISTORY_WINDOW', 20),
        'summary_trigger' => (int) env('CHAT_SUMMARY_TRIGGER', 40),
    ],

    /*
    | CRM mailboxes (ported from Factory23): connect Gmail, Microsoft 365,
    | Zoho or any IMAP/SMTP mailbox to email leads from the CRM.
    */

    // Gmail may reuse a Google Calendar OAuth client; its callback stays separate.
    'google_calendar' => [
        'client_id' => env('GOOGLE_CALENDAR_CLIENT_ID'),
        'client_secret' => env('GOOGLE_CALENDAR_CLIENT_SECRET'),
    ],

    'google_mail' => [
        'client_id' => env('GOOGLE_MAIL_CLIENT_ID', env('GOOGLE_CALENDAR_CLIENT_ID')),
        'client_secret' => env('GOOGLE_MAIL_CLIENT_SECRET', env('GOOGLE_CALENDAR_CLIENT_SECRET')),
        'redirect_uri' => env(
            'GOOGLE_MAIL_REDIRECT_URI',
            rtrim((string) env('APP_URL', 'http://localhost'), '/').'/api/v1/email-accounts/oauth/google/callback',
        ),
        'scopes' => array_values(array_filter(array_map('trim', explode(',', (string) env(
            'GOOGLE_MAIL_SCOPES',
            'openid,email,profile,https://www.googleapis.com/auth/gmail.send,https://www.googleapis.com/auth/gmail.modify',
        ))))),
    ],

    'microsoft_mail' => [
        'client_id' => env('MICROSOFT_MAIL_CLIENT_ID'),
        'client_secret' => env('MICROSOFT_MAIL_CLIENT_SECRET'),
        'tenant' => env('MICROSOFT_MAIL_TENANT', 'common'),
        'redirect_uri' => env(
            'MICROSOFT_MAIL_REDIRECT_URI',
            rtrim((string) env('APP_URL', 'http://localhost'), '/').'/api/v1/email-accounts/oauth/microsoft/callback',
        ),
        'scopes' => array_values(array_filter(array_map('trim', explode(',', (string) env(
            'MICROSOFT_MAIL_SCOPES',
            'openid,email,profile,offline_access,https://graph.microsoft.com/Mail.ReadWrite,https://graph.microsoft.com/Mail.Send,https://graph.microsoft.com/User.Read',
        ))))),
    ],

    'zoho_mail' => [
        'client_id' => env('ZOHO_MAIL_CLIENT_ID'),
        'client_secret' => env('ZOHO_MAIL_CLIENT_SECRET'),
        'datacenter' => env('ZOHO_MAIL_DATACENTER', 'com'),
        'redirect_uri' => env(
            'ZOHO_MAIL_REDIRECT_URI',
            rtrim((string) env('APP_URL', 'http://localhost'), '/').'/api/v1/email-accounts/oauth/zoho/callback',
        ),
        'scopes' => array_values(array_filter(array_map('trim', explode(',', (string) env(
            'ZOHO_MAIL_SCOPES',
            'ZohoMail.messages.ALL,ZohoMail.accounts.READ',
        ))))),
    ],

    'email_accounts' => [
        'imap_smtp_enabled' => filter_var(env('EMAIL_IMAP_SMTP_ENABLED', 'true'), FILTER_VALIDATE_BOOL),

        // Outbound SMTP ports the host blocks (DigitalOcean blocks 25, 465, 587).
        // Sends on these ports fail at once with a clear message instead of
        // timing out. Set to "" where outbound SMTP is open.
        'smtp_blocked_ports' => array_values(array_filter(array_map(
            'intval',
            explode(',', (string) env('EMAIL_SMTP_BLOCKED_PORTS', '25,465,587')),
        ))),

        // Per-account option for IMAP/SMTP mailboxes: send CRM email through the
        // platform mailer as "<Name> via P23 Africa" with Reply-To set to the user
        // (a copy goes to their Sent folder over IMAP).
        'platform_send' => [
            'enabled' => filter_var(env('CRM_PLATFORM_SEND_ENABLED', 'true'), FILTER_VALIDATE_BOOL),
            'mailer' => env('CRM_PLATFORM_SEND_MAILER', env('MAIL_MAILER', 'resend')),
            'from_address' => env('CRM_PLATFORM_FROM_ADDRESS', env('MAIL_FROM_ADDRESS', 'crm@p23africa.com')),
            'brand' => env('CRM_PLATFORM_SENDER_BRAND', 'P23 Africa'),
            // Optional reply routing domain (MX → Resend inbound). Empty: send from from_address.
            'reply_domain' => strtolower(trim((string) env('CRM_PLATFORM_REPLY_DOMAIN', ''))),
            'inbound_webhook_secret' => env('RESEND_INBOUND_WEBHOOK_SECRET'),
            'inbound_api_key' => env('RESEND_INBOUND_API_KEY', env('RESEND_API_KEY')),
        ],
    ],

];
