<?php

namespace App\Models\Legacy;

class LegacySalesBookDownload extends LegacyModel
{
    protected $table = 'legacy_sales_book_downloads';

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return array_merge(parent::casts(), [
            'email_sent_at' => 'datetime',
        ]);
    }
}
