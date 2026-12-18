<?php

namespace App\Models\Legacy;

/**
 * An unfinished readiness assessment from the website (resource "quiz_drafts"),
 * saved step by step: step 1 is the business profile, steps 2–8 the seven
 * categories. answers = {profile: {...}, questions: {q1_1: 0..3, ...}}.
 */
class LegacyQuizDraft extends LegacyModel
{
    protected $table = 'legacy_quiz_drafts';

    public const TOTAL_STEPS = 8;

    /** @return array<string, string> */
    protected function casts(): array
    {
        return array_merge(parent::casts(), [
            'answers' => 'array',
            'cat5_na' => 'boolean',
            'submit_failed' => 'boolean',
            'reached_step' => 'integer',
            'submit_attempted_at' => 'datetime',
            'last_activity_at' => 'datetime',
            'submitted_at' => 'datetime',
            'followed_up_at' => 'datetime',
        ]);
    }

    /** @return array<string, mixed> */
    public function profile(): array
    {
        return (array) (((array) $this->answers)['profile'] ?? []);
    }

    public function answeredQuestions(): int
    {
        return count((array) (((array) $this->answers)['questions'] ?? []));
    }
}
