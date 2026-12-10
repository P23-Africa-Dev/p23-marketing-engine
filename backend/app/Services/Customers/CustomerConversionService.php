<?php

namespace App\Services\Customers;

use App\Enums\CustomerStatus;
use App\Enums\EngagementStatus;
use App\Models\Crm\CrmLead;
use App\Models\Customers\Customer;
use App\Models\Customers\CustomerActivity;
use App\Models\Customers\CustomerContact;
use App\Models\Customers\CustomerEngagement;
use App\Support\CustomerEngines;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Turns purchases into customers.
 *
 * - A CRM lead entering a won stage (converted_at set) becomes an engagement
 *   on the matching customer, which is created if needed. Leaving the won
 *   stage cancels that engagement; the customer is never deleted.
 * - Manual "Add customer" and legacy website purchases use the same
 *   findOrCreateCustomer / addEngagement building blocks.
 *
 * Every step is idempotent: one engagement per deal (crm_lead_id) or per
 * (source, source_ref).
 */
class CustomerConversionService
{
    public function __construct(
        private readonly CustomerMatcher $matcher,
        private readonly CustomerHealthService $health,
        private readonly AutomationEventRecorder $events,
    ) {}

    /**
     * Bring the customer side in step with a lead's won/not-won state.
     */
    public function syncFromLead(CrmLead $lead): ?Customer
    {
        return $lead->converted_at ? $this->convert($lead) : $this->revert($lead);
    }

    public function convert(CrmLead $lead): Customer
    {
        return DB::transaction(function () use ($lead) {
            $lead->loadMissing(['pipeline', 'contacts']);
            $engagement = CustomerEngagement::withTrashed()->where('crm_lead_id', $lead->id)->first();

            if ($engagement && ! $engagement->trashed() && ! $engagement->isCancelled()) {
                $customer = $engagement->customer;
                $this->linkLead($lead, $customer);

                return $customer;
            }

            $customer = $engagement?->customer ?? $this->customerForLead($lead);
            $engine = CustomerEngines::forLead($lead);
            $startsAt = $lead->converted_at ?? now();
            $value = $lead->budget_amount !== null ? (float) $lead->budget_amount : null;
            $currency = strtoupper((string) ($lead->budget_currency ?: $lead->pipeline?->currency_code ?: 'USD'));
            $productName = (string) (($lead->meta['product_name'] ?? null) ?: ($lead->meta['deal_title'] ?? null) ?: $lead->name ?: CustomerEngines::label($engine));

            if ($engagement) {
                if ($engagement->trashed()) {
                    $engagement->restore();
                }
                $engagement->fill([
                    'customer_id' => $customer->id,
                    'engine' => $engine,
                    'value' => $value,
                    'currency' => $currency,
                    'value_usd' => CustomerEngines::toUsd($value, $currency),
                    'status' => EngagementStatus::ONBOARDING->value,
                    'cancelled_at' => null,
                ])->save();
            } else {
                $engagement = $this->addEngagement($customer, [
                    'crm_lead_id' => $lead->id,
                    'engine' => $engine,
                    'product_name' => $productName,
                    'value' => $value,
                    'currency' => $currency,
                    'starts_at' => $startsAt,
                    'source' => 'crm',
                    'source_ref' => 'crm_lead:'.$lead->id,
                ], refresh: false);
            }

            $this->linkLead($lead, $customer);
            $this->copyContacts($customer, $lead);
            $this->activity($customer, [
                'type' => 'conversion',
                'title' => 'Converted via '.CustomerEngines::label($engine).': '.$productName,
                'body' => $this->valueLine($value, $currency, $lead),
                'happened_at' => $startsAt,
                'user_id' => $lead->assigned_to_user_id,
                'source' => 'crm',
                'source_ref' => 'crm_lead:'.$lead->id.':converted:'.$startsAt->timestamp,
                'meta' => ['crm_lead_id' => $lead->id, 'engagement_id' => $engagement->id, 'engine' => $engine],
            ]);

            $this->health->refresh($customer->fresh());
            $this->events->engagementStarted($customer->fresh(), $engagement, now());

            return $customer->fresh();
        });
    }

