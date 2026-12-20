<?php

/*
 * Email Automation guardrails. Tunable in Settings → Email automation
 * (App\Support\Settings\SettingsRegistry); these are the defaults.
 */
return [
    // Emails only go out between these hours (24-hour clock) in this time zone…
    'send_window' => [
        'timezone' => env('EMAIL_AUTOMATION_TIMEZONE', 'Africa/Lagos'),
        'start_hour' => 9,
        'end_hour' => 17,
        // …and not on Saturdays or Sundays.
        'weekdays_only' => true,
    ],

    // At most one automated email per contact in this many hours, across every sequence.
    'frequency_cap_hours' => 48,

    // Most emails one run of email-sequences:run sends (it runs every five minutes).
    'max_sends_per_run' => 100,
];
