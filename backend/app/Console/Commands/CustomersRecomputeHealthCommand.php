<?php

namespace App\Console\Commands;

use App\Services\Customers\CustomerNightlyService;
use Illuminate\Console\Command;

class CustomersRecomputeHealthCommand extends Command
{
    protected $signature = 'customers:recompute-health';

    protected $description = 'Recompute customer health and status, expire ended terms, and fire renewal/inactivity automation events';

    public function handle(CustomerNightlyService $nightly): int
    {
        $stats = $nightly->run();
        $this->info(sprintf(
            '%d customers recomputed, %d engagements expired, %d renewal and %d inactivity events.',
            $stats['customers'], $stats['expired'], $stats['renewal_events'], $stats['inactivity_events'],
        ));

        return self::SUCCESS;
    }
}
