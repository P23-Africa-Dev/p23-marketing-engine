<?php

namespace App\Http\Resources\Legacy;

use App\Models\Legacy\LegacyBrnSubmission;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * `id` is the old website's id (used in all /legacy URLs).
 *
 * @mixin LegacyBrnSubmission
 */
class BrnSubmissionResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $detail = $request->route('brn') !== null;

        return [
            'id' => $this->legacy_id,
            // Old model maps `name` onto `full_name`; prefer whichever is set.
            'full_name' => $this->full_name ?: $this->name,
            'email' => $this->email,
            'phone' => $this->phone,
            'company_name' => $this->company_name,
            'country' => $this->country,
            'position' => $this->position,
            'industry' => $this->industry,
            'status' => $this->status ?? 'pending',
            'tier' => $this->tier,
            'tier_display' => $this->tier ? ucfirst($this->tier).' Member' : null,
            'created_at' => $this->legacy_created_at?->toIso8601String(),
            'updated_at' => $this->legacy_updated_at?->toIso8601String(),
            'synced_at' => $this->synced_at?->toIso8601String(),
            $this->mergeWhen($detail, fn () => [
                'country_code' => $this->country_code,
                'linkedin' => $this->linkedin,
                'website' => $this->website,
                'reg_number' => $this->reg_number,
                'year_established' => $this->year_established,
                'years_of_operation' => $this->years_of_operation,
                'annual_revenue' => $this->annual_revenue,
                'number_of_employees' => $this->number_of_employees,
                'categories' => $this->categories,
                'offer_value' => $this->offer_value,
                'selected_outcome' => $this->selected_outcome,
                'goals' => $this->goals,
                'b2b_interest' => $this->b2b_interest,
                'locale' => $this->locale,
            ]),
        ];
    }
}
