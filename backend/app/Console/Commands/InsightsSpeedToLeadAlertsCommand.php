<?php

namespace App\Console\Commands;

use App\Services\Insights\InsightAlerts;
use App\Support\OrgContext;
use Illuminate\Console\Command;

class InsightsSpeedToLeadAlertsCommand extends Command
{
    protected $signature = 'insights:speed-to-lead-alerts';

    protected $description = 'Alert owners of leads still waiting for a first response past the target';

    public function handle(InsightAlerts $alerts): int
    {
        OrgContext::set(OrgContext::workspace());
        $this->info($alerts->speedToLead().' leads alerted.');

        return self::SUCCESS;
    }
}
