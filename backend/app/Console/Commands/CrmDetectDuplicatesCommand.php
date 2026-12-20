<?php

namespace App\Console\Commands;

use App\Services\Crm\CrmDuplicateService;
use App\Services\Notification\OperationalAlerts;
use App\Support\OrgContext;
use Illuminate\Console\Command;

class CrmDetectDuplicatesCommand extends Command
{
    protected $signature = 'crm:detect-duplicates';

    protected $description = 'Find leads sharing an email or phone and tell admins about new pairs to review';

    public function handle(CrmDuplicateService $duplicates, OperationalAlerts $alerts): int
    {
        $org = OrgContext::workspace();
        OrgContext::set($org);
        $found = $duplicates->detect();
        $alerts->duplicatesFound((int) $org->id, $found);
        $this->info($found.' new possible duplicates.');

        return self::SUCCESS;
    }
}
