<?php

namespace App\Console\Commands;

use App\Models\Crm\CrmLead;
use App\Services\Customers\AutomationEventRecorder;
use App\Services\Customers\CustomerConversionService;
use Illuminate\Console\Command;
use Throwable;

class CustomersBackfillCommand extends Command
{
    protected $signature = 'customers:backfill {--dry-run : Count the won deals without creating customers}';

    protected $description = 'Create customers from every CRM deal already in a won stage (idempotent)';

    public function handle(CustomerConversionService $conversion, AutomationEventRecorder $events): int
    {
        $query = CrmLead::query()->whereNotNull('converted_at')->orderBy('converted_at');
        $total = (clone $query)->count();

        if ($this->option('dry-run')) {
            $this->info("{$total} won deal(s) would be synced to customers.");

            return self::SUCCESS;
        }

        $failed = 0;
        // Historical conversions must not enroll anyone in an automation.
        $events->muted(function () use ($query, $conversion, &$failed) {
            $query->chunkById(200, function ($leads) use ($conversion, &$failed) {
                foreach ($leads as $lead) {
                    try {
                        $conversion->convert($lead);
                    } catch (Throwable $e) {
                        $failed++;
                        $this->error("Lead {$lead->id}: {$e->getMessage()}");
                    }
                }
            });
        });

        $this->info(sprintf('Synced %d won deal(s) to customers%s.', $total - $failed, $failed ? ", {$failed} failed" : ''));

        return $failed ? self::FAILURE : self::SUCCESS;
    }
}
