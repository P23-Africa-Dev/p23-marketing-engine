<?php

/*
| P23's own social accounts (Settings → Connected social accounts).
|
| One developer app per provider; its keys go in .env (see
| docs/social-accounts-setup.md). Each callback URL below must be registered
| in that app exactly as shown on the Settings page.
|
| Metric names a provider no longer offers are skipped (and reported on the
| account) instead of failing the sync, so they can be changed here without code.
*/

$callback = fn (string $provider) => rtrim((string) env('APP_URL', 'http://localhost'), '/')."/api/v1/social-accounts/oauth/{$provider}/callback";

return [
    // Days fetched on the first sync, and on each scheduled sync (late platform data is overwritten).
    'initial_days' => (int) env('SOCIAL_ACCOUNTS_INITIAL_DAYS', 90),
    'daily_days' => (int) env('SOCIAL_ACCOUNTS_DAILY_DAYS', 7),
    // How often each connected account is synced (an hourly check syncs those that are due).
    // X bills every post read, so it has its own, longer interval.
    'sync_every_hours' => (int) env('SOCIAL_ACCOUNTS_SYNC_EVERY_HOURS', 3),
    'x_sync_every_hours' => (int) env('SOCIAL_ACCOUNTS_X_SYNC_EVERY_HOURS', 24),
    // Recent posts kept per account (with their latest lifetime figures).
    'max_posts' => (int) env('SOCIAL_ACCOUNTS_MAX_POSTS', 50),
    // An account with no posts and no views in this many days is shown as quiet (true zeros).
    'idle_days' => (int) env('SOCIAL_ACCOUNTS_IDLE_DAYS', 90),
    // Platform pages split "Measured on p23africa.com" from "From your account" (off = the previous layout).
    'split_layout' => (bool) env('SOCIAL_ACCOUNTS_SPLIT_LAYOUT', true),
    // Content insights (best format, day and time) appear once an account has this many synced posts.
    'insights_min_posts' => (int) env('SOCIAL_ACCOUNTS_INSIGHTS_MIN_POSTS', 10),
    // Alerts emailed after each sync to the people who can manage social accounts.
    'alerts' => [
        'enabled' => (bool) env('SOCIAL_ACCOUNTS_ALERTS', true),
        'follower_drop_pct' => (int) env('SOCIAL_ACCOUNTS_ALERT_FOLLOWER_DROP_PCT', 10),
        'post_multiple' => (int) env('SOCIAL_ACCOUNTS_ALERT_POST_MULTIPLE', 3),
        'token_days' => (int) env('SOCIAL_ACCOUNTS_ALERT_TOKEN_DAYS', 7),
    ],

    'providers' => [
        'meta' => [
            'label' => 'Meta (Facebook Page & Instagram)',
            'platforms' => ['facebook', 'instagram'],
            'client_id' => env('META_APP_ID'),
            'client_secret' => env('META_APP_SECRET'),
            // Facebook Login for Business configuration id (optional; replaces the scope list when set).
            'config_id' => env('META_LOGIN_CONFIG_ID'),
            'graph_version' => env('META_GRAPH_VERSION', 'v24.0'),
            'authorize_url' => 'https://www.facebook.com/{version}/dialog/oauth',
            'scopes' => ['pages_show_list', 'pages_read_engagement', 'read_insights', 'instagram_basic', 'instagram_manage_insights', 'business_management'],
            'redirect_uri' => env('META_SOCIAL_REDIRECT_URI', $callback('meta')),
        ],
        'google' => [
            'label' => 'YouTube',
            'platforms' => ['youtube'],
            'client_id' => env('YOUTUBE_CLIENT_ID', env('GOOGLE_MAIL_CLIENT_ID', env('GOOGLE_CALENDAR_CLIENT_ID'))),
            'client_secret' => env('YOUTUBE_CLIENT_SECRET', env('GOOGLE_MAIL_CLIENT_SECRET', env('GOOGLE_CALENDAR_CLIENT_SECRET'))),
            'authorize_url' => 'https://accounts.google.com/o/oauth2/v2/auth',
            'token_url' => 'https://oauth2.googleapis.com/token',
            'scopes' => ['https://www.googleapis.com/auth/youtube.readonly', 'https://www.googleapis.com/auth/yt-analytics.readonly'],
            'redirect_uri' => env('YOUTUBE_REDIRECT_URI', $callback('google')),
        ],
        'linkedin' => [
            'label' => 'LinkedIn Page',
            'platforms' => ['linkedin'],
            'client_id' => env('LINKEDIN_CLIENT_ID'),
            'client_secret' => env('LINKEDIN_CLIENT_SECRET'),
            // LinkedIn retires each monthly API version after about a year.
            'api_version' => env('LINKEDIN_API_VERSION', '202611'),
            'authorize_url' => 'https://www.linkedin.com/oauth/v2/authorization',
            'token_url' => 'https://www.linkedin.com/oauth/v2/accessToken',
            'scopes' => ['r_organization_social', 'rw_organization_admin', 'r_organization_followers'],
            'redirect_uri' => env('LINKEDIN_REDIRECT_URI', $callback('linkedin')),
        ],
        'x' => [
            'label' => 'X (Twitter)',
            'platforms' => ['x'],
            'client_id' => env('X_CLIENT_ID'),
            'client_secret' => env('X_CLIENT_SECRET'),
            'authorize_url' => 'https://x.com/i/oauth2/authorize',
            'token_url' => 'https://api.x.com/2/oauth2/token',
            'scopes' => ['tweet.read', 'users.read', 'offline.access'],
            'pkce' => true,
            'redirect_uri' => env('X_REDIRECT_URI', $callback('x')),
        ],
        'tiktok' => [
            'label' => 'TikTok',
            'platforms' => ['tiktok'],
            'client_id' => env('TIKTOK_CLIENT_KEY'),
            'client_secret' => env('TIKTOK_CLIENT_SECRET'),
            'authorize_url' => 'https://www.tiktok.com/v2/auth/authorize/',
            'token_url' => 'https://open.tiktokapis.com/v2/oauth/token/',
            'scopes' => ['user.info.basic', 'user.info.profile', 'user.info.stats', 'video.list'],
            'redirect_uri' => env('TIKTOK_REDIRECT_URI', $callback('tiktok')),
        ],
    ],

    /*
    | Daily account metrics, by platform: our metric => the platform's metric.
    | Normalised names: views (times content was shown), reach (distinct
    | accounts), engagements, link_clicks, follower_gain, watch_minutes.
    */
    'metrics' => [
        'facebook' => [
            'views' => 'page_media_view',
            'reach' => 'page_total_media_view_unique',
            'engagements' => 'page_post_engagements',
            'follower_gain' => 'page_daily_follows_unique',
        ],
        'instagram' => [
            // Fetched one day at a time as totals (metric_type=total_value).
            'views' => 'views',
            'reach' => 'reach',
            'engagements' => 'total_interactions',
            'link_clicks' => 'website_clicks',
            'profile_views' => 'profile_views',
            // period=day series of new followers.
            'follower_gain' => 'follower_count',
        ],
    ],

    /*
    | How each platform's period figures are counted (shown in the ⓘ hints):
    |  - daily: the platform reports account totals per day.
    |  - posts: the platform only reports lifetime figures per post, so a period
    |    counts the posts published in it.
    */
    'counting' => [
        'facebook' => 'daily', 'instagram' => 'daily', 'linkedin' => 'daily', 'youtube' => 'daily',
        'x' => 'posts', 'tiktok' => 'posts',
    ],

    // What each platform calls "views" in its own app.
    'views_label' => [
        'facebook' => 'Views', 'instagram' => 'Views', 'linkedin' => 'Impressions', 'youtube' => 'Video views',
        'x' => 'Impressions', 'tiktok' => 'Video views',
    ],
];
