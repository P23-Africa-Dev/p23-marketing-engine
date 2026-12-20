<?php

namespace App\Console\Commands;

use App\Models\User;
use App\Notifications\WeeklyDigestNotification;
use App\Services\Insights\WeeklyDigest;
use App\Support\OrgContext;
use App\Support\Roles;
use Carbon\CarbonImmutable;
use Illuminate\Console\Command;

class InsightsWeeklyDigestCommand extends Command
{
    protected $signature = 'insights:weekly-digest {--force : Send even when the digest is switched off or it is not the digest hour}';

    protected $description = 'Email the weekly digest to admins and supervisors (Settings → Insights)';

    public function handle(WeeklyDigest $digest): int
    {
        if (! $this->option('force')) {
            $now = CarbonImmutable::now((string) config('reporting.schedule_timezone', 'UTC'));
            if (! config('insights.enabled') || ! config('insights.digest.enabled') || $now->dayOfWeekIso !== (int) config('insights.digest.day') || $now->hour !== (int) config('insights.digest.hour')) {
                return self::SUCCESS;
            }
        }
        $org = OrgContext::workspace();
        OrgContext::set($org);
        $data = $digest->build($org->id);
        $users = User::query()->role([Roles::ADMIN, Roles::SUPERVISOR])->where('status', User::STATUS_ACTIVE)->whereNotNull('email')->get();
        foreach ($users as $user) {
            $user->notify(new WeeklyDigestNotification($data));
        }
        $this->info('Weekly digest sent to '.$users->count().' people.');

        return self::SUCCESS;
    }
}
