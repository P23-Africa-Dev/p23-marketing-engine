<?php

namespace App\Console\Commands;

use App\Legacy\LegacyResources;
use App\Legacy\Sync\LegacySyncService;
use Illuminate\Console\Command;
use Throwable;

class LegacyBackfillCommand extends Command
{
    protected $signature = 'legacy:backfill {resource?* : Resources to import (default: all)}';

    protected $description = 'Full import of P23 Africa website data into the legacy mirror';

    public function handle(LegacySyncService $sync): int
    {
        $resources = $this->argument('resource') ?: LegacyResources::keys();
        $unknown = array_diff($resources, LegacyResources::keys());

        if ($unknown !== []) {
            $this->error('Unknown resource(s): '.implode(', ', $unknown));

            return self::FAILURE;
        }

        $failed = false;

        foreach ($resources as $resource) {
            $this->components->task($resource, function () use ($sync, $resource, &$failed) {
                try {
                    $written = $sync->backfill($resource);
                    $this->line("  <fg=gray>{$written} record(s)</>");

                    return true;
                } catch (Throwable $e) {
                    $failed = true;
                    $this->line('  <fg=red>'.$e->getMessage().'</>');

                    return false;
                }
            });
        }

        return $failed ? self::FAILURE : self::SUCCESS;
    }
}
