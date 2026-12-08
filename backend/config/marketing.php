<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Workspace
    |--------------------------------------------------------------------------
    |
    | The single virtual organization returned to the frontend.
    |
    */

    'organization' => [
        'id' => (int) env('MARKETING_ORG_ID', 1),
        'name' => env('MARKETING_ORG_NAME', 'P23 Africa'),
        'slug' => env('MARKETING_ORG_SLUG', 'p23-africa'),
    ],

    /*
    |--------------------------------------------------------------------------
    | Frontend
    |--------------------------------------------------------------------------
    |
    | Used to build links in emails (e.g. password reset).
    |
    */

    'frontend_url' => rtrim((string) env('FRONTEND_URL', 'http://localhost:3000'), '/'),

    /*
    |--------------------------------------------------------------------------
    | API tokens
    |--------------------------------------------------------------------------
    */

    'token_name' => 'marketing-engine',

    // Days before a personal access token expires (null = never).
    'token_ttl_days' => env('AUTH_TOKEN_TTL_DAYS', 30),

];
