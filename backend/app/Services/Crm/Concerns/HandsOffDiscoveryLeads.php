<?php

namespace App\Services\Crm\Concerns;

use App\Models\Crm\CrmLead;
use App\Models\Crm\CrmLeadActivity;
use App\Models\Crm\CrmLeadContact;
use App\Models\Lead;
use App\Models\SocialSignal;
use App\Models\User;
use App\Services\Crm\CrmLeadService;
use App\Services\Intent\SignalToLeadService;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;

/**
 * Saving Smart Leads and Social Listening results into the CRM.
 *
 * Part of {@see CrmLeadService}: split out by section
 * only; it uses the service's constants, properties and helpers.
 */
trait HandsOffDiscoveryLeads
{
    /**
     * Save a Smart Leads discovery result into the CRM. A matching CRM lead
     * (same email / phone / LinkedIn profile) is enriched gap-only instead of
     * duplicated (Factory23 merge-from-create).
     *
     * @return array<string, mixed>
     */
    public function saveDiscovery(int $discoveryLeadId, ?int $pipelineId, User $user, string $captureMethod = 'smart_lead', ?int $signalId = null): array
    {
        $pipeline = $this->resolvePipeline($pipelineId, $user);

        return DB::transaction(function () use ($discoveryLeadId, $pipeline, $user, $captureMethod, $signalId) {
            $discovery = Lead::query()->where('organization_id', $this->org()->id)->with('company')
                ->lockForUpdate()->findOrFail($discoveryLeadId);

            $existing = CrmLead::query()->where('organization_id', $this->org()->id)
                ->where('discovery_lead_id', $discovery->id)->first();
            if (! $existing && ($linked = $discovery->meta['native_crm_lead_id'] ?? null)) {
                $existing = CrmLead::query()->where('organization_id', $this->org()->id)->find($linked);
            }
            if ($existing) {
                return $this->saveResult($discovery, $existing, true, false);
            }

            $payload = $this->payloadFromDiscovery($discovery, $captureMethod);
            $duplicate = $this->findDuplicate($payload['email'] ?? null, $payload['phone'] ?? null, $payload['profile_urls'] ?? []);

            if ($duplicate) {
                $updated = $this->fillGaps($duplicate, $payload);
                $meta = $discovery->meta ?? [];
                $meta['native_crm_lead_id'] = $duplicate->id;
                $discovery->forceFill([
                    'meta' => $meta,
                    'save_status' => Lead::SAVE_SAVED,
                    'crm_duplicate_of' => (string) $duplicate->id,
                    'crm_duplicate_reason' => 'Matching contact already in your CRM',
                    'crm_fields_updated' => $updated,
                ])->save();

                return $this->saveResult($discovery, $duplicate, false, true, $updated);
            }

            $lead = new CrmLead;
            $lead->fill(Arr::only($payload, self::LEAD_FIELDS));
            $lead->fill([
                'organization_id' => $this->org()->id,
                'pipeline_id' => $pipeline->id,
                'discovery_lead_id' => $discovery->id,
                'social_signal_id' => $signalId,
                'status' => $this->defaultLabelSlug(),
                'priority' => ($discovery->score ?? 0) >= self::hotScore() ? 'high' : 'medium',
                'score' => $discovery->score,
                'created_by_user_id' => $user->id,
                'assigned_to_user_id' => $user->id,
                'meta' => $payload['meta'],
            ]);
            $this->applyHotScore($lead);
            $lead->save();
            $this->replaceContacts($lead, $payload['contacts']);

            $meta = $discovery->meta ?? [];
            $meta['native_crm_lead_id'] = $lead->id;
            $discovery->forceFill(['meta' => $meta, 'save_status' => Lead::SAVE_SAVED])->save();

            CrmLeadActivity::query()->create([
                'organization_id' => $lead->organization_id, 'crm_lead_id' => $lead->id,
                'created_by_user_id' => $user->id, 'type' => 'automation_trigger',
                'title' => $captureMethod === 'social_listening' ? 'Added from Social Listening' : 'Added from Smart Leads',
                'description' => $discovery->meta['icp_relevance_reason'] ?? $discovery->summary,
                'happened_at' => now(),
                'meta' => array_filter(['discovery_lead_id' => $discovery->id, 'social_signal_id' => $signalId, 'score' => $discovery->score]),
            ]);

            return $this->saveResult($discovery, $lead, false, false);
        });
    }

