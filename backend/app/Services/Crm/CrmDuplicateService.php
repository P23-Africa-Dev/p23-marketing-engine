<?php

namespace App\Services\Crm;

use App\Enums\EngagementStatus;
use App\Models\Crm\CrmDuplicateReview;
use App\Models\Crm\CrmLead;
use App\Models\Crm\CrmLeadActivity;
use App\Models\Crm\CrmLeadContact;
use App\Models\Customers\CustomerEngagement;
use App\Models\Lead;
use App\Models\User;
use App\Support\OrgContext;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Duplicate Review Queue over the real CRM (Factory23 duplicate groups):
 * leads that share an email, or a phone number with the same digits, are
 * paired oldest-first. Merging folds the newer lead into the older one
 * (gap-only field fill, contacts appended, notes/activities/reminders
 * moved, newer lead archived).
 */
class CrmDuplicateService
{
    public function __construct(private readonly CrmLeadService $leads) {}

    /** Record a pending review for every new colliding pair; returns how many are new. */
    public function detect(): int
    {
        $orgId = OrgContext::require()->id;
        $rows = CrmLead::query()->where('organization_id', $orgId)
            ->orderBy('created_at')->orderBy('id')
            ->get(['id', 'email', 'phone', 'created_at']);

        $pairs = [];
        $collect = function (Collection $groups, string $field) use (&$pairs) {
            foreach ($groups as $value => $group) {
                if ($group->count() < 2) {
                    continue;
                }
                $existing = $group->first();
                foreach ($group->slice(1) as $candidate) {
                    $pairs[$existing->id.'-'.$candidate->id] ??= [$existing->id, $candidate->id, $field, (string) $value];
                }
            }
        };

        $collect($rows->filter(fn ($l) => filled($l->email))->groupBy(fn ($l) => mb_strtolower(trim($l->email))), 'email');
        $collect($rows->filter(fn ($l) => strlen(preg_replace('/\D+/', '', (string) $l->phone)) >= 7)
            ->groupBy(fn ($l) => substr(preg_replace('/\D+/', '', (string) $l->phone), -9)), 'phone');

        if ($pairs === []) {
            return 0;
        }

        $phones = $rows->keyBy('id');
        $now = now();
        $insert = [];
        foreach ($pairs as [$existingId, $candidateId, $field, $value]) {
            $insert[] = [
                'organization_id' => $orgId,
                'existing_lead_id' => $existingId,
                'candidate_lead_id' => $candidateId,
                'match_field' => $field,
                'match_value' => $field === 'phone' ? (string) $phones[$candidateId]->phone : $value,
                'status' => CrmDuplicateReview::STATUS_PENDING,
                'created_at' => $now,
                'updated_at' => $now,
            ];
        }

        // Existing pairs (any status) are left alone, so resolved pairs stay resolved.
        return DB::table('crm_duplicate_reviews')->insertOrIgnore($insert);
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function pending(User $user): array
    {
        $this->detect();
        $visible = $this->leads->visibleLeads($user)->select('id');

        return CrmDuplicateReview::query()
            ->where('organization_id', OrgContext::require()->id)
            ->where('status', CrmDuplicateReview::STATUS_PENDING)
            ->whereIn('existing_lead_id', $visible)
            ->whereIn('candidate_lead_id', $this->leads->visibleLeads($user)->select('id'))
            ->with(['existing' => fn ($q) => $q->with($this->leads->relations()), 'candidate'])
            ->latest('id')->get()
            ->filter(fn (CrmDuplicateReview $r) => $r->existing && $r->candidate)
            ->map(fn (CrmDuplicateReview $r) => $this->serialize($r))
            ->values()->all();
    }

    /**
     * @return array<string, mixed>
     */
    private function serialize(CrmDuplicateReview $review): array
    {
        $candidate = $review->candidate;

        return [
            'id' => $review->id,
            'existing_lead_id' => $review->existing_lead_id,
            'existing_lead' => $this->leads->serialize($review->existing),
            'candidate_lead' => [
                'name' => $candidate->name,
                'email' => $candidate->email,
                'phone' => $candidate->phone,
                'company_name' => $candidate->company_name,
                'position' => $candidate->position,
                'channel' => $candidate->channel ?? 'website',
                'capture_method' => $candidate->capture_method ?? 'manual',
                'summary' => $candidate->summary,
                'profile_urls' => $candidate->profile_urls ?? [],
            ],
            'match_reason' => $review->match_field === 'email'
                ? "Exact email match ({$review->match_value})"
                : "Exact phone number match ({$review->match_value})",
            'match_field' => $review->match_field,
            'status' => $review->status,
            'created_at' => $review->created_at?->toIso8601String(),
        ];
    }

    private function findPending(User $user, int $id): CrmDuplicateReview
    {
        $review = CrmDuplicateReview::query()
            ->where('organization_id', OrgContext::require()->id)
            ->where('status', CrmDuplicateReview::STATUS_PENDING)
            ->with(['existing', 'candidate'])
            ->findOrFail($id);

        // Both leads must be visible to the user (staff only see their own).
        $this->leads->findVisible($user, $review->existing_lead_id);
        $this->leads->findVisible($user, $review->candidate_lead_id);

        return $review;
    }

    /**
     * Fold the newer lead into the existing one.
     *
     * @return array<string, mixed>
     */
    public function merge(User $user, int $id): array
    {
        $review = $this->findPending($user, $id);

        $survivor = DB::transaction(function () use ($review, $user) {
            /** @var CrmLead $existing */
            $existing = $review->existing()->lockForUpdate()->first();
            /** @var CrmLead $candidate */
            $candidate = $review->candidate()->lockForUpdate()->first();

            foreach (['email', 'phone', 'location', 'company_name', 'company_email', 'website', 'position', 'industry',
                'summary', 'next_action', 'budget_amount', 'budget_currency', 'channel'] as $field) {
                if (blank($existing->{$field}) && filled($candidate->{$field})) {
                    $existing->{$field} = $candidate->{$field};
                }
            }
            $existing->profile_urls = array_values(array_unique(array_merge($existing->profile_urls ?? [], $candidate->profile_urls ?? [])));
            $existing->meta = array_replace($candidate->meta ?? [], $existing->meta ?? []);
            // Custom fields: keep the survivor's values, fill the blanks from the newer lead.
            $survivorFields = is_array($existing->custom_fields) ? $existing->custom_fields : [];
            foreach ((is_array($candidate->custom_fields) ? $candidate->custom_fields : []) as $key => $value) {
                if (! array_key_exists($key, $survivorFields) || $survivorFields[$key] === null || $survivorFields[$key] === '' || $survivorFields[$key] === []) {
                    $survivorFields[$key] = $value;
                }
            }
            $existing->custom_fields = $survivorFields;
            if ($candidate->is_hot && ! $existing->is_hot) {
                $existing->forceFill(['is_hot' => true, 'hot_trigger_reason' => $candidate->hot_trigger_reason, 'hot_triggered_at' => $candidate->hot_triggered_at]);
            }
            if ($candidate->converted_at && (! $existing->converted_at || $candidate->converted_at->lt($existing->converted_at))) {
                $existing->converted_at = $candidate->converted_at;
            }
            // Customers: keep the account link, and never count one deal twice.
            if (! $existing->customer_id && $candidate->customer_id) {
                $existing->customer_id = $candidate->customer_id;
            }
            $existing->engine ??= $candidate->engine;
            $candidateEngagement = CustomerEngagement::query()->where('crm_lead_id', $candidate->id)->first();
            if ($candidateEngagement) {
                if (CustomerEngagement::withTrashed()->where('crm_lead_id', $existing->id)->exists()) {
                    $candidateEngagement->forceFill(['crm_lead_id' => null, 'status' => EngagementStatus::CANCELLED->value, 'cancelled_at' => now()])->save();
                } else {
                    $candidateEngagement->forceFill(['crm_lead_id' => $existing->id])->save();
                }
            }
            $existing->last_activity_at = now();
            $existing->save();

            // Contacts: append the newer lead's people that the survivor does not have.
            $known = $existing->contacts()->get();
            $order = (int) $known->max('sort_order') + 1;
            foreach ($candidate->contacts()->get() as $contact) {
                $match = $known->first(fn (CrmLeadContact $c) => (filled($contact->email) && mb_strtolower((string) $c->email) === mb_strtolower((string) $contact->email))
                    || (filled($contact->phone) && preg_replace('/\D+/', '', (string) $c->phone) === preg_replace('/\D+/', '', (string) $contact->phone)));
                if (! $match) {
                    $contact->update(['crm_lead_id' => $existing->id, 'sort_order' => $order++]);
                }
            }

            $candidate->notes()->update(['crm_lead_id' => $existing->id]);
            $candidate->activities()->update(['crm_lead_id' => $existing->id]);
            $candidate->reminders()->update(['crm_lead_id' => $existing->id]);

            // Keep Smart Leads results pointing at the surviving CRM lead.
            if ($candidate->discovery_lead_id) {
                $discoveryId = $candidate->discovery_lead_id;
                $candidate->update(['discovery_lead_id' => null]);
                if (! $existing->discovery_lead_id) {
                    $existing->update(['discovery_lead_id' => $discoveryId]);
                } else {
                    $discovery = Lead::query()->find($discoveryId);
                    if ($discovery) {
                        $discovery->update(['meta' => array_replace($discovery->meta ?? [], ['native_crm_lead_id' => $existing->id])]);
                    }
                }
            }

            CrmLeadActivity::query()->create([
                'organization_id' => $existing->organization_id, 'crm_lead_id' => $existing->id,
                'created_by_user_id' => $user->id, 'type' => 'merge', 'title' => 'Duplicate merged',
                'description' => "Merged \"{$candidate->name}\" (#{$candidate->id}) into this lead.",
                'happened_at' => now(), 'meta' => ['merged_lead_id' => $candidate->id, 'match_field' => $review->match_field],
            ]);

            $review->update(['status' => CrmDuplicateReview::STATUS_MERGED, 'resolved_by_user_id' => $user->id, 'resolved_at' => now()]);
            // Other open reviews on the archived lead no longer apply.
            CrmDuplicateReview::query()->where('status', CrmDuplicateReview::STATUS_PENDING)
                ->where(fn ($q) => $q->where('existing_lead_id', $candidate->id)->orWhere('candidate_lead_id', $candidate->id))
                ->update(['status' => CrmDuplicateReview::STATUS_DISMISSED, 'resolved_by_user_id' => $user->id, 'resolved_at' => now()]);

            $candidate->delete();

            return $existing;
        });

        return $this->leads->serialize($survivor->fresh($this->leads->relations()));
    }

    /**
     * @return array<string, mixed>
     */
    public function keepBoth(User $user, int $id): array
    {
        $review = $this->findPending($user, $id);
        $review->update(['status' => CrmDuplicateReview::STATUS_KEPT, 'resolved_by_user_id' => $user->id, 'resolved_at' => now()]);

        return $this->leads->serialize($review->candidate->fresh($this->leads->relations()));
    }

    public function dismiss(User $user, int $id): void
    {
        $review = $this->findPending($user, $id);
        $review->update(['status' => CrmDuplicateReview::STATUS_DISMISSED, 'resolved_by_user_id' => $user->id, 'resolved_at' => now()]);
    }
}
