<?php

/*
|--------------------------------------------------------------------------
| WhatsApp Business (Meta Cloud API)
|--------------------------------------------------------------------------
|
| One WhatsApp number for the whole workspace. Credentials live in the
| environment only (never in the database). The engine is the number's
| webhook receiver; every raw event is relayed to the old P23 Africa site
| (same body, same signature header) while its inbox is still in use.
|
*/

$relayUrl = trim((string) env('WHATSAPP_RELAY_URL', ''));

return [

    // Off unless switched on and the number, token and app secret are set.
    'enabled' => (bool) env('WHATSAPP_ENABLED', false),

    'phone_number_id' => env('WHATSAPP_PHONE_NUMBER_ID'),
    'business_account_id' => env('WHATSAPP_BUSINESS_ACCOUNT_ID'),
    'access_token' => env('WHATSAPP_ACCESS_TOKEN'),

    // Meta app secret: signs every webhook (X-Hub-Signature-256).
    'app_secret' => env('WHATSAPP_APP_SECRET', env('WHATSAPP_WEBHOOK_SECRET')),
    'verify_token' => env('WHATSAPP_VERIFY_TOKEN'),

    'graph_version' => env('WHATSAPP_GRAPH_VERSION', 'v25.0'),
    'base_url' => rtrim((string) env('WHATSAPP_BASE_URL', 'https://graph.facebook.com'), '/'),
    'timeout' => (int) env('WHATSAPP_HTTP_TIMEOUT', 20),

    // Forward raw webhook events to the old site's receiver.
    'relay_url' => $relayUrl !== '' ? $relayUrl : null,
    'relay_enabled' => (bool) env('WHATSAPP_RELAY_ENABLED', $relayUrl !== ''),

    // "default" works with any worker. Once the droplet's queue worker also
    // listens on "whatsapp" (see deploy/droplet), set WHATSAPP_QUEUE_NAME=whatsapp
    // so WhatsApp jobs never wait behind slower ones.
    'queue' => env('WHATSAPP_QUEUE_NAME', 'default'),

    // Automatic welcome message to website enquiries.
    'greeting' => [
        'daily_cap' => (int) env('WHATSAPP_GREETING_DAILY_CAP', 200),
        // A number that already got a welcome within this many days is not messaged again.
        'cooldown_days' => (int) env('WHATSAPP_GREETING_COOLDOWN_DAYS', 30),
        // Only fresh enquiries are greeted (matches the rep email's freshness rule).
        'max_age_hours' => (int) env('WHATSAPP_GREETING_MAX_AGE_HOURS', 48),
    ],

    // Email the rep about a reply only when the chat was quiet this long.
    'reply_notify_quiet_minutes' => (int) env('WHATSAPP_REPLY_NOTIFY_QUIET_MINUTES', 120),

    // A new timeline entry for inbound messages after this much silence.
    'timeline_burst_minutes' => 30,

    // Inbound words that opt the number out of every future message.
    'opt_out_keywords' => ['stop', 'unsubscribe', 'stop all', 'opt out', 'optout'],

    'media_disk' => env('WHATSAPP_MEDIA_DISK', 'local'),

    'webhook_retention_days' => (int) env('WHATSAPP_WEBHOOK_RETENTION_DAYS', 30),

    // Built-in utility template sent to new website enquiries.
    'starter_template' => [
        'name' => 'p23_enquiry_received',
        'language' => 'en',
        'category' => 'UTILITY',
        'body' => 'Hi {{1}}, thanks for contacting P23 Africa about {{2}}. Your enquiry is with our team. Is WhatsApp a good place to continue the conversation? Just reply here with any questions.',
        'examples' => ['Ama', 'market entry into Nigeria'],
        'buttons' => ['Yes, chat here', 'Book a call'],
        'variable_map' => ['1' => 'first_name', '2' => 'enquiry_topic'],
    ],

];