    /**
     * Convert a social signal to a discovery lead (with the contact the
     * enrichment job found), then save it like a discovery result.
     *
     * @return array<string, mixed>
     */
    public function saveSignal(int $signalId, ?int $pipelineId, User $user): array
    {
        $signal = SocialSignal::query()->where('organization_id', $this->org()->id)->findOrFail($signalId);

        return DB::transaction(function () use ($signal, $pipelineId, $user) {
            $conversion = app(SignalToLeadService::class)->convert($signal, $this->org(), false);
            /** @var Lead $discovery */
            $discovery = $conversion['lead'];

            $meta = $discovery->meta ?? [];
            $contact = $signal->meta['contact'] ?? [];
            if (is_array($contact)) {
                $meta['email'] ??= $contact['email'] ?? null;
                $meta['phone'] ??= $contact['phone'] ?? null;
                $meta['contact_person'] ??= $contact['name'] ?? null;
            }
            foreach ($signal->enrichmentLogs()->get() as $log) {
                $meta['email'] ??= $log->found_email ?: null;
                $meta['phone'] ??= $log->found_phone ?: null;
            }
            $meta['social_post_url'] = $signal->post_url;
            $meta['social_signal_summary'] = $signal->summary;
            $discovery->update(['meta' => array_filter($meta, fn ($v) => $v !== null)]);

            $result = $this->saveDiscovery($discovery->id, $pipelineId, $user, 'social_listening', $signal->id);
            $signal->update(['lead_id' => $discovery->id, 'status' => 'synced']);

            return $result + ['signal_id' => $signal->id];
        });
    }

    /**
     * @return array<string, mixed>
     */
    private function payloadFromDiscovery(Lead $discovery, string $captureMethod): array
    {
        $meta = $discovery->meta ?? [];
        $isPerson = $discovery->leadType() === 'individual';
        $company = $discovery->company;

        $profileUrls = array_values(array_filter(array_unique(array_merge(
            (array) ($meta['profile_urls'] ?? []),
            array_filter([$meta['linkedin_url'] ?? null]),
        ))));

        $companyName = $isPerson
            ? ($meta['company'] ?? $meta['company_name'] ?? null)
            : ($meta['company'] ?? $company?->name ?? $discovery->name);
        $contactName = $isPerson ? $discovery->name : ($meta['contact_person'] ?? null);

        $contacts = [];
        $people = collect((array) ($meta['contacts'] ?? []))->filter(fn ($c) => is_array($c) && filled($c['name'] ?? null));
        if ($contactName || $people->isEmpty()) {
            $contacts[] = [
                'name' => $contactName ?: $discovery->name,
                'email' => $meta['email'] ?? null,
                'phone' => $meta['phone'] ?? null,
                'location' => $meta['location'] ?? $company?->location,
                'position' => $meta['title'] ?? null,
                'profile_urls' => $isPerson ? $profileUrls : [],
            ];
        }
        foreach ($people as $person) {
            $contacts[] = [
                'name' => $person['name'], 'email' => $person['email'] ?? null, 'phone' => $person['phone'] ?? null,
                'location' => $person['location'] ?? null, 'position' => $person['title'] ?? $person['position'] ?? null,
                'profile_urls' => array_values(array_filter([$person['linkedin_url'] ?? null])),
            ];
        }

        $payload = $this->normalizePayload([
            'name' => $discovery->name,
            'email' => $meta['email'] ?? $company?->email,
            'phone' => $meta['phone'] ?? $company?->phone,
            'location' => $meta['location'] ?? $company?->location,
            'company_name' => $companyName,
            'website' => $meta['website'] ?? $company?->website,
            'position' => $meta['title'] ?? null,
            'industry' => $meta['industry'] ?? $meta['sector'] ?? $company?->sector,
            'profile_urls' => $profileUrls,
            'source' => $captureMethod === 'social_listening' ? 'social_media' : 'smart_lead',
            'capture_method' => $captureMethod,
            'channel' => $this->channelFromUrls($profileUrls, (string) ($meta['signal_source'] ?? $discovery->source)),
            'summary' => $discovery->summary,
            'next_action' => $meta['next_action'] ?? null,
            'contacts' => $contacts,
        ]);

        $payload['meta'] = array_filter([
            'lead_type' => $discovery->leadType(),
            'icp_relevance_reason' => $meta['icp_relevance_reason'] ?? null,
            'icp_fit_score' => $meta['icp_fit_score'] ?? $discovery->score,
            'discovery_source' => $discovery->source,
            'post_url' => $meta['post_url'] ?? $meta['social_post_url'] ?? null,
            'social_signal_summary' => $meta['social_signal_summary'] ?? null,
            'logo_url' => $company?->logo_url,
            'latitude' => $discovery->latitude,
            'longitude' => $discovery->longitude,
        ], fn ($v) => $v !== null && $v !== '');

        return $payload;
    }

