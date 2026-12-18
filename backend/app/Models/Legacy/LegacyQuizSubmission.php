<?php

namespace App\Models\Legacy;

/**
 * A finished African Market Entry Readiness Assessment from the website
 * (resource "quiz_submissions"). Scored out of 42, or 36 when category 5 is
 * marked not applicable (cat5_na); tier_name is the English tier name.
 */
class LegacyQuizSubmission extends LegacyModel
{
    protected $table = 'legacy_quiz_submissions';

    /** The website's four readiness tiers (tier_id => English name), lowest first. */
    public const TIERS = [
        'tier1' => 'Early Exploration',
        'tier2' => 'Building Momentum',
        'tier3' => 'Almost Market-Ready',
        'tier4' => 'Ready to Execute',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return array_merge(parent::casts(), [
            'target_markets' => 'array',
            'answers' => 'array',
            'category_scores' => 'array',
            'cat5_na' => 'boolean',
            'total_score' => 'integer',
            'max_score' => 'integer',
            'percentage' => 'integer',
        ]);
    }

    /** "28/42 (67%)", or null when the row has no score. */
    public function scoreLabel(): ?string
    {
        if ($this->total_score === null || ! $this->max_score) {
            return null;
        }

        return $this->total_score.'/'.$this->max_score.($this->percentage !== null ? ' ('.$this->percentage.'%)' : '');
    }

    /**
     * @return list<string>
     */
    public function markets(): array
    {
        return array_values(array_filter(array_map('strval', (array) $this->target_markets)));
    }
}
