<?php

namespace App\Console\Commands;

use App\Legacy\LegacyResources;
use App\Legacy\Sync\LegacySyncService;
use Illuminate\Console\Command;
use Throwable;

class LegacyReconcileCommand extends Command
{
    protected $signature = 'legacy:reconcile
        {resource?* : Resources to reconcile (default: all)}
        {--prune-missing : Also soft-delete mirror rows whose source id no longer exists}';

    protected $description = 'Pull changes from the P23 Africa website since the last sync (safety net for webhooks)';

    public function handle(LegacySyncService $sync): int
    {
        if (! config('legacy.enabled')) {
            $this->warn('Legacy bridge is disabled (LEGACY_BRIDGE_ENABLED=false).');

            return self::SUCCESS;
        }

        $resources = $this->argument('resource') ?: LegacyResources::keys();
        $failed = false;

        foreach ($resources as $resource) {
            try {
                $result = $sync->reconcile($resource);
                $pruned = $this->option('prune-missing') ? $sync->pruneMissing($resource) : 0;

                $this->line(sprintf(
                    '%-28s %s%d written, %d deleted%s',
                    $resource,
                    $result['backfilled'] ? '[backfill] ' : '',
                    $result['written'],
                    $result['deleted'],
                    $pruned ? ", {$pruned} pruned" : '',
                ));
            } catch (Throwable $e) {
                if (LegacySyncService::notOnWebsiteYet($e)) {
                    $this->line(sprintf('%-28s not on the website yet (skipped)', $resource));

                    continue;
                }
                $failed = true;
                $this->error(sprintf('%-28s %s', $resource, $e->getMessage()));
            }
        }

        return $failed ? self::FAILURE : self::SUCCESS;
    }
}
