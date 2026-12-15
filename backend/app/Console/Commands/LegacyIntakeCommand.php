<?php

namespace App\Console\Commands;

use App\Services\Customers\AutomationEventRecorder;
use App\Services\Customers\LegacyIntakeService;
use Illuminate\Console\Command;
use Illuminate\Support\Carbon;

class LegacyIntakeCommand extends Command
{
    protected $signature = 'legacy:intake
        {resource?* : Legacy resources to process (default: every enabled one)}
        {--since= : Only records created or updated on/after this date (e.g. 2025-12-01 or "12 months ago")}
        {--dry-run : Report what would happen without writing anything}';

    protected $description = 'Bring P23 Africa website records into the CRM and Customers (idempotent)';

    public function handle(LegacyIntakeService $intake, AutomationEventRecorder $events): int
    {
        $enabled = $intake->enabledResources();
        $resources = $this->argument('resource') ?: $enabled;
        $unknown = array_diff($resources, $enabled);
        if ($unknown !== []) {
            $this->error('Not enabled for intake: '.implode(', ', $unknown).'. Enabled: '.implode(', ', $enabled));

            return self::FAILURE;
        }

        $since = $this->option('since') ? Carbon::parse((string) $this->option('since')) : null;
        $dryRun = (bool) $this->option('dry-run');
        $this->info(($dryRun ? '[dry run] ' : '').'Processing '.implode(', ', $resources).($since ? ' since '.$since->toDateString() : ''));

        $rows = [];
        // Historical records describe the past: they must not enroll anyone in an
        // automation or email reps about old enquiries (owners are still assigned).
        $events->muted(function () use ($resources, $intake, $since, $dryRun, &$rows) {
            foreach ($resources as $resource) {
                $counts = $intake->process($resource, null, $since, $dryRun, notify: false);
                ksort($counts);
                $rows[] = [$resource, $counts === [] ? '—' : collect($counts)->map(fn ($n, $k) => "{$k}: {$n}")->implode(', ')];
            }
        });

        $this->table(['Resource', 'Outcome'], $rows);

        return self::SUCCESS;
    }
}
