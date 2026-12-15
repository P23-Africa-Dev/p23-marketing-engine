<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Log;

/**
 * One-time data import, run by the deploy's `migrate --force`:
 *  - customers:backfill: every CRM deal already won becomes a customer.
 *  - legacy:intake for the last 12 months of P23 Africa website records
 *    (contact forms, consultations, NOEL54, Funding Directory, event signals).
 *
 * Both commands are idempotent, write no automation events and send no
 * emails (owners are still assigned). A failure is logged and never blocks
 * the deploy; re-run the commands by hand if needed.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (app()->runningUnitTests()) {
            return;
        }

        foreach ([
            'customers:backfill' => [],
            'legacy:intake' => ['--since' => now()->subMonths(12)->toDateString()],
        ] as $command => $arguments) {
            try {
                Artisan::call($command, $arguments);
                Log::info("Customers data import: {$command} finished", ['output' => Artisan::output()]);
            } catch (Throwable $e) {
                Log::error("Customers data import: {$command} failed", ['error' => $e->getMessage()]);
            }
        }
    }

    public function down(): void
    {
        // Data import only; the imported rows are removed with the customers tables.
    }
};
