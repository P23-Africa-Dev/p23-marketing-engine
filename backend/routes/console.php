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

// Website forms left unfinished become CRM leads after the abandon delay (Settings).
Schedule::command('legacy:abandoned-drafts')
    ->everyFifteenMinutes()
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

/*
| CRM mailboxes — pull new mail for every connected account so lead
| conversations stay current (sends are pushed immediately).
*/
Schedule::command('crm:sync-gmail')
    ->everyTenMinutes()
    ->withoutOverlapping(30);

/*
| Customers — time moves health and status (renewals approach, silence grows),
| fires renewal-window / inactivity automation events, then stores the KPI
| snapshot the Customers page trends compare against.
*/
Schedule::command('customers:recompute-health')
    ->dailyAt('02:30')
    ->withoutOverlapping(60);

Schedule::command('customers:snapshot-metrics')
    ->dailyAt('23:55')
    ->withoutOverlapping(30);

/*
| WhatsApp — refresh the number's quality rating (pauses automatic welcomes
| on a red rating) and mirror templates; prune raw webhook copies.
*/
Schedule::command('whatsapp:sync')
    ->hourly()
    ->withoutOverlapping(30)
    ->when(fn () => (bool) config('whatsapp.enabled'));

Schedule::command('whatsapp:prune')
    ->dailyAt('03:40')
    ->withoutOverlapping(30);

/*
| Website analytics — page visits are grouped into sessions as they sync
| (RebuildWebSessionsJob); this nightly pass rebuilds the last two days and
| re-matches recent website leads, as a safety net.
*/
Schedule::command('analytics:build-sessions --since='.now()->subDays(2)->toDateString())
    ->dailyAt('03:50')
    ->withoutOverlapping(60);

/*
| P23's own social accounts — an hourly check queues a sync (last few days,
| as platforms revise recent figures) for each account whose interval has
| passed: every 3 hours, X daily (Settings → Social account analytics).
*/
Schedule::command('social-accounts:sync --due')
    ->hourlyAt(20)
    ->withoutOverlapping(60);

/*
| Email Automation — enrol leads that match a trigger sequence and send the
| sequence emails that are due (send window and frequency cap in Settings →
| Email automation). Replies, unsubscribes and lost leads stop a sequence.
*/
Schedule::command('email-sequences:run')
    ->everyFiveMinutes()
    ->withoutOverlapping(15);

/*
| Reports — email each scheduled report when it is due (weekly or monthly,
| at the hour set on the report); once a day also drop files older than the
| history period (Settings → Reports).
*/
Schedule::command('reports:send-scheduled')
    ->hourlyAt(5)
    ->withoutOverlapping(30);
Schedule::command('reports:send-scheduled --prune')
    ->dailyAt('02:40')
    ->withoutOverlapping(30);

/*
| Insights — each morning, find the metrics that moved outside their normal
| range the day before and alert admins and supervisors; every 15 minutes,
| alert the owner of a lead still waiting past the response-time target;
| hourly, send the weekly digest when it is the day and hour set in
| Settings → Insights.
*/
Schedule::command('insights:detect-anomalies')
    ->dailyAt('05:30')
    ->withoutOverlapping(30);
Schedule::command('insights:speed-to-lead-alerts')
    ->everyFifteenMinutes()
    ->withoutOverlapping(10);
Schedule::command('insights:weekly-digest')
    ->hourlyAt(0)
    ->withoutOverlapping(30);

// Possible duplicate leads (same email or phone): record new pairs for review
// and tell admins and supervisors, instead of waiting for someone to open
// the Duplicates page.
Schedule::command('crm:detect-duplicates')
    ->hourlyAt(20)
    ->withoutOverlapping(30);
