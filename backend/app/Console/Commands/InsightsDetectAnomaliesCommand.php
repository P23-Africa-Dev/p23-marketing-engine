<?php

namespace App\Console\Commands;

use App\Services\Insights\InsightAlerts;
use App\Support\OrgContext;
use Carbon\CarbonImmutable;
use Illuminate\Console\Command;

class InsightsDetectAnomaliesCommand extends Command
{
    protected $signature = 'insights:detect-anomalies {--day= : The UTC day to check (Y-m-d); default yesterday}';

    protected $description = 'Find the metrics that moved outside their normal range and alert admins and supervisors';

    public function handle(InsightAlerts $alerts): int
    {
        OrgContext::set(OrgContext::workspace());
        $day = $this->option('day') ? CarbonImmutable::parse((string) $this->option('day'), 'UTC') : CarbonImmutable::now('UTC')->subDay();
        $found = $alerts->detectAndNotify($day->startOfDay());
        $this->info($found->count().' anomalies on '.$day->toDateString().'.');

        return self::SUCCESS;
    }
}
