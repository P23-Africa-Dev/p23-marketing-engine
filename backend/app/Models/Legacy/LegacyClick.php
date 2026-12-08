<?php

namespace App\Models\Legacy;

class LegacyClick extends LegacyModel
{
    protected $table = 'legacy_clicks';

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return array_merge(parent::casts(), [
            'is_unique_visitor' => 'boolean',
            'first_visit_at' => 'datetime',
            'last_visit_at' => 'datetime',
        ]);
    }
}