    /**
     * The deal left its won stage: cancel the engagement it created.
     */
    public function revert(CrmLead $lead): ?Customer
    {
        $engagement = CustomerEngagement::query()->where('crm_lead_id', $lead->id)->first();
        if (! $engagement || $engagement->isCancelled()) {
            return null;
        }

        return DB::transaction(function () use ($engagement, $lead) {
            $engagement->forceFill(['status' => EngagementStatus::CANCELLED->value, 'cancelled_at' => now()])->save();
            $customer = $engagement->customer;
            $this->activity($customer, [
                'type' => 'deal_reopened',
                'title' => 'Deal reopened: '.$engagement->product_name,
                'body' => 'Moved out of a won stage in the CRM; removed from lifetime value.',
                'happened_at' => now(),
                'source' => 'crm',
                'source_ref' => 'crm_lead:'.$lead->id.':reopened:'.now()->timestamp,
                'meta' => ['crm_lead_id' => $lead->id, 'engagement_id' => $engagement->id],
            ]);

            return $this->health->refresh($customer->fresh());
        });
    }

    /**
     * @param  array<string, mixed>  $attributes  name, industry, city, country, website, email, phone, owner_user_id, source_crm_lead_id, customer_since
     * @param  array<int, ?string>  $emails  extra emails to match on
     */
    public function findOrCreateCustomer(int $organizationId, array $attributes, array $emails = []): Customer
    {
        $existing = $this->matcher->find($organizationId, [
            'name' => $attributes['name'] ?? null,
            'website' => $attributes['website'] ?? null,
            'emails' => array_merge([$attributes['email'] ?? null], $emails),
        ]);

        if ($existing) {
            $this->fillGaps($existing, $attributes);

            return $existing;
        }

        $name = trim((string) ($attributes['name'] ?? '')) ?: 'Unnamed customer';

        return Customer::query()->create([
            'organization_id' => $organizationId,
            'source_crm_lead_id' => $attributes['source_crm_lead_id'] ?? null,
            'owner_user_id' => $attributes['owner_user_id'] ?? null,
            'name' => $name,
            'normalized_name' => CustomerMatcher::normalizeName($name),
            'domain' => CustomerMatcher::domainFromUrl($attributes['website'] ?? null)
                ?? CustomerMatcher::domainFromEmail($attributes['email'] ?? null),
            'industry' => $attributes['industry'] ?? null,
            'city' => $attributes['city'] ?? null,
            'country' => $attributes['country'] ?? null,
            'website' => $attributes['website'] ?? null,
            'email' => $attributes['email'] ?? null,
            'phone' => $attributes['phone'] ?? null,
            'status' => CustomerStatus::ONBOARDING->value,
            'status_changed_at' => now(),
            'customer_since' => $attributes['customer_since'] ?? now(),
            'last_activity_at' => $attributes['customer_since'] ?? now(),
            'meta' => $attributes['meta'] ?? null,
        ]);
    }

