<?php

namespace App\Services\Customers;

use App\Enums\CustomerStatus;
use App\Enums\EngagementStatus;
use App\Models\Crm\CrmLabel;
use App\Models\Crm\CrmLead;
use App\Models\Customers\Customer;
use App\Models\Customers\CustomerContact;
use App\Models\Customers\CustomerEngagement;
use App\Models\Organization;
use App\Models\User;
use App\Support\CustomerEngines;
use App\Support\OrgContext;
use App\Support\Roles;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

/**
 * Customers list, filters, facets and the API shape (lib/api/contracts/customers.ts).
 *
 * Access mirrors the CRM: admins and supervisors see every customer; staff
 * see the customers they own.
 */
class CustomerService
{
    public const SORTS = ['name', '-name', 'lifetime_value', '-lifetime_value', 'health', '-health', 'last_activity', '-last_activity', 'customer_since', '-customer_since'];

    /** @var array<int, array<int, string>> */
    private array $closedSlugCache = [];

    public function __construct(private readonly CustomerHealthService $health) {}

    public function org(): Organization
    {
        return OrgContext::require();
    }

    public function canManage(User $user): bool
    {
        return in_array($user->primaryRole(), [Roles::ADMIN, Roles::SUPERVISOR], true);
    }

    public function assertCanManage(User $user): void
    {
        abort_unless($this->canManage($user), 403, 'Only admins and supervisors can do this.');
    }

    public function visible(User $user): Builder
    {
        $query = Customer::query()->where('customers.organization_id', $this->org()->id);
        if (! $this->canManage($user)) {
            $query->where('customers.owner_user_id', $user->id);
        }

        return $query;
    }

    public function findVisible(User $user, int $id): Customer
    {
        return $this->visible($user)->findOrFail($id);
    }

    /**
     * @param  array<string, mixed>  $filters  engine, status, country, owner_id, q, include_inactive, ids
     * @param  array<int, string>  $except  filter keys to ignore (for facets)
     */
    public function filter(User $user, array $filters, array $except = []): Builder
    {
        $query = $this->visible($user);
        $has = fn (string $key) => ! in_array($key, $except, true) && filled($filters[$key] ?? null);

        if ($has('engine') && ($engine = CustomerEngines::normalize((string) $filters['engine']))) {
            $query->whereHas('engagements', fn (Builder $q) => $q->where('engine', $engine)
                ->where('status', '!=', EngagementStatus::CANCELLED->value));
        }

        if ($has('status')) {
            $statuses = array_values(array_intersect(CustomerStatus::values(), (array) (is_array($filters['status']) ? $filters['status'] : explode(',', (string) $filters['status']))));
            $query->whereIn('customers.status', $statuses ?: ['__none__']);
        } elseif (! filter_var($filters['include_inactive'] ?? false, FILTER_VALIDATE_BOOLEAN)) {
            $query->where('customers.status', '!=', CustomerStatus::INACTIVE->value);
        }

        if ($has('country')) {
            $query->where('customers.country', $filters['country']);
        }
        if ($has('owner_id')) {
            $query->where('customers.owner_user_id', (int) $filters['owner_id']);
        }
        if ($has('health_lt')) {
            $query->where('customers.health_score', '<', (int) $filters['health_lt']);
        }
        if ($has('renewal_within_days')) {
            $until = now()->addDays((int) $filters['renewal_within_days']);
            $query->whereHas('engagements', fn (Builder $q) => $q->whereIn('billing_type', ['term', 'retainer'])
                ->where('status', '!=', EngagementStatus::CANCELLED->value)
                ->whereBetween('ends_at', [now()->subDays((int) config('customers.health.term_grace_days', 30)), $until]));
        }
        if ($has('inactive_days')) {
            $query->where(fn (Builder $q) => $q->whereNull('customers.last_activity_at')
                ->orWhere('customers.last_activity_at', '<', now()->subDays((int) $filters['inactive_days'])));
        }
        if ($has('tier')) {
            $query->whereHas('engagements', fn (Builder $q) => $q->where('tier', $filters['tier'])
                ->where('status', '!=', EngagementStatus::CANCELLED->value));
        }
        if ($has('engine_count')) {
            $query->whereRaw('(select count(distinct e.engine) from customer_engagements e where e.customer_id = customers.id and e.status != ? and e.deleted_at is null) = ?', [EngagementStatus::CANCELLED->value, (int) $filters['engine_count']]);
        }
        if ($has('since_days')) {
            $query->where('customers.customer_since', '>=', now()->subDays((int) $filters['since_days']));
        }
        if ($has('ids')) {
            $ids = array_filter(array_map('intval', is_array($filters['ids']) ? $filters['ids'] : explode(',', (string) $filters['ids'])));
            $query->whereIn('customers.id', $ids ?: [0]);
        }

        if ($has('q')) {
            $term = '%'.mb_strtolower(trim((string) $filters['q'])).'%';
            $query->where(function (Builder $q) use ($term) {
                $q->whereRaw('LOWER(customers.name) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(customers.industry) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(customers.country) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(customers.city) LIKE ?', [$term])
                    ->orWhereHas('owner', fn (Builder $o) => $o->whereRaw('LOWER(name) LIKE ?', [$term]))
                    ->orWhereHas('contacts', fn (Builder $c) => $c->whereRaw('LOWER(name) LIKE ?', [$term])->orWhereRaw('LOWER(email) LIKE ?', [$term]));
            });
        }

        return $query;
    }

