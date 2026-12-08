<?php

namespace App\Http\Resources\Legacy;

use App\Models\Legacy\LegacyContactSubmission;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * `id` is the old website's id (used in all /legacy URLs).
 *
 * @mixin LegacyContactSubmission
 */
class ContactSubmissionResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $detail = $request->route('contact') !== null;

        return [
            'id' => $this->legacy_id,
            'name' => $this->name,
            'company_name' => $this->company_name,
            'email' => $this->email,
            'phone' => $this->phone,
            'country_code' => $this->country_code,
            'services' => $this->services ?? [],
            'message' => $this->message,
            'budget_range' => $this->budget_range !== null ? (int) $this->budget_range : null,
            'status' => $this->status,
            'locale' => $this->locale,
            'completion_percentage' => $this->completionPercentage(),
            'email_sent_at' => $this->email_sent_at?->toIso8601String(),
            'submitted_at' => $this->submitted_at?->toIso8601String(),
            'created_at' => $this->legacy_created_at?->toIso8601String(),
            'updated_at' => $this->legacy_updated_at?->toIso8601String(),
            'synced_at' => $this->synced_at?->toIso8601String(),
            $this->mergeWhen($detail, fn () => [
                'project_details' => $this->project_details ?? (object) [],
                'ip_address' => $this->ip_address,
                'user_agent' => $this->user_agent,
                'session_id' => $this->session_id,
                'keystroke_count' => $this->keystroke_count,
                'field_interactions' => $this->field_interactions,
                'draft_created_at' => $this->draft_created_at?->toIso8601String(),
                'last_activity_at' => $this->last_activity_at?->toIso8601String(),
            ]),
        ];
    }
}
