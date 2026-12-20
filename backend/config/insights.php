<?php

/*
| Insights (/insights, the "What changed" alerts and the weekly digest).
| Every value here is editable in Settings → Insights.
*/
return [
    // Anomaly alerts: yesterday against the trailing baseline, by robust z-score.
    'anomaly' => [
        'baseline_days' => (int) env('INSIGHTS_ANOMALY_BASELINE_DAYS', 28),
        'threshold' => (string) env('INSIGHTS_ANOMALY_THRESHOLD', '3'),
        'min_count' => (int) env('INSIGHTS_ANOMALY_MIN_COUNT', 10),
        'country_limit' => 8,
    ],

    // Speed to lead: the response-time target, and who is alerted when it is missed.
    'speed_to_lead' => [
        'sla_hours' => (int) env('INSIGHTS_SLA_HOURS', 4),
        'alert_hot_only' => (bool) env('INSIGHTS_SLA_ALERT_HOT_ONLY', true),
    ],

    // Pipeline velocity: an open lead with no stage change for this long is stalled.
    'velocity' => [
        'stalled_days' => (int) env('INSIGHTS_STALLED_DAYS', 21),
    ],

    // Demand map: a country is "rising" when visits grow this much on the previous period.
    'demand' => [
        'rising_percent' => (int) env('INSIGHTS_RISING_PERCENT', 25),
        'min_sessions' => (int) env('INSIGHTS_DEMAND_MIN_SESSIONS', 20),
    ],

    // Weekly digest email to admins and supervisors (reporting.schedule_timezone).
    'digest' => [
        'enabled' => (bool) env('INSIGHTS_DIGEST_ENABLED', true),
        'day' => (string) env('INSIGHTS_DIGEST_DAY', '1'),
        'hour' => (int) env('INSIGHTS_DIGEST_HOUR', 8),
    ],
];
