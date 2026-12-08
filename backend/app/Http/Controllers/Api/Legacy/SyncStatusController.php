<?php

namespace App\Http\Controllers\Api\Legacy;

use App\Http\Controllers\Controller;
use App\Legacy\LegacyResources;
use App\Models\Legacy\LegacySyncState;
use Illuminate\Http\JsonResponse;

class SyncStatusController extends Controller
{
    /**
     * GET /api/v1/legacy/sync-status — powers the "Synced x min ago" badge.
     */
    public function __invoke(): JsonResponse
    {
        $states = LegacySyncState::query()->get()->keyBy('resource');

        $resources = collect(LegacyResources::keys())->map(function (string $resource) use ($states) {
            $state = $states->get($resource);
            $model = LegacyResources::model($resource);

            return [
                'resource' => $resource,
                'records' => $model::query()->count(),
                'last_webhook_at' => $state?->last_webhook_at?->toIso8601String(),
                'last_reconciled_at' => $state?->last_reconciled_at?->toIso8601String(),
                'last_backfill_at' => $state?->last_backfill_at?->toIso8601String(),
                'last_error' => $state?->last_error,
                'last_error_at' => $state?->last_error_at?->toIso8601String(),
            ];
        });

        $lastSyncedAt = $states->flatMap(fn (LegacySyncState $s) => [$s->last_webhook_at, $s->last_reconciled_at, $s->last_backfill_at])
            ->filter()
            ->max();

        return response()->json(['data' => [
            'enabled' => (bool) config('legacy.enabled'),
            'last_synced_at' => $lastSyncedAt?->toIso8601String(),
            'has_errors' => $resources->contains(fn (array $r) => $r['last_error'] !== null),
            'resources' => $resources->values(),
        ]]);
    }
}
