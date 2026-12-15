<?php

namespace App\Console\Commands;

use App\Services\Customers\CustomerMetricsService;
use App\Support\OrgContext;
use Illuminate\Console\Command;

class CustomersSnapshotMetricsCommand extends Command
{
    protected $signature = 'customers:snapshot-metrics';

    protected $description = 'Store today\'s customer KPIs (the Customers page trends compare against these)';

    public function handle(CustomerMetricsService $metrics): int
    {
        $snapshot = $metrics->snapshot(OrgContext::workspace()->id);
        $this->info("Snapshot {$snapshot->date->toDateString()}: {$snapshot->total} customers, {$snapshot->active} active.");

        return self::SUCCESS;
    }
}
