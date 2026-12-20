<?php

namespace App\Services\Crm\Concerns;

use App\Models\Crm\CrmLead;
use App\Models\Crm\CrmLeadActivity;
use App\Models\Crm\CrmLeadContact;
use App\Models\Crm\CrmLeadNote;
use App\Models\Lead;
use App\Models\User;
use App\Services\Crm\CrmAutomationService;
use App\Services\Crm\CrmLeadService;
use App\Support\CompanyLogo;
use App\Support\Crm\LeadOrigin;

/**
 * Turning leads and their relations into API payloads.
 *
 * Part of {@see CrmLeadService}: split out by section
 * only; it uses the service's constants, properties and helpers.
 */
trait SerializesLeads
{
    /**
     * @return array<string, mixed>|null
     */
    public function actor(?User $user): ?array
    {
        return $user ? ['id' => $user->id, 'name' => $user->name, 'email' => $user->email, 'avatar_url' => $user->avatarUrl()] : null;
    }

    /**
     * LeadApiItem (lib/api/crm.ts).
     *
     * @return array<string, mixed>
     */
    public function serialize(CrmLead $lead, bool $detail = false): array
    {
        $meta = $lead->meta ?? [];
        $inactiveDays = app(CrmAutomationService::class)->settings()['inactivity_threshold_days'];
        $closed = in_array($lead->status, $this->closedSlugs(), true);
        $lat = $meta['latitude'] ?? $lead->discoveryLead?->latitude;
        $lng = $meta['longitude'] ?? $lead->discoveryLead?->longitude;

        $data = [
            'id' => $lead->id,
            'company_id' => $lead->organization_id,
            'organization_id' => $lead->organization_id,
            'lead_type' => ($meta['lead_type'] ?? 'business') === 'individual' ? 'individual' : 'business',
            'pipeline_id' => $lead->pipeline_id,
            'company_location_id' => null,
            'linked_to_map' => $lat !== null && $lng !== null,
            'created_by_user_id' => $lead->created_by_user_id,
            'assigned_to_user_id' => $lead->assigned_to_user_id,
            'name' => $lead->name,
            'email' => $lead->email,
            'phone' => $lead->phone,
            'location' => $lead->location,
            'contacts' => $lead->contacts->map(fn (CrmLeadContact $c) => [
                'id' => $c->id, 'name' => $c->name, 'email' => $c->email, 'phone' => $c->phone,
                'location' => $c->location, 'position' => $c->position, 'profile_urls' => $c->profile_urls ?? [],
                'sort_order' => $c->sort_order,
            ])->values()->all(),
            'company_name' => $lead->company_name,
            'company_email' => $lead->company_email,
            'website' => $lead->website,
            'position' => $lead->position,
            'industry' => $lead->industry,
            'profile_urls' => $lead->profile_urls ?? [],
            'source' => $lead->source,
            'capture_method' => $lead->capture_method,
            // One answer to "where did this lead come from", the same on every page (LeadOrigin).
            'origin' => $lead->origin ?? LeadOrigin::resolve($lead->source, $lead->capture_method),
            'origin_label' => LeadOrigin::label($lead->origin ?? LeadOrigin::resolve($lead->source, $lead->capture_method)),
            'source_detail' => LeadOrigin::detail($lead->source, (string) $lead->origin),
            'source_editable' => LeadOrigin::isEditable($lead->capture_method),
            'channel' => $lead->channel ?? 'unknown',
            'status' => $lead->status,
            'priority' => $lead->priority,
            'budget_amount' => $lead->budget_amount !== null ? (float) $lead->budget_amount : null,
            'budget_currency' => $lead->budget_currency,
            'budget' => $lead->budget_amount !== null ? trim(($lead->budget_currency ?? '').' '.$lead->budget_amount) : null,
            'next_action' => $lead->next_action,
            'last_interaction' => $lead->last_interaction,
            'last_interaction_at' => $lead->last_interaction_at?->toIso8601String(),
            'summary' => $lead->summary,
            'score' => $lead->score,
            'meta' => (object) $meta,
            'custom_fields' => (object) array_intersect_key(
                is_array($lead->custom_fields) ? $lead->custom_fields : [],
                array_flip($this->activeFieldKeys()),
            ),
            'converted_at' => $lead->converted_at?->toIso8601String(),
            'creator' => $this->actor($lead->creator),
            'assignee' => $this->actor($lead->assignee),
            'pipeline' => $lead->pipeline ? [
                'id' => $lead->pipeline->id, 'name' => $lead->pipeline->name, 'currency_code' => $lead->pipeline->currency_code,
            ] : null,
            'latitude' => $lat,
            'longitude' => $lng,
            'map_url' => $lat !== null && $lng !== null ? 'https://maps.google.com/?q='.$lat.','.$lng : null,
            'logo_url' => $meta['logo_url'] ?? CompanyLogo::fromWebsite($lead->website),
            'primary_interest' => $meta['primary_interest'] ?? null,
            'interests' => $meta['interests'] ?? [],
            'last_activity_at' => $lead->last_activity_at?->toIso8601String(),
            'stage_entered_at' => $lead->stage_entered_at?->toIso8601String(),
            // Same rule as the "hot" filter: flagged, or a fit score at the Settings threshold.
            'is_hot' => (bool) $lead->is_hot || ($lead->score !== null && $lead->score >= self::hotScore()),
            'hot_trigger_reason' => $lead->hot_trigger_reason,
            'is_inactive' => ! $closed && $lead->last_activity_at !== null
                && $lead->last_activity_at->lt(now()->subDays($inactiveDays)),
            'recovery_status' => $lead->recovery_status,
            'discovery_lead_id' => $lead->discovery_lead_id,
            'social_signal_id' => $lead->social_signal_id,
            'engine' => $lead->engine ?? $lead->pipeline?->engine,
            'customer_id' => $lead->customer_id,
            'customer' => $lead->customer ? ['id' => $lead->customer->id, 'name' => $lead->customer->name] : null,
            'created_at' => $lead->created_at?->toIso8601String(),
            'updated_at' => $lead->updated_at?->toIso8601String(),
        ];

        if ($detail) {
            $data['notes'] = $lead->notes()->with('creator')->latest('id')->get()->map(fn (CrmLeadNote $n) => [
                'id' => $n->id, 'lead_id' => $lead->id, 'company_id' => $lead->organization_id, 'note' => $n->note,
                'creator' => $this->actor($n->creator), 'created_at' => $n->created_at?->toIso8601String(),
                'updated_at' => $n->updated_at?->toIso8601String(),
            ])->all();
            $data['activities'] = $lead->activities()->with('creator')->latest('id')->get()->map(fn (CrmLeadActivity $a) => [
                'id' => $a->id, 'lead_id' => $lead->id, 'company_id' => $lead->organization_id, 'type' => $a->type,
                'title' => $a->title, 'description' => $a->description, 'happened_at' => $a->happened_at?->toIso8601String(),
                'meta' => $a->meta, 'creator' => $this->actor($a->creator), 'created_at' => $a->created_at?->toIso8601String(),
                'updated_at' => $a->updated_at?->toIso8601String(),
            ])->all();
        }

        return $data;
    }
}