    /**
     * @param  array<string, mixed>  $data  engine, product_name, value, currency, starts_at, ends_at?, tier?, billing_type?, crm_lead_id?, source, source_ref?, onboarding_steps_total?, meta?
     */
    public function addEngagement(Customer $customer, array $data, bool $refresh = true): CustomerEngagement
    {
        $engine = CustomerEngines::normalize($data['engine'] ?? null) ?? CustomerEngines::default();
        $startsAt = isset($data['starts_at']) ? Carbon::parse($data['starts_at']) : now();
        $billing = $data['billing_type'] ?? CustomerEngines::billingType($engine);
        $endsAt = $data['ends_at'] ?? null;
        if (! $endsAt && $billing === 'term' && ($months = CustomerEngines::termMonths($engine))) {
            $endsAt = $startsAt->copy()->addMonths($months);
        }
        $value = isset($data['value']) && $data['value'] !== '' ? (float) $data['value'] : null;
        $currency = strtoupper((string) ($data['currency'] ?? 'USD'));

        if (! empty($data['source_ref'])) {
            $existing = CustomerEngagement::query()->where('organization_id', $customer->organization_id)
                ->where('source', $data['source'] ?? 'manual')->where('source_ref', $data['source_ref'])->first();
            if ($existing) {
                return $existing;
            }
        }

        $engagement = CustomerEngagement::query()->create([
            'organization_id' => $customer->organization_id,
            'customer_id' => $customer->id,
            'crm_lead_id' => $data['crm_lead_id'] ?? null,
            'engine' => $engine,
            'product_name' => (string) ($data['product_name'] ?? CustomerEngines::label($engine)),
            'tier' => $data['tier'] ?? null,
            'billing_type' => $billing,
            'value' => $value,
            'currency' => $currency,
            'value_usd' => CustomerEngines::toUsd($value, $currency),
            'starts_at' => $startsAt,
            'ends_at' => $endsAt,
            'status' => $data['status'] ?? EngagementStatus::ONBOARDING->value,
            'onboarding_steps_total' => (int) ($data['onboarding_steps_total'] ?? 0),
            'source' => $data['source'] ?? 'manual',
            'source_ref' => $data['source_ref'] ?? null,
            'meta' => $data['meta'] ?? null,
        ]);

        if ($customer->customer_since === null || $startsAt->lt($customer->customer_since)) {
            $customer->forceFill(['customer_since' => $startsAt])->save();
        }

        if ($refresh) {
            $this->health->refresh($customer->fresh());
            $this->events->engagementStarted($customer->fresh(), $engagement, now());
        }

        return $engagement;
    }

    /**
     * @param  array<string, mixed>  $data  type, title, body?, happened_at?, user_id?, source?, source_ref?, meta?
     */
    public function activity(Customer $customer, array $data): CustomerActivity
    {
        $attributes = [
            'organization_id' => $customer->organization_id,
            'customer_id' => $customer->id,
            'user_id' => $data['user_id'] ?? null,
            'type' => $data['type'] ?? 'note',
            'title' => Str::limit((string) $data['title'], 250, ''),
            'body' => $data['body'] ?? null,
            'happened_at' => $data['happened_at'] ?? now(),
            'source' => $data['source'] ?? 'manual',
            'meta' => $data['meta'] ?? null,
        ];

        if (! empty($data['source_ref'])) {
            return CustomerActivity::query()->firstOrCreate(
                ['customer_id' => $customer->id, 'source_ref' => $data['source_ref']],
                $attributes,
            );
        }

        return CustomerActivity::query()->create($attributes);
    }

    /**
     * @param  array<int, array{name?: ?string, email?: ?string, phone?: ?string, role?: ?string}>  $people
     */
    public function addContacts(Customer $customer, array $people, string $source): void
    {
        $hasPrimary = CustomerContact::query()->where('customer_id', $customer->id)->where('is_primary', true)->exists();

        foreach ($people as $person) {
            $name = trim((string) ($person['name'] ?? ''));
            $email = filled($person['email'] ?? null) ? Str::lower(trim((string) $person['email'])) : null;
            if ($name === '' && $email === null) {
                continue;
            }

            $query = CustomerContact::query()->where('customer_id', $customer->id);
            $existing = $email
                ? (clone $query)->where('email', $email)->first()
                : (clone $query)->whereNull('email')->whereRaw('LOWER(name) = ?', [Str::lower($name)])->first();

            if ($existing) {
                $existing->fill(array_filter([
                    'phone' => $existing->phone ?: ($person['phone'] ?? null),
                    'role' => $existing->role ?: ($person['role'] ?? null),
                ]))->save();

                continue;
            }

            CustomerContact::query()->create([
                'organization_id' => $customer->organization_id,
                'customer_id' => $customer->id,
                'name' => $name !== '' ? $name : Str::before((string) $email, '@'),
                'email' => $email,
                'phone' => $person['phone'] ?? null,
                'role' => $person['role'] ?? null,
                'is_primary' => ! $hasPrimary,
                'source' => $source,
            ]);
            $hasPrimary = true;
        }
    }

