<?php

namespace App\Console\Commands;

use App\Services\Analytics\LeadVisitMatcher;
use App\Services\Analytics\WebSessionBuilder;
use Carbon\CarbonImmutable;
use Illuminate\Console\Command;

class AnalyticsBuildSessionsCommand extends Command
{
    protected $signature = 'analytics:build-sessions
        {--since= : Rebuild sessions from this date/time (UTC); default: everything}
        {--skip-match : Do not re-match website leads to sessions}';

    protected $description = 'Build website sessions from the mirrored page visits and match website leads to them';

    public function handle(WebSessionBuilder $builder, LeadVisitMatcher $matcher): int
    {
        $since = $this->option('since') ? CarbonImmutable::parse((string) $this->option('since'), 'UTC') : null;
        $this->info('Building sessions'.($since ? ' since '.$since->toDateTimeString() : ' from every visit').'…');
        $written = $builder->rebuild($since);
        $this->info("{$written} sessions written.");

        if (! $this->option('skip-match')) {
            $counts = $matcher->run(all: $since === null);
            $this->info("Website leads: {$counts['matched']} matched to a visit, {$counts['unmatched']} unmatched.");
        }

        return self::SUCCESS;
    }
}
