<?php

namespace App\Console\Commands;

use App\Services\Customers\LegacyIntakeService;
use Illuminate\Console\Command;

/**
 * Turns website forms left unfinished (readiness assessments, contact forms)
 * into CRM leads once the abandon delay has passed. Scheduled every 15 minutes.
 */
class LegacyAbandonedDraftsCommand extends Command
{
    protected $signature = 'legacy:abandoned-drafts';

    protected $description = 'Create CRM leads from website forms left unfinished (after the abandon delay in Settings)';

    public function handle(LegacyIntakeService $intake): int
    {
        foreach (['quiz_drafts', 'contact_drafts'] as $resource) {
            $ids = $intake->abandonedDraftIds($resource);
            $counts = $ids === [] ? [] : $intake->process($resource, $ids);
            ksort($counts);
            $this->line($resource.': '.(count($ids) ? json_encode($counts) : 'nothing due'));
        }

        return self::SUCCESS;
    }
}