    public function applySort(Builder $query, ?string $sort): Builder
    {
        $sort = in_array($sort, self::SORTS, true) ? $sort : '-last_activity';
        $direction = str_starts_with($sort, '-') ? 'desc' : 'asc';
        $column = match (ltrim($sort, '-')) {
            'name' => 'customers.name',
            'lifetime_value' => 'customers.lifetime_value_usd',
            'health' => 'customers.health_score',
            'customer_since' => 'customers.customer_since',
            default => 'customers.last_activity_at',
        };

        return $query->orderBy($column, $direction)->orderBy('customers.id', 'desc');
    }

    public function withListData(Builder $query): Builder
    {
        $orgId = $this->org()->id;
        $closed = $this->closedSlugs($orgId);

        return $query->with([
            'owner:id,name,email,avatar_path',
            'engagements' => fn ($q) => $q->select(['id', 'customer_id', 'engine', 'value', 'currency', 'value_usd', 'starts_at', 'ends_at', 'status', 'billing_type', 'product_name', 'tier']),
        ])->withCount([
            'engagements as deals_won_count' => fn (Builder $q) => $q->where('status', '!=', EngagementStatus::CANCELLED->value),
            'leads as open_opps_count' => fn (Builder $q) => $q->whereNull('converted_at')->whereNull('lost_at')
                ->when($closed !== [], fn (Builder $q2) => $q2->whereNotIn('status', $closed)),
        ]);
    }

    /**
     * Counts per engine and per status for the current filters (each facet
     * ignores its own filter, so the pills show what selecting them would give).
     *
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed>
     */
    public function facets(User $user, array $filters): array
    {
        $engineBase = $this->filter($user, $filters, ['engine']);
        $engines = ['all' => (clone $engineBase)->count()];
        foreach (CustomerEngines::slugs() as $engine) {
            $engines[$engine] = (clone $engineBase)->whereHas('engagements', fn (Builder $q) => $q->where('engine', $engine)
                ->where('status', '!=', EngagementStatus::CANCELLED->value))->count();
        }

        $statusCounts = $this->filter($user, array_merge($filters, ['include_inactive' => true]), ['status'])
            ->toBase()->selectRaw('customers.status as status, count(*) as aggregate')->groupBy('customers.status')
            ->pluck('aggregate', 'status');
        $statuses = [];
        foreach (CustomerStatus::values() as $status) {
            $statuses[$status] = (int) ($statusCounts[$status] ?? 0);
        }

        $countries = $this->visible($user)->whereNotNull('country')->where('country', '!=', '')
            ->distinct()->orderBy('country')->pluck('country')->values()->all();

        return ['engines' => $engines, 'statuses' => $statuses, 'countries' => $countries];
    }

