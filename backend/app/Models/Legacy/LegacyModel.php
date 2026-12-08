<?php

namespace App\Models\Legacy;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * Read model for a row mirrored from the old P23 Africa website.
 * Written only by App\Legacy\Sync\LegacyUpserter — never edit directly;
 * changes go through the bridge so the old site stays the source of truth.
 */
abstract class LegacyModel extends Model
{
    use SoftDeletes;

    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'payload' => 'array',
            'legacy_created_at' => 'datetime',
            'legacy_updated_at' => 'datetime',
            'synced_at' => 'datetime',
        ];
    }
}
