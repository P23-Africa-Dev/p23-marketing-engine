<?php

namespace App\Services\Customers;

use App\Enums\EngagementStatus;
use App\Models\Crm\CrmLead;
use App\Models\Crm\CrmPipeline;
use App\Models\Customers\Customer;
use App\Models\Customers\CustomerContact;
use App\Models\Customers\CustomerEngagement;
use App\Models\User;
use App\Services\Crm\CrmLeadService;
use App\Support\CustomerEngines;
use Illuminate\Support\Arr;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * The Customers page's write actions: add customer, edit, expansion deal
 * (a real CRM lead), log activity, contacts and engagements. Every write
 * re-derives health and status.
 */
class CustomerWriteService
{
    public function __construct(
        private readonly CustomerService $customers,
        private readonly CustomerConversionService $conversion,
        private readonly CustomerHealthService $health,
        private readonly CustomerMatcher $matcher,
        private readonly AutomationEventRecorder $events,
        private readonly CrmLeadService $crm,
    ) {}

    /**
     * @param  array<string, mixed>  $data
     * @return array{0: Customer, 1: bool} the customer and whether it matched an existing one
     */
    public function create(array $data, User $user): array
    {
        $orgId = $this->customers->org()->id;
        $owner = $this->customers->canManage($user) ? ($data['owner_user_id'] ?? $user->id) : $user->id;
        $contactEmails = array_column($data['contacts'] ?? [], 'email');

        return DB::transaction(function () use ($data, $user, $orgId, $owner, $contactEmails) {
            $existing = $this->matcher->find($orgId, [
                'name' => $data['name'], 'website' => $data['website'] ?? null,
                'emails' => array_merge([$data['email'] ?? null], $contactEmails),
            ]);
            $customer = $this->conversion->findOrCreateCustomer($orgId, array_merge(
                Arr::only($data, ['name', 'industry', 'city', 'country', 'website', 'email', 'phone']),
                ['owner_user_id' => $owner, 'customer_since' => isset($data['starts_at']) ? Carbon::parse($data['starts_at']) : now()],
            ), $contactEmails);

            $engine = $data['engine'];
            $product = trim((string) ($data['product_name'] ?? '')) ?: CustomerEngines::label($engine);
            $engagement = $this->conversion->addEngagement($customer, [
                'engine' => $engine,
                'product_name' => $product,
                'tier' => $data['tier'] ?? null,
                'value' => $data['value'] ?? null,
                'currency' => strtoupper((string) ($data['currency'] ?? 'GBP')),
                'starts_at' => $data['starts_at'] ?? now(),
                'source' => 'manual',
            ], refresh: false);

            $this->conversion->addContacts($customer, $data['contacts'] ?? [], 'manual');
            $this->conversion->activity($customer, [
                'type' => 'conversion',
                'title' => ($existing ? 'New purchase: ' : 'Customer added: ').$product,
                'body' => trim(CustomerEngines::label($engine).($engagement->value !== null ? ' · '.$engagement->currency.' '.number_format((float) $engagement->value, 0) : '').' · Added by '.$user->name),
                'user_id' => $user->id,
                'source' => 'manual',
                'meta' => ['engagement_id' => $engagement->id],
            ]);

            $customer = $this->health->refresh($customer->fresh());
            $this->events->engagementStarted($customer, $engagement, now());

            return [$customer, $existing !== null];
        });
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function update(Customer $customer, array $data, User $user): Customer
    {
        $manager = $this->customers->canManage($user);
        if (! $manager && (array_key_exists('owner_user_id', $data) || array_key_exists('pinned_status', $data))) {
            abort(403, 'Only admins and supervisors can reassign customers or pin a status.');
        }

        $customer->fill(Arr::only($data, ['name', 'industry', 'city', 'country', 'website', 'email', 'phone', 'owner_user_id']));
        if ($customer->isDirty('name')) {
            $customer->normalized_name = CustomerMatcher::normalizeName($customer->name);
        }
        if ($customer->isDirty('website') || $customer->isDirty('email')) {
            $customer->domain = CustomerMatcher::domainFromUrl($customer->website) ?? CustomerMatcher::domainFromEmail($customer->email) ?? $customer->domain;
        }

        if (array_key_exists('pinned_status', $data)) {
            $customer->pinned_status = $data['pinned_status'];
            $customer->pinned_status_reason = $data['pinned_status'] ? ($data['pinned_status_reason'] ?? null) : null;
            $customer->pinned_by_user_id = $data['pinned_status'] ? $user->id : null;
            $customer->pinned_at = $data['pinned_status'] ? now() : null;
        }
        $customer->save();

        return $this->health->refresh($customer);
    }

    /**
     * Expansion opportunity: a real CRM lead linked to the customer, in the
     * pipeline of the chosen engine. When it is won it lands back on this
     * customer as a new engagement.
     *
     * @param  array<string, mixed>  $data
     */
    public function createDeal(Customer $customer, array $data, User $user): CrmLead
    {
        $engine = CustomerEngines::normalize($data['engine'] ?? null) ?? $customer->primary_engine ?? CustomerEngines::default();
        $this->crm->ensureDefaults();
        $pipeline = CrmPipeline::query()->where('organization_id', $customer->organization_id)->where('engine', $engine)->orderBy('sort_order')->first();

        /** @var CustomerContact|null $contact */
        $contact = isset($data['contact_id'])
            ? $customer->contacts()->find($data['contact_id'])
            : $customer->contacts()->first();

        return DB::transaction(function () use ($customer, $data, $user, $engine, $pipeline, $contact) {
            $lead = $this->crm->create(array_filter([
                'pipeline_id' => $pipeline?->id,
                'name' => $data['title'],
                'company_name' => $customer->name,
                'email' => $contact?->email,
                'phone' => $contact?->phone,
                'website' => $customer->website,
                'industry' => $customer->industry,
                'location' => implode(', ', array_filter([$customer->city, $customer->country])) ?: null,
                'position' => $contact?->role,
                'budget_amount' => $data['value'] ?? null,
                'budget_currency' => strtoupper((string) ($data['currency'] ?? 'GBP')),
                'engine' => $engine,
                'source' => 'customer_expansion',
                'capture_method' => 'customer',
                'priority' => 'high',
                'assigned_to_user_id' => $customer->owner_user_id ?? $user->id,
                'summary' => $data['notes'] ?? null,
                'meta' => ['deal_title' => $data['title'], 'product_name' => $data['title'], 'customer_id' => $customer->id],
                'contacts' => $contact ? [['name' => $contact->name, 'email' => $contact->email, 'phone' => $contact->phone, 'position' => $contact->role]] : null,
            ], fn ($v) => $v !== null), $user);
            $lead->forceFill(['customer_id' => $customer->id])->saveQuietly();

            $value = isset($data['value']) ? strtoupper((string) ($data['currency'] ?? 'GBP')).' '.number_format((float) $data['value'], 0).' · ' : '';
            $this->conversion->activity($customer, [
                'type' => 'deal',
                'title' => 'Opportunity: '.$data['title'],
                'body' => $value.CustomerEngines::label($engine).' · Created by '.$user->name,
                'user_id' => $user->id,
                'source' => 'manual',
                'meta' => ['crm_lead_id' => $lead->id, 'engine' => $engine],
            ]);
            $this->touch($customer);

            return $lead;
        });
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function logActivity(Customer $customer, array $data, User $user): void
    {
        $this->conversion->activity($customer, [
            'type' => $data['type'] ?? 'note',
            'title' => $data['title'],
            'body' => $data['body'] ?? null,
            'happened_at' => isset($data['happened_at']) ? Carbon::parse($data['happened_at']) : now(),
            'user_id' => $user->id,
            'source' => 'manual',
        ]);
        $this->touch($customer);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function saveContact(Customer $customer, CustomerContact $contact, array $data): CustomerContact
    {
        return DB::transaction(function () use ($customer, $contact, $data) {
            if (array_key_exists('email', $data) && $data['email']) {
                $data['email'] = Str::lower(trim((string) $data['email']));
                $duplicate = $customer->contacts()->where('email', $data['email'])->when($contact->exists, fn ($q) => $q->whereKeyNot($contact->id))->exists();
                if ($duplicate) {
                    throw ValidationException::withMessages(['email' => 'This customer already has a contact with that email.']);
                }
            }

            $contact->fill(Arr::only($data, ['name', 'email', 'phone', 'role', 'is_primary', 'email_opt_out']));
            if (! $contact->exists) {
                $contact->organization_id = $customer->organization_id;
                $contact->customer_id = $customer->id;
                $contact->source = 'manual';
                $contact->is_primary = (bool) ($data['is_primary'] ?? ! $customer->contacts()->where('is_primary', true)->exists());
            }
            if ($contact->isDirty('email_opt_out')) {
                $contact->opted_out_at = $contact->email_opt_out ? now() : null;
            }
            $contact->save();

            if ($contact->is_primary) {
                $customer->contacts()->whereKeyNot($contact->id)->where('is_primary', true)->update(['is_primary' => false]);
            }

            return $contact->fresh();
        });
    }

    public function deleteContact(Customer $customer, CustomerContact $contact): void
    {
        DB::transaction(function () use ($customer, $contact) {
            $wasPrimary = $contact->is_primary;
            $contact->delete();
            if ($wasPrimary && ($next = $customer->contacts()->first())) {
                $next->forceFill(['is_primary' => true])->save();
            }
        });
    }

    /**
     * Add a purchase, or renew a term engagement (renew_from_id).
     *
     * @param  array<string, mixed>  $data
     */
    public function addEngagement(Customer $customer, array $data, User $user): CustomerEngagement
    {
        return DB::transaction(function () use ($customer, $data, $user) {
            if (! empty($data['renew_from_id'])) {
                /** @var CustomerEngagement $previous */
                $previous = $customer->engagements()->findOrFail($data['renew_from_id']);
                $starts = isset($data['starts_at']) ? Carbon::parse($data['starts_at']) : ($previous->ends_at ?? now());
                $months = CustomerEngines::termMonths($previous->engine) ?? 12;
                $engagement = $this->conversion->addEngagement($customer, [
                    'engine' => $previous->engine,
                    'product_name' => $data['product_name'] ?? $previous->product_name,
                    'tier' => $data['tier'] ?? $previous->tier,
                    'billing_type' => $previous->billing_type === 'one_off' ? 'term' : $previous->billing_type,
                    'value' => $data['value'] ?? $previous->value,
                    'currency' => $data['currency'] ?? $previous->currency,
                    'starts_at' => $starts,
                    'ends_at' => $data['ends_at'] ?? $starts->copy()->addMonths($months),
                    'status' => EngagementStatus::ACTIVE->value,
                    'source' => 'renewal',
                    'source_ref' => 'renewal:'.$previous->id,
                ], refresh: false);
                $engagement->forceFill(['renewed_from_id' => $previous->id])->save();
                if (! in_array($previous->status, [EngagementStatus::CANCELLED->value, EngagementStatus::EXPIRED->value], true)) {
                    $previous->forceFill(['status' => EngagementStatus::COMPLETED->value])->save();
                }
                $title = 'Renewed: '.$engagement->product_name.($engagement->tier ? ' ('.ucfirst($engagement->tier).')' : '');
            } else {
                $engagement = $this->conversion->addEngagement($customer, [
                    'engine' => $data['engine'],
                    'product_name' => $data['product_name'],
                    'tier' => $data['tier'] ?? null,
                    'billing_type' => $data['billing_type'] ?? null,
                    'value' => $data['value'] ?? null,
                    'currency' => strtoupper((string) ($data['currency'] ?? 'GBP')),
                    'starts_at' => $data['starts_at'] ?? now(),
                    'ends_at' => $data['ends_at'] ?? null,
                    'onboarding_steps_total' => $data['onboarding_steps_total'] ?? 0,
                    'source' => 'manual',
                ], refresh: false);
                $title = 'New purchase: '.$engagement->product_name;
            }

            $this->conversion->activity($customer, [
                'type' => 'renewal',
                'title' => $title,
                'body' => trim(CustomerEngines::label($engagement->engine).($engagement->value !== null ? ' · '.$engagement->currency.' '.number_format((float) $engagement->value, 0) : '').' · '.$user->name),
                'user_id' => $user->id,
                'source' => 'manual',
                'meta' => ['engagement_id' => $engagement->id],
            ]);
            $customer = $this->health->refresh($customer->fresh());
            $this->events->engagementStarted($customer, $engagement, now());

            return $engagement->fresh();
        });
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function updateEngagement(Customer $customer, CustomerEngagement $engagement, array $data, User $user): CustomerEngagement
    {
        return DB::transaction(function () use ($customer, $engagement, $data, $user) {
            $before = $engagement->status;
            $engagement->fill(Arr::only($data, ['status', 'product_name', 'tier', 'value', 'currency', 'ends_at', 'onboarding_steps_total', 'onboarding_steps_done']));
            if ($engagement->isDirty('currency') && $engagement->currency) {
                $engagement->currency = strtoupper($engagement->currency);
            }
            if ($engagement->isDirty(['value', 'currency'])) {
                $engagement->value_usd = CustomerEngines::toUsd($engagement->value !== null ? (float) $engagement->value : null, $engagement->currency);
            }
            if ($engagement->onboarding_steps_total > 0 && $engagement->onboarding_steps_done >= $engagement->onboarding_steps_total
                && $engagement->status === EngagementStatus::ONBOARDING->value) {
                $engagement->onboarding_steps_done = $engagement->onboarding_steps_total;
                $engagement->status = EngagementStatus::ACTIVE->value;
            }
            if ($engagement->isDirty('status')) {
                $engagement->cancelled_at = $engagement->status === EngagementStatus::CANCELLED->value ? now() : null;
            }
            $engagement->save();

            if ($engagement->status !== $before) {
                $this->conversion->activity($customer, [
                    'type' => 'system',
                    'title' => Str::headline($engagement->status).': '.$engagement->product_name,
                    'body' => 'Updated by '.$user->name,
                    'user_id' => $user->id,
                    'source' => 'manual',
                    'meta' => ['engagement_id' => $engagement->id, 'from' => $before, 'to' => $engagement->status],
                ]);
            }

            $customer = $this->health->refresh($customer->fresh());
            if ($engagement->status === EngagementStatus::COMPLETED->value && $before !== EngagementStatus::COMPLETED->value) {
                $this->events->engagementCompleted($customer, $engagement, now());
            }

            return $engagement->fresh();
        });
    }

    private function touch(Customer $customer): void
    {
        $customer->forceFill(['last_activity_at' => now()])->save();
        $this->health->refresh($customer->fresh());
    }
}
