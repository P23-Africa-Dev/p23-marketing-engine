<?php

namespace App\Legacy\Sync;

use App\Jobs\ProcessLegacyIntakeJob;
use App\Jobs\RebuildWebSessionsJob;
use App\Legacy\LegacyResources;
use App\Services\Customers\LegacyIntakeService;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Throwable;

/**
 * Writes raw records from the old site into the legacy_* mirror tables.
 *
 * - Only columns that exist in the mirror table are copied; values are
 *   coerced to the column type (bad values become null instead of failing).
 * - The full raw row is kept in `payload` (where the table has one).
 * - `_files` URLs land in `{column}_url`, `_translations` in `translations`.
 * - Older data never overwrites newer data (compares legacy_updated_at).
 */
class LegacyUpserter
{
    /** Mirror columns that are never copied from the raw row. */
    private const RESERVED = [
        'id', 'legacy_id', 'payload', 'legacy_created_at', 'legacy_updated_at',
        'synced_at', 'deleted_at', 'created_at', 'updated_at', 'translations',
    ];

    /** @var array<string, array<string, array{type_name: string, type: string}>> */
    private array $columnCache = [];

    /**
     * @param  list<array<string, mixed>>  $records
     * @return array{written: int, stale: int}
     */
    public function upsert(string $resource, array $records): array
    {
        $records = array_values(array_filter($records, fn ($r) => isset($r['id']) && is_numeric($r['id'])));
        if ($records === []) {
            return ['written' => 0, 'stale' => 0];
        }

        $table = $this->table($resource);
        $columns = $this->columns($table);
        $now = now()->format('Y-m-d H:i:s');

        $rows = array_map(fn (array $record) => $this->mapRecord($record, $columns, $now), $records);

        // Drop rows that are older than what we already have.
        $existing = DB::table($table)
            ->whereIn('legacy_id', array_column($rows, 'legacy_id'))
            ->pluck('legacy_updated_at', 'legacy_id');

        $fresh = array_values(array_filter($rows, function (array $row) use ($existing) {
            $current = $existing[$row['legacy_id']] ?? null;

            return $current === null || $row['legacy_updated_at'] === null
                || strtotime((string) $row['legacy_updated_at']) >= strtotime((string) $current);
        }));

        // A webhook batch can contain the same record twice; keep the last.
        $fresh = array_values(array_column($fresh, null, 'legacy_id'));

        if ($fresh !== []) {
            $keys = array_keys($fresh[0]);
            $update = array_values(array_diff($keys, ['legacy_id', 'created_at']));

            foreach (array_chunk($fresh, 200) as $chunk) {
                DB::table($table)->upsert($chunk, ['legacy_id'], $update);
            }

            // Website analytics: regroup the sessions these visits belong to.
            if ($resource === 'page_visits') {
                $earliest = min(array_filter(array_column($fresh, 'legacy_created_at')) ?: [null]);
                if ($earliest !== null) {
                    RebuildWebSessionsJob::dispatch((string) $earliest);
                }
            }

            // Customers / CRM intake for the resources it maps (see LegacyIntakeService).
            if (in_array($resource, app(LegacyIntakeService::class)->enabledResources(), true)) {
                foreach (array_chunk(array_map('intval', array_column($fresh, 'legacy_id')), 500) as $ids) {
                    ProcessLegacyIntakeJob::dispatch($resource, $ids);
                }
            }
        }

        return ['written' => count($fresh), 'stale' => count($rows) - count($fresh)];
    }

    /**
     * Soft-delete mirror rows (and the children the old DB cascades).
     *
     * @param  list<int>  $legacyIds
     */
    public function delete(string $resource, array $legacyIds): int
    {
        $legacyIds = array_values(array_unique(array_map('intval', $legacyIds)));
        if ($legacyIds === []) {
            return 0;
        }

        $now = now();
        $deleted = 0;

        foreach (array_chunk($legacyIds, 500) as $chunk) {
            $deleted += DB::table($this->table($resource))
                ->whereIn('legacy_id', $chunk)
                ->whereNull('deleted_at')
                ->update(['deleted_at' => $now, 'synced_at' => $now, 'updated_at' => $now]);

            foreach (LegacyResources::get($resource)['children'] ?? [] as $child => $foreignKey) {
                DB::table($this->table($child))
                    ->whereIn($foreignKey, $chunk)
                    ->whereNull('deleted_at')
                    ->update(['deleted_at' => $now, 'synced_at' => $now, 'updated_at' => $now]);
            }
        }

        return $deleted;
    }