    private function customerForLead(CrmLead $lead): Customer
    {
        if ($lead->customer_id && ($customer = Customer::query()->find($lead->customer_id))) {
            return $customer;
        }
        if ($customer = Customer::query()->where('source_crm_lead_id', $lead->id)->first()) {
            return $customer;
        }

        [$city, $country] = $this->splitLocation($lead->location);
        $companyName = $lead->company_name ?: $lead->name;

        return $this->findOrCreateCustomer((int) $lead->organization_id, [
            'name' => $companyName,
            'industry' => $lead->industry,
            'city' => $city,
            'country' => $country,
            'website' => $lead->website,
            'email' => $lead->company_email ?: $lead->email,
            'phone' => $lead->phone,
            'owner_user_id' => $lead->assigned_to_user_id ?? $lead->created_by_user_id,
            'source_crm_lead_id' => $lead->id,
            'customer_since' => $lead->converted_at ?? now(),
        ], array_merge([$lead->email], $lead->contacts->pluck('email')->all()));
    }

    private function linkLead(CrmLead $lead, Customer $customer): void
    {
        if ((int) $lead->customer_id !== (int) $customer->id) {
            $lead->forceFill(['customer_id' => $customer->id])->saveQuietly();
        }
    }

    private function copyContacts(Customer $customer, CrmLead $lead): void
    {
        $people = [];
        if ($lead->company_name && filled($lead->name) && $lead->name !== $lead->company_name) {
            $people[] = ['name' => $lead->name, 'email' => $lead->email, 'phone' => $lead->phone, 'role' => $lead->position];
        }
        foreach ($lead->contacts as $contact) {
            $people[] = ['name' => $contact->name, 'email' => $contact->email, 'phone' => $contact->phone, 'role' => $contact->position];
        }
        if ($people === [] && filled($lead->email)) {
            $people[] = ['name' => $lead->name, 'email' => $lead->email, 'phone' => $lead->phone, 'role' => $lead->position];
        }
        $this->addContacts($customer, $people, 'crm');
    }

    /**
     * @param  array<string, mixed>  $attributes
     */
    private function fillGaps(Customer $customer, array $attributes): void
    {
        $changed = false;
        foreach (['industry', 'city', 'country', 'website', 'email', 'phone', 'owner_user_id'] as $field) {
            if (blank($customer->{$field}) && filled($attributes[$field] ?? null)) {
                $customer->{$field} = $attributes[$field];
                $changed = true;
            }
        }
        if (! $customer->domain) {
            $customer->domain = CustomerMatcher::domainFromUrl($customer->website) ?? CustomerMatcher::domainFromEmail($customer->email);
            $changed = $changed || $customer->domain !== null;
        }
        if ($changed) {
            $customer->save();
        }
    }

    /**
     * "Lagos, Nigeria" → ["Lagos", "Nigeria"]; "Kenya" → [null, "Kenya"].
     *
     * @return array{0: ?string, 1: ?string}
     */
    public function splitLocation(?string $location): array
    {
        $parts = array_values(array_filter(array_map('trim', explode(',', (string) $location))));
        if ($parts === []) {
            return [null, null];
        }
        if (count($parts) === 1) {
            return [null, $parts[0]];
        }

        return [$parts[0], $parts[count($parts) - 1]];
    }

    private function valueLine(?float $value, string $currency, CrmLead $lead): string
    {
        $parts = [];
        if ($value !== null) {
            $parts[] = $currency.' '.number_format($value, 0);
        }
        if ($lead->assignee) {
            $parts[] = 'Won by '.$lead->assignee->name;
        }

        return implode(' · ', $parts);
    }
}
