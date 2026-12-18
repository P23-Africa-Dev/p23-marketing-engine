<?php

namespace App\Http\Resources\Legacy;

use App\Models\Legacy\LegacyQuizSubmission;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * `id` is the website's id (used in all /legacy URLs).
 *
 * @mixin LegacyQuizSubmission
 */
class QuizSubmissionResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $detail = $request->route('assessment') !== null;

        return [
            'id' => $this->legacy_id,
            'full_name' => $this->full_name,
            'email' => $this->email,
            'phone' => $this->phone,
            'company_name' => $this->company_name,
            'role' => $this->role,
            'industry' => $this->industry,
            'target_markets' => $this->markets(),
            'total_score' => $this->total_score,
            'max_score' => $this->max_score,
            'percentage' => $this->percentage,
            'cat5_na' => (bool) $this->cat5_na,
            'tier_id' => $this->tier_id,
            'tier_name' => $this->tier_name ?: (LegacyQuizSubmission::TIERS[$this->tier_id] ?? null),
            'biggest_risk_category' => $this->biggest_risk_category,
            'locale' => $this->locale,
            'created_at' => $this->legacy_created_at?->toIso8601String(),
            'updated_at' => $this->legacy_updated_at?->toIso8601String(),
            'synced_at' => $this->synced_at?->toIso8601String(),
            $this->mergeWhen($detail, fn () => [
                'website' => $this->website,
                'expansion_plans' => $this->expansion_plans,
                'category_scores' => array_values(array_map(fn ($c) => is_array($c) ? [
                    'id' => $c['id'] ?? null,
                    'title' => $c['title'] ?? null,
                    'score' => $c['score'] ?? null,
                    'band' => $c['band'] ?? null,
                    'headline' => $c['headline'] ?? null,
                    'next_step' => $c['nextStep'] ?? null,
                ] : null, (array) $this->category_scores)),
                'answers' => $this->answers ?? (object) [],
                'visitor_id' => $this->visitor_id,
                'visit_session_id' => $this->visit_session_id,
                'ip_address' => $this->ip_address,
                'user_agent' => $this->user_agent,
            ]),
        ];
    }
}
