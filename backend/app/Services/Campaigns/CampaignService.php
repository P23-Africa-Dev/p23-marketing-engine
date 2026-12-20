<?php

namespace App\Services\Campaigns;

use App\Models\Marketing\Campaign;
use App\Models\User;
use App\Services\Crm\CrmLeadService;
use App\Support\CustomerEngines;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Create, change and delete campaigns (admins and supervisors). */
class CampaignService
{
    /** Channels a campaign can run on (the form's options). */
    public const CHANNELS = ['email', 'social', 'paid_search', 'paid_social', 'events', 'partners', 'content', 'other'];

    public function __construct(private readonly CrmLeadService $crm) {}

    /** @param array<string, mixed> $input */
    public function create(User $user, array $input): Campaign
    {
        $data = $this->validate($input, null);
        $campaign = Campaign::query()->create($data + [
            'organization_id' => $this->crm->org()->id,
            'owner_id' => $data['owner_id'] ?? $user->id,
        ]);
        Cache::increment('reporting:version');

        return $campaign;
    }

    /** @param array<string, mixed> $input */
    public function update(Campaign $campaign, array $input): Campaign
    {
        $campaign->update($this->validate($input, $campaign));
        Cache::increment('reporting:version');

        return $campaign->refresh();
    }

    public function delete(Campaign $campaign): void
    {
        $campaign->delete();
        Cache::increment('reporting:version');
    }

    public function find(int $id): Campaign
    {
        return Campaign::query()->where('organization_id', $this->crm->org()->id)->findOrFail($id);
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    private function validate(array $input, ?Campaign $existing): array
    {
        if (isset($input['utm_campaign']) && is_string($input['utm_campaign'])) {
            $input['utm_campaign'] = Campaign::normalizeUtm($input['utm_campaign']);
        }
        $sometimes = $existing ? 'sometimes' : 'required';

        $validator = Validator::make($input, [
            'name' => [$sometimes, 'string', 'max:150'],
            'utm_campaign' => [$sometimes, 'string', 'max:150', 'regex:/^[a-z0-9][a-z0-9._+\- ]*$/',
                Rule::unique('campaigns', 'utm_campaign')->where('organization_id', $this->crm->org()->id)->ignore($existing?->id)],
            'engine' => ['sometimes', 'nullable', Rule::in(CustomerEngines::slugs())],
            'channel' => ['sometimes', 'nullable', Rule::in(self::CHANNELS)],
            'budget_gbp' => ['sometimes', 'numeric', 'min:0', 'max:100000000'],
            'spend_gbp' => ['sometimes', 'numeric', 'min:0', 'max:100000000'],
            'starts_on' => ['sometimes', 'nullable', 'date'],
            'ends_on' => ['sometimes', 'nullable', 'date'],
            'paused' => ['sometimes', 'boolean'],
            'owner_id' => ['sometimes', 'nullable', 'integer', Rule::exists('users', 'id')],
            'notes' => ['sometimes', 'nullable', 'string', 'max:2000'],
        ], [
            'utm_campaign.regex' => 'Use letters, numbers, spaces, dots, dashes, underscores or plus signs, as in the link\'s utm_campaign.',
            'utm_campaign.unique' => 'Another campaign already uses this tag.',
        ]);
        $data = $validator->validate();

        $starts = $data['starts_on'] ?? $existing?->starts_on?->toDateString();
        $ends = $data['ends_on'] ?? $existing?->ends_on?->toDateString();
        if ($starts && $ends && $ends < $starts) {
            throw ValidationException::withMessages(['ends_on' => ['The end date must be on or after the start date.']]);
        }

        return $data;
    }
}
