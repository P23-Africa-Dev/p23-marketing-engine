<?php

namespace App\Models\Legacy;

class LegacyPlaybookDownload extends LegacyModel
{
    protected $table = 'legacy_playbook_downloads';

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
