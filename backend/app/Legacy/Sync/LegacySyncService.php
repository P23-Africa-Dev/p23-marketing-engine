<?php

namespace App\Legacy\Sync;

use App\Legacy\BridgeClient;
use App\Legacy\Exceptions\BridgeException;
use App\Legacy\LegacyResources;
use App\Models\Legacy\LegacySyncState;
use Closure;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * Pull-side sync with the old site:
 *  - backfill:  full import by id (initial load / repair)
 *  - reconcile: changes since the last watermark (+ deletions)
 *  - pruneMissing: soft-delete mirror rows whose source id no longer exists
 *  - applyWebhook: apply a pushed batch of changes
 */
class LegacySyncService
{
    public function __construct(private readonly LegacyUpserter $upserter) {}

    /**
     * Resolved lazily: applying webhooks must work even if the pull
     * client is not configured.
     */
    private function client(): BridgeClient
    {
        return app(BridgeClient::class);
    }

    /**
     * @param  (Closure(int): void)|null  $progress  called with records written per page
     * @return int records written
     */
    public function backfill(string $resource, ?Closure $progress = null): int
    {
        $state = LegacySyncState::for($resource);
        $afterId = 0;
        $total = 0;
        $startedAt = null;

        try {
            do {
                $page = $this->client()->get("records/{$resource}", ['after_id' => $afterId, 'limit' => config('legacy.page_size')]);
                $startedAt ??= $page['server_time'] ?? null;

                $records = $page['data'] ?? [];
                $total += $this->upserter->upsert($resource, $records)['written'];
                $progress?->__invoke(count($records));

                $afterId = $page['next_after_id'] ?? null;
            } while (! empty($page['has_more']) && $afterId);

            $state->forceFill([
                // Everything changed after the first page was requested is
                // picked up by the next reconcile.
                'watermark' => $startedAt ?? $state->watermark,
                'last_backfill_at' => now(),
                'last_error' => null,
            ])->save();
        } catch (Throwable $e) {
            $this->recordError($state, $e);
            throw $e;
        }

        return $total;
    }

    /**
     * @return array{written: int, deleted: int, backfilled: bool}
     */
    public function reconcile(string $resource): array
    {
        $state = LegacySyncState::for($resource);

        if (! $state->watermark) {
            return ['written' => $this->backfill($resource), 'deleted' => 0, 'backfilled' => true];
        }

        $since = Carbon::parse($state->watermark)
            ->subMinutes((int) config('legacy.reconcile_overlap_minutes', 5))
            ->format('Y-m-d H:i:s');

        $written = 0;
        $deleted = 0;
        $cursor = null;
        $serverTime = null;

        try {
            do {
                $page = $this->client()->get("changes/{$resource}", [
                    'since' => $since,
                    'cursor' => $cursor,
                    'limit' => config('legacy.page_size'),
                ]);
                $serverTime ??= $page['server_time'] ?? null;

                $written += $this->upserter->upsert($resource, $page['data'] ?? [])['written'];
                $deleted += $this->upserter->delete($resource, $page['deleted'] ?? []);

                $cursor = $page['next_cursor'] ?? null;
            } while (! empty($page['has_more']) && $cursor);

            $state->forceFill([
                'watermark' => $serverTime ?? $state->watermark,
                'last_reconciled_at' => now(),
                'last_error' => null,
            ])->save();
        } catch (Throwable $e) {
            $this->recordError($state, $e);
            throw $e;
        }

        return ['written' => $written, 'deleted' => $deleted, 'backfilled' => false];
    }

    /**
     * Catches deletions that bypassed model events on the old site.
     */
    public function pruneMissing(string $resource): int
    {
        if (! LegacyResources::get($resource)['push']) {
            return 0;
        }

        $state = LegacySyncState::for($resource);
        $sourceIds = array_map('intval', $this->client()->get("ids/{$resource}")['data'] ?? []);
        $sourceSet = array_flip($sourceIds);

        $missing = DB::table($this->upserter->table($resource))
            ->whereNull('deleted_at')
            ->pluck('legacy_id')
            ->map(fn ($id) => (int) $id)
            ->reject(fn (int $id) => isset($sourceSet[$id]))
            ->values()
            ->all();

        $deleted = $this->upserter->delete($resource, $missing);
        $state->forceFill(['last_ids_check_at' => now()])->save();

        return $deleted;
    }

    /**
     * @param  list<array<string, mixed>>  $changes
     * @return array{applied: int, deleted: int, stale: int, ignored: int}
     */
    public function applyWebhook(array $changes): array
    {
        $result = ['applied' => 0, 'deleted' => 0, 'stale' => 0, 'ignored' => 0];

        DB::transaction(function () use ($changes, &$result) {
            foreach (collect($changes)->groupBy('resource') as $resource => $items) {
                if (! LegacyResources::exists((string) $resource)) {
                    $result['ignored'] += $items->count();

                    continue;
                }

                $upserts = $items->where('action', 'upsert')->pluck('data')->filter()->values()->all();
                $deletes = $items->where('action', 'delete')->pluck('id')->all();

                $written = $this->upserter->upsert($resource, $upserts);
                $result['applied'] += $written['written'];
                $result['stale'] += $written['stale'];
                $result['deleted'] += $this->upserter->delete($resource, $deletes);

                LegacySyncState::for($resource)->forceFill(['last_webhook_at' => now()])->save();
            }
        });

        return $result;
    }

    /**
     * The website answered "Unknown resource": it doesn't offer this resource
     * yet (the engine ships first, the website follows). Not a sync error.
     */
    public static function notOnWebsiteYet(Throwable $e): bool
    {
        return $e instanceof BridgeException && $e->status() === 404
            && str_contains(strtolower($e->getMessage()), 'unknown resource');
    }

    private function recordError(LegacySyncState $state, Throwable $e): void
    {
        if (self::notOnWebsiteYet($e)) {
            if ($state->last_error !== null) {
                $state->forceFill(['last_error' => null])->save();
            }

            return;
        }

        $state->forceFill(['last_error' => mb_substr($e->getMessage(), 0, 1000), 'last_error_at' => now()])->save();
    }
}
