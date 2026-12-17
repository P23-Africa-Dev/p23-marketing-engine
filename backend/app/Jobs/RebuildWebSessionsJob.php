<?php

namespace App\Jobs;

use App\Services\Analytics\LeadVisitMatcher;
use App\Services\Analytics\WebSessionBuilder;
use Carbon\CarbonImmutable;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

/**
 * After new page visits are mirrored: rebuild the web sessions they belong to,
 * then retry matching recent website leads to their sessions.
 */
class RebuildWebSessionsJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;

    public int $timeout = 900;

    public function __construct(public string $from)
    {
        $this->onQueue('default');
        $this->afterCommit();
    }

    public function handle(WebSessionBuilder $builder, LeadVisitMatcher $matcher): void
    {
        $builder->rebuild(CarbonImmutable::parse($this->from, 'UTC'));
        $matcher->run();
    }
}