    private function channelFromUrls(array $urls, string $source): string
    {
        $haystack = mb_strtolower(implode(' ', $urls).' '.$source);
        foreach ([
            'linkedin' => 'linkedin', 'instagram' => 'instagram', 'tiktok' => 'tiktok', 'youtube' => 'youtube',
            'facebook' => 'facebook', 'meta' => 'facebook', 'twitter' => 'x', 'x.com' => 'x', 'x_' => 'x',
            'google' => 'google', 'places' => 'google', 'serper' => 'google', 'reddit' => 'other',
        ] as $needle => $channel) {
            if (str_contains($haystack, $needle)) {
                return $channel;
            }
        }

        return 'website';
    }

    /**
     * Factory23 merge-from-create: only blank fields are filled; contacts and
     * profile URLs are appended.
     *
     * @param  array<string, mixed>  $payload
     * @return array<int, string>
     */
    private function fillGaps(CrmLead $lead, array $payload): array
    {
        $updated = [];
        foreach (['email', 'phone', 'location', 'company_name', 'website', 'position', 'industry', 'summary', 'next_action'] as $field) {
            if (blank($lead->{$field}) && filled($payload[$field] ?? null)) {
                $lead->{$field} = $payload[$field];
                $updated[] = $field;
            }
        }
        $urls = array_values(array_unique(array_merge($lead->profile_urls ?? [], $payload['profile_urls'] ?? [])));
        if (count($urls) !== count($lead->profile_urls ?? [])) {
            $lead->profile_urls = $urls;
            $updated[] = 'profile_urls';
        }
        $lead->meta = array_replace($payload['meta'] ?? [], $lead->meta ?? []);
        $lead->last_activity_at = now();
        $lead->save();

        $known = $lead->contacts()->get();
        $order = (int) $known->max('sort_order') + 1;
        foreach ($payload['contacts'] ?? [] as $contact) {
            $match = $known->first(fn (CrmLeadContact $c) => (filled($contact['email']) && mb_strtolower((string) $c->email) === $contact['email'])
                || (filled($contact['phone']) && preg_replace('/\D+/', '', (string) $c->phone) === preg_replace('/\D+/', '', (string) $contact['phone']))
                || mb_strtolower($c->name) === mb_strtolower($contact['name']));
            if (! $match) {
                CrmLeadContact::query()->create(['crm_lead_id' => $lead->id, 'sort_order' => $order++] + $contact);
                $updated[] = 'contacts';
            }
        }

        return array_values(array_unique($updated));
    }

    /**
     * @param  array<int, string>  $updated
     * @return array<string, mixed>
     */
    private function saveResult(Lead $discovery, CrmLead $crm, bool $already, bool $duplicate, array $updated = []): array
    {
        return [
            'lead_id' => $discovery->id,
            'crm_lead_id' => $crm->id,
            'native_crm_lead_id' => $crm->id,
            'pipeline_id' => $crm->pipeline_id,
            'save_status' => Lead::SAVE_SAVED,
            'synced' => true,
            'already_synced' => $already,
            'crm_duplicate' => $duplicate,
            'crm_duplicate_reason' => $duplicate ? 'Matching contact already in your CRM' : null,
            'crm_fields_updated' => $updated,
        ];
    }
}