    /**
     * @return array<string, mixed>
     */
    public function serialize(Customer $customer, bool $detail = false): array
    {
        // The list eager-loads a slim column set; the detail view needs every column.
        $engagements = $customer->relationLoaded('engagements') && ! $detail
            ? $customer->engagements
            : $customer->engagements()->get();
        $live = $engagements->reject(fn (CustomerEngagement $e) => $e->isCancelled());
        $cutoff = now()->subDays(90);
        $nextRenewal = $live->filter(fn (CustomerEngagement $e) => $e->isTerm() && $e->ends_at && $e->ends_at->gte(now()->subDays((int) config('customers.health.term_grace_days', 30))))
            ->sortBy('ends_at')->first();

        $data = [
            'id' => $customer->id,
            'name' => $customer->name,
            'industry' => $customer->industry,
            'city' => $customer->city,
            'country' => $customer->country,
            'website' => $customer->website,
            'domain' => $customer->domain,
            'email' => $customer->email,
            'phone' => $customer->phone,
            'primary_engine' => $customer->primary_engine,
            'engines' => $this->orderedEngines($live),
            'lifetime_value_gbp' => CustomerEngines::toGbp((float) $customer->lifetime_value_usd, 'USD'),
            'ltv_90d_gbp' => round((float) $live->filter(fn (CustomerEngagement $e) => $e->starts_at && $e->starts_at->gte($cutoff))->sum(fn (CustomerEngagement $e) => $e->gbp()), 2),
            'health_score' => (int) $customer->health_score,
            'status' => $customer->status,
            'status_label' => CustomerStatus::tryFrom((string) $customer->status)?->label(),
            'pinned_status' => $customer->pinned_status,
            'pinned_status_reason' => $customer->pinned_status_reason,
            'owner' => $customer->owner ? [
                'id' => $customer->owner->id,
                'name' => $customer->owner->name,
                'email' => $customer->owner->email,
                'avatar_url' => $customer->owner->avatarUrl(),
            ] : null,
            'customer_since' => $customer->customer_since?->toIso8601String(),
            'last_activity_at' => $customer->last_activity_at?->toIso8601String(),
            'deals_won' => (int) ($customer->deals_won_count ?? $live->count()),
            'open_opps' => (int) ($customer->open_opps_count ?? $this->health->openOpportunities($customer)),
            'next_renewal_at' => $nextRenewal?->ends_at?->toIso8601String(),
            'source_crm_lead_id' => $customer->source_crm_lead_id,
            'created_at' => $customer->created_at?->toIso8601String(),
            'updated_at' => $customer->updated_at?->toIso8601String(),
        ];

        if ($detail) {
            $data['health_breakdown'] = $customer->health_breakdown;
            $data['health_computed_at'] = $customer->health_computed_at?->toIso8601String();
            $data['engagements'] = $engagements->map(fn (CustomerEngagement $e) => $this->serializeEngagement($e))->values()->all();
            $data['contacts'] = $customer->contacts()->get()->map(fn (CustomerContact $c) => $this->serializeContact($c))->values()->all();
            // CRM email is deal-bound: the inspector composes on the latest linked deal.
            $data['email_lead_id'] = CrmLead::query()->where('customer_id', $customer->id)->latest('id')->value('id')
                ?? $customer->source_crm_lead_id;
        }

        return $data;
    }

    /**
     * @return array<string, mixed>
     */
    public function serializeEngagement(CustomerEngagement $e): array
    {
        return [
            'id' => $e->id,
            'engine' => $e->engine,
            'engine_label' => CustomerEngines::label($e->engine),
            'product_name' => $e->product_name,
            'tier' => $e->tier,
            'billing_type' => $e->billing_type,
            'value' => $e->value !== null ? (float) $e->value : null,
            'currency' => $e->currency,
            'value_gbp' => $e->gbp(),
            'starts_at' => $e->starts_at?->toIso8601String(),
            'ends_at' => $e->ends_at?->toIso8601String(),
            'status' => $e->status,
            'onboarding_steps_total' => $e->onboarding_steps_total,
            'onboarding_steps_done' => $e->onboarding_steps_done,
            'crm_lead_id' => $e->crm_lead_id,
            'renewed_from_id' => $e->renewed_from_id,
            'source' => $e->source,
            'source_label' => $this->sourceLabel($e),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function serializeContact(CustomerContact $c): array
    {
        return [
            'id' => $c->id,
            'name' => $c->name,
            'email' => $c->email,
            'phone' => $c->phone,
            'role' => $c->role,
            'is_primary' => $c->is_primary,
            'email_opt_out' => $c->email_opt_out,
            'source' => $c->source,
        ];
    }

    public function sourceLabel(CustomerEngagement $e): string
    {
        return match ($e->source) {
            'crm' => 'CRM deal',
            'manual' => 'Added manually',
            'legacy_consultation' => 'Website · Paid consultation',
            'legacy_brn' => 'NOEL54'.($e->tier ? ' · '.ucfirst($e->tier) : ''),
            'legacy_funding' => 'Website · Funding Directory',
            'renewal' => 'Renewal',
            default => ucfirst(str_replace('_', ' ', (string) $e->source)),
        };
    }

    /**
     * Engines ordered by value (primary first).
     *
     * @param  Collection<int, CustomerEngagement>  $live
     * @return array<int, string>
     */
    private function orderedEngines(Collection $live): array
    {
        return $live->groupBy('engine')
            ->map(fn (Collection $items) => (float) $items->sum(fn ($e) => (float) $e->value_usd))
            ->sortDesc()->keys()->values()->all();
    }

    /**
     * @return array<int, string>
     */
    public function closedSlugs(int $organizationId): array
    {
        return $this->closedSlugCache[$organizationId] ??= CrmLabel::query()->where('organization_id', $organizationId)
            ->where(fn ($q) => $q->where('is_won', true)->orWhere('is_lost', true))
            ->pluck('slug')->all();
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    public function owners(): array
    {
        return User::query()->where('status', User::STATUS_ACTIVE)->orderBy('name')->get()
            ->map(fn (User $u) => ['id' => $u->id, 'name' => $u->name, 'email' => $u->email, 'avatar_url' => $u->avatarUrl()])
            ->all();
    }
}
