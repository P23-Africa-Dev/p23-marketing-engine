<?php

namespace App\Models\Legacy;

class LegacyUltimateFundingDownload extends LegacyModel
{
    protected $table = 'legacy_ultimate_funding_downloads';

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return array_merge(parent::casts(), [
            'payment_completed' => 'boolean',
            'amount_paid' => 'decimal:2',
            'payment_date' => 'datetime',
            'email_sent_at' => 'datetime',
            'payment_data' => 'array',
        ]);
    }
}
