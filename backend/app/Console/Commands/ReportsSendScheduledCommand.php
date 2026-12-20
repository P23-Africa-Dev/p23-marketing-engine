<?php

namespace App\Console\Commands;

use App\Services\Reports\ReportService;
use Illuminate\Console\Command;

class ReportsSendScheduledCommand extends Command
{
    protected $signature = 'reports:send-scheduled {--prune : Also remove report files older than the history period}';

    protected $description = 'Email the scheduled reports that are due, and optionally prune old report files';

    public function handle(ReportService $reports): int
    {
        $c = $reports->sendDue();
        $this->info("Scheduled reports: {$c['sent']} sent, {$c['failed']} failed.");
        if ($this->option('prune')) {
            $this->info($reports->prune().' old report files removed.');
        }

        return self::SUCCESS;
    }
}
