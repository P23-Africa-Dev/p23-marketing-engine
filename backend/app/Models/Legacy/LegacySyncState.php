<?php

namespace App\Models\Legacy;

use Illuminate\Database\Eloquent\Model;

/**
 * Per-resource sync bookkeeping. `watermark` is the old site's own server
 * time ("Y-m-d H:i:s", its timezone) and is passed back to it unchanged.
 */
class LegacySyncState extends Model
{
    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'last_backfill_at' => 'datetime',
            'last_reconciled_at' => 'datetime',
            'last_webhook_at' => 'datetime',
            'last_ids_check_at' => 'datetime',
            'last_error_at' => 'datetime',
        ];
    }

    public static function for(string $resource): self
    {
        return static::query()->firstOrCreate(['resource' => $resource]);
    }
}
