<?php

use Illuminate\Support\Facades\Schedule;

/*
| Legacy P23 Africa mirror — safety net for missed webhooks.
| Runs in the marketing-scheduler container (`php artisan schedule:work`).
*/
Schedule::command('legacy:reconcile')
    ->everyTenMinutes()
    ->withoutOverlapping(30)
    ->when(fn () => (bool) config('legacy.enabled'));

Schedule::command('legacy:reconcile --prune-missing')
    ->dailyAt('03:15')
    ->withoutOverlapping(60)
    ->when(fn () => (bool) config('legacy.enabled'));

/*
| Social Listening — scan each active ICP when its cadence (14/30 days) is due.
*/
Schedule::command('social-listening:dispatch-due')
    ->dailyAt('03:00')
    ->withoutOverlapping(60);
