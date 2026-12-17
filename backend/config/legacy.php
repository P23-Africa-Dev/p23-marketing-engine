<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Legacy P23 Africa website bridge
    |--------------------------------------------------------------------------
    |
    | The old website (source of truth) pushes changes to
    | POST /api/v1/legacy/webhooks/ingest and exposes a signed pull/action
    | API at {base_url}/api/bridge/v1. Both sides share LEGACY_BRIDGE_SECRET
    | (= BRIDGE_SECRET on the old site).
    |
    */

    'enabled' => (bool) env('LEGACY_BRIDGE_ENABLED', false),

    // e.g. https://p23africa.com  (local XAMPP: http://localhost/P23-Africa/public)
    'base_url' => rtrim((string) env('LEGACY_BASE_URL', ''), '/'),

    'secret' => env('LEGACY_BRIDGE_SECRET'),

    'timeout' => (int) env('LEGACY_BRIDGE_TIMEOUT', 20),

    'max_skew' => (int) env('LEGACY_BRIDGE_MAX_SKEW', 300),

    // Records per page when pulling.
    'page_size' => (int) env('LEGACY_BRIDGE_PAGE_SIZE', 500),

    // Resources the website only offers from a given release on; turn each on once it is deployed there.
    'optional_resources' => [
        'tracked_events' => (bool) env('LEGACY_SYNC_TRACKED_EVENTS', false),
    ],

    // Re-read this many minutes before the last watermark on each
    // reconciliation run, to cover clock skew and in-flight transactions.
    'reconcile_overlap_minutes' => (int) env('LEGACY_RECONCILE_OVERLAP_MINUTES', 5),

];
