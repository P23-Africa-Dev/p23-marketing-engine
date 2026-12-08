<?php

namespace App\Models\Legacy;

class LegacyPageVisit extends LegacyModel
{
    protected $table = 'legacy_page_visits';

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return array_merge(parent::casts(), [
            'is_unique_visitor' => 'boolean',
        ]);
    }
}