    public function table(string $resource): string
    {
        $model = LegacyResources::model($resource);

        return (new $model)->getTable();
    }

    /**
     * @param  array<string, mixed>  $record
     * @param  array<string, array{type_name: string, type: string}>  $columns
     * @return array<string, mixed>
     */
    private function mapRecord(array $record, array $columns, string $now): array
    {
        $row = [
            'legacy_id' => (int) $record['id'],
            'legacy_created_at' => $this->coerce($record['created_at'] ?? null, 'datetime', 'datetime'),
            'legacy_updated_at' => $this->coerce($record['updated_at'] ?? null, 'datetime', 'datetime'),
            'synced_at' => $now,
            'deleted_at' => null,
            'created_at' => $now,
            'updated_at' => $now,
        ];

        foreach ($columns as $name => $meta) {
            if (in_array($name, self::RESERVED, true)) {
                continue;
            }

            if (str_ends_with($name, '_url') && ! array_key_exists($name, $record)) {
                $source = substr($name, 0, -4);
                $row[$name] = $this->coerce($record['_files'][$source] ?? null, $meta['type_name'], $meta['type']);

                continue;
            }

            $row[$name] = $this->coerce($record[$name] ?? null, $meta['type_name'], $meta['type']);
        }

        if (isset($columns['translations'])) {
            $row['translations'] = $this->coerce($record['_translations'] ?? null, 'json', 'json');
        }

        if (isset($columns['payload'])) {
            $row['payload'] = json_encode($record, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
        }

        return $row;
    }

    private function coerce(mixed $value, string $typeName, string $type): mixed
    {
        if ($value === null) {
            return null;
        }

        $typeName = strtolower($typeName);

        try {
            return match (true) {
                in_array($typeName, ['tinyint', 'smallint', 'mediumint', 'int', 'integer', 'bigint'], true) => match (true) {
                    is_bool($value) => (int) $value,
                    is_numeric($value) => (int) $value,
                    default => null,
                },
                in_array($typeName, ['decimal', 'numeric', 'float', 'double', 'real'], true) => is_numeric($value) ? (string) $value : null,
                $typeName === 'date' => $this->date($value, 'Y-m-d'),
                in_array($typeName, ['datetime', 'timestamp'], true) => $this->date($value, 'Y-m-d H:i:s'),
                $typeName === 'json' => $this->json($value),
                default => $this->string($value, $type),
            };
        } catch (Throwable) {
            return null;
        }
    }

    private function date(mixed $value, string $format): ?string
    {
        if (! is_string($value) || trim($value) === '' || str_starts_with($value, '0000-00-00')) {
            return null;
        }

        return Carbon::parse($value)->format($format);
    }

    private function json(mixed $value): ?string
    {
        if (is_string($value)) {
            return json_validate($value) ? $value : json_encode($value);
        }

        return json_encode($value, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    }

    private function string(mixed $value, string $type): string
    {
        $string = is_scalar($value)
            ? (is_bool($value) ? ($value ? '1' : '0') : (string) $value)
            : (string) json_encode($value, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);

        if (preg_match('/^(?:var)?char\((\d+)\)/i', $type, $m)) {
            $string = mb_substr($string, 0, (int) $m[1]);
        }

        return $string;
    }

    /**
     * @return array<string, array{type_name: string, type: string}>
     */
    private function columns(string $table): array
    {
        return $this->columnCache[$table] ??= collect(Schema::getColumns($table))
            ->mapWithKeys(fn (array $c) => [$c['name'] => ['type_name' => (string) $c['type_name'], 'type' => (string) $c['type']]])
            ->all();
    }
}
