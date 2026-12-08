<?php

namespace App\Console\Commands;

use App\Legacy\BridgeClient;
use App\Legacy\LegacyResources;
use App\Models\Legacy\LegacySyncState;
use Illuminate\Console\Command;
use Throwable;

class LegacyStatusCommand extends Command
{
    protected $signature = 'legacy:status';

    protected $description = 'Compare the legacy mirror with the P23 Africa website';

    public function handle(): int
    {
        try {
            $ping = app(BridgeClient::class)->get('ping');
            $this->info(sprintf(
                'Old site reachable (%s, server time %s, outbox: %d pending / %d failed).',
                $ping['app'] ?? '?',
                $ping['server_time'] ?? '?',
                $ping['outbox']['pending'] ?? 0,
                $ping['outbox']['failed'] ?? 0,
            ));
        } catch (Throwable $e) {
            $this->error('Old site NOT reachable: '.$e->getMessage());
        }

        $states = LegacySyncState::query()->get()->keyBy('resource');

        $this->table(
            ['Resource', 'Mirrored', 'Watermark', 'Last webhook', 'Last reconcile', 'Error'],
            collect(LegacyResources::keys())->map(function (string $resource) use ($states) {
                $state = $states->get($resource);
                $model = LegacyResources::model($resource);

                return [
                    $resource,
                    $model::query()->count(),
                    $state?->watermark ?? '—',
                    $state?->last_webhook_at?->diffForHumans() ?? '—',
                    $state?->last_reconciled_at?->diffForHumans() ?? '—',
                    $state?->last_error ? mb_strimwidth($state->last_error, 0, 60, '…') : '',
                ];
            })->all(),
        );

        return self::SUCCESS;
    }
}
