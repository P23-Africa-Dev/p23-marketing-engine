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

    /**
     * Same rule as the old dashboard's ContactSubmission::getCompletionPercentage().
     */
    public function completionPercentage(): int
    {
        $fields = ['name', 'company_name', 'email', 'phone', 'services', 'message'];
        $filled = collect($fields)->filter(fn (string $field) => ! empty($this->{$field}))->count();

        return (int) round($filled / count($fields) * 100);
    }
}
