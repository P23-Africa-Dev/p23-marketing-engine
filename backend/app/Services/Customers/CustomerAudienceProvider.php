<?php

namespace App\Services\Customers;

use App\Models\Customers\Customer;
use App\Models\Customers\CustomerContact;
use App\Models\User;
use App\Support\CustomerEngines;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Str;

/**
 * Email Automation's audience source for Customers: who to email, with the
 * template variables from guides/email-automation-ai-specs.md §5 pre-filled.
 * Contacts that opted out (unsubscribe / hard bounce) are always excluded.
 */
class CustomerAudienceProvider
{
    public function __construct(private readonly CustomerService $customers) {}

    /**
     * Saved segments: named filter sets, matched to the Email Automation
     * trigger or automation type that usually uses them.
     *
     * @return array<int, array<string, mixed>>
     */
    public function segments(): array
    {
        $atRisk = (int) config('customers.health.at_risk_below', 65);

        return [
            ['key' => 'at_risk', 'label' => 'At-risk customers', 'description' => "Health below {$atRisk}", 'filters' => ['status' => 'at_risk'], 'trigger' => 'customer_health_drop', 'automation_type' => 're_engagement_winback'],
            ['key' => 'renewing_30', 'label' => 'Renewing in 30 days', 'description' => 'Term engagements ending within 30 days', 'filters' => ['renewal_within_days' => 30], 'trigger' => 'milestone_renewal', 'automation_type' => 'milestone_renewal'],
            ['key' => 'inactive_21', 'label' => 'No contact in 21+ days', 'description' => 'Customers nobody has touched for three weeks', 'filters' => ['inactive_days' => (int) config('customers.health.inactivity_days', 21)], 'trigger' => 'inactivity_21d', 'automation_type' => 're_engagement_winback'],
            ['key' => 'new_members_quarter', 'label' => 'New members this quarter', 'description' => 'Membership customers who joined in the last 90 days', 'filters' => ['engine' => 'membership', 'since_days' => 90], 'trigger' => 'engagement.started', 'automation_type' => 'onboarding_welcome'],
            ['key' => 'onboarding', 'label' => 'Onboarding customers', 'description' => 'In their first 30 days or with open onboarding steps', 'filters' => ['status' => 'onboarding'], 'trigger' => 'engagement.started', 'automation_type' => 'onboarding_welcome'],
            ['key' => 'single_engine', 'label' => 'Single-engine customers', 'description' => 'Cross-sell audience: customers in only one engine', 'filters' => ['engine_count' => 1], 'trigger' => null, 'automation_type' => 'sequential_nurture'],
            ['key' => 'inactive', 'label' => 'Inactive customers', 'description' => 'Win-back audience: nothing live any more', 'filters' => ['status' => 'inactive'], 'trigger' => null, 'automation_type' => 're_engagement_winback'],
        ];
    }

    /**
     * @param  array<string, mixed>  $filters  Customers list filters
     * @return array<string, mixed>
     */
    public function preview(User $user, array $filters, bool $primaryOnly = false, int $sample = 10): array
    {
        $customerQuery = $this->customers->filter($user, $filters)->select('customers.id');
        $contacts = $this->contactQuery($customerQuery, $primaryOnly);

        return [
            'customers' => (clone $this->customers->filter($user, $filters))->count(),
            'recipients' => (clone $contacts)->count(),
            'excluded_opted_out' => CustomerContact::query()->whereIn('customer_id', clone $customerQuery)->where('email_opt_out', true)->count(),
            'sample' => $sample > 0
                ? (clone $contacts)->with(['customer.owner:id,name,email'])->limit($sample)->get()->map(fn (CustomerContact $c) => $this->recipient($c))->all()
                : [],
        ];
    }

    /**
     * Every recipient for the filters, for a sender to iterate.
     *
     * @param  array<string, mixed>  $filters
     * @return \Generator<int, array<string, mixed>>
     */
    public function recipients(User $user, array $filters, bool $primaryOnly = false): \Generator
    {
        $customerQuery = $this->customers->filter($user, $filters)->select('customers.id');
        foreach ($this->contactQuery($customerQuery, $primaryOnly)->with(['customer.owner:id,name,email'])->lazyById(200) as $contact) {
            yield $this->recipient($contact);
        }
    }

    private function contactQuery(Builder $customerIds, bool $primaryOnly): Builder
    {
        return CustomerContact::query()
            ->whereIn('customer_id', $customerIds)
            ->whereNotNull('email')->where('email', '!=', '')
            ->where('email_opt_out', false)
            ->when($primaryOnly, fn (Builder $q) => $q->where('is_primary', true))
            ->orderBy('customer_id')->orderByDesc('is_primary')->orderBy('id');
    }

    /**
     * @return array<string, mixed>
     */
    public function recipient(CustomerContact $contact): array
    {
        /** @var Customer $customer */
        $customer = $contact->customer;

        return [
            'contact_id' => $contact->id,
            'customer_id' => $customer->id,
            'email' => $contact->email,
            'variables' => [
                'first_name' => Str::before(trim($contact->name), ' ') ?: $contact->name,
                'company_name' => $customer->name,
                'role_title' => $contact->role,
                'primary_engine' => $customer->primary_engine ? CustomerEngines::label($customer->primary_engine) : null,
                'corridor_market' => $customer->country,
                'owner_name' => $customer->owner?->name,
                'owner_email' => $customer->owner?->email,
                'customer_status' => $customer->status,
                'health_score' => $customer->health_score,
            ],
        ];
    }
}
