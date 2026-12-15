<?php

namespace App\Jobs;

use App\Services\Customers\LegacyIntakeService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

/**
 * Runs the legacy intake for records the bridge just mirrored, off the
 * webhook's request so the old site's push stays fast.
 */
class ProcessLegacyIntakeJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;

    public int $timeout = 300;

    /**
     * @param  list<int>  $legacyIds
     */
    public function __construct(public string $resource, public array $legacyIds)
    {
        $this->onQueue('default');
        $this->afterCommit();
    }

    public function handle(LegacyIntakeService $intake): void
    {
        $intake->process($this->resource, $this->legacyIds);
    }
}
