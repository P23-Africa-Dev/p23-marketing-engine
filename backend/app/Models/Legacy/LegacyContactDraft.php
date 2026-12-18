<?php

namespace App\Models\Legacy;

/**
 * An unfinished contact form from the website (resource "contact_drafts"),
 * saved slide by slide (3 slides). answers holds every field filled so far.
 */
class LegacyContactDraft extends LegacyModel
{
    protected $table = 'legacy_contact_drafts';

    public const TOTAL_STEPS = 3;

    /** The website's labels for the fields in answers. */
    public const FIELD_LABELS = [
        'company_website' => 'Website or LinkedIn',
        'role' => 'Role',
        'industry' => 'Industry',
        'selected_services' => 'Services',
        'message' => 'Goals',
        'expansion_markets' => 'Expansion markets',
        'referral_source' => 'How they heard about us',
        'referral_other' => 'Referral details',
        'start_timeline' => 'Start timeline',
        'budget_range' => 'Budget (GBP)',
        'additional_notes' => 'Additional notes',
    ];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return array_merge(parent::casts(), [
            'answers' => 'array',
            'send_failed' => 'boolean',
            'reached_step' => 'integer',
            'step_2_at' => 'datetime',
            'step_3_at' => 'datetime',
            'send_attempted_at' => 'datetime',
            'last_activity_at' => 'datetime',
            'submitted_at' => 'datetime',
            'followed_up_at' => 'datetime',
        ]);
    }
}
