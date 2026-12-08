<?php

namespace App\Models\Legacy;

class LegacyContactSubmission extends LegacyModel
{
    protected $table = 'legacy_contact_submissions';

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return array_merge(parent::casts(), [
            'services' => 'array',
            'project_details' => 'array',
            'field_interactions' => 'array',
            'email_sent_at' => 'datetime',
            'last_activity_at' => 'datetime',
            'draft_created_at' => 'datetime',
            'submitted_at' => 'datetime',
        ]);
    }
}
