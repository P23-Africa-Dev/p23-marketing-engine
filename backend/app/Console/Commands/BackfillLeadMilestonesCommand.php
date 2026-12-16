<?php

namespace App\Console\Commands;

use App\Services\Reporting\LeadMilestones;
use Illuminate\Console\Command;

class BackfillLeadMilestonesCommand extends Command
{
    protected $signature = 'reporting:backfill-lead-milestones';

    protected $description = 'Fill each CRM lead\'s acquired, engaged and qualified dates from its history (idempotent)';

    public function handle(LeadMilestones $milestones): int
    {
        $counts = $milestones->backfill();
        $this->table(array_keys($counts), [array_values($counts)]);

        return self::SUCCESS;
    }
}
