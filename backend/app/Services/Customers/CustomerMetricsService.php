<?php

namespace App\Services\Customers;

use App\Enums\CustomerStatus;
use App\Enums\EngagementStatus;
use App\Models\Customers\Customer;
use App\Models\Customers\CustomerMetricsDaily;
use App\Models\User;
use App\Support\CustomerEngines;
use App\Support\Reporting\CustomerMetricDefinitions;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;

/**
 * KPI cards for /customers and the daily snapshots their trends compare to.
 *
 * - Total customers: every customer that is not inactive.
 * - Active accounts: onboarding + active + renewal due (not at risk, not inactive).
 * - Avg. lifetime value: mean LTV (USD) of customers that are not inactive.
 */
class CustomerMetricsService
{
    public const ACTIVE_STATUSES = ['onboarding', 'active', 'renewal_due'];

    public function __construct(private readonly CustomerService $customers) {}

    /**
     * @return array<string, mixed>
     */
    public function overview(User $user, int $periodDays = 30): array
    {
        $now = now();
        $start = $now->copy()->subDays($periodDays);
        $base = fn () => $this->customers->visible($user);
        $isScoped = ! $this->customers->canManage($user);

        $total = (clone $base())->where('status', '!=', CustomerStatus::INACTIVE->value)->count();
        $active = (clone $base())->whereIn('status', self::ACTIVE_STATUSES)->count();
        $avgLtv = (float) (clone $base())->where('status', '!=', CustomerStatus::INACTIVE->value)->avg('lifetime_value_usd');
        $newThisPeriod = (clone $base())->where('customer_since', '>=', $start)->count();

        $totalThen = $this->totalAt($base(), $start);

        // Snapshots hold workspace-wide numbers, so staff (who see only their own customers) get no trend for them.
        $snapshot = $isScoped ? null : CustomerMetricsDaily::query()
            ->where('organization_id', $this->customers->org()->id)
            ->where('date', '<=', $start->toDateString())
            ->orderByDesc('date')->first();

        $engineCounts = ['all' => $total];
        foreach (CustomerEngines::slugs() as $engine) {
            $engineCounts[$engine] = (clone $base())->where('status', '!=', CustomerStatus::INACTIVE->value)
                ->whereHas('engagements', fn (Builder $q) => $q->where('engine', $engine)->where('status', '!=', EngagementStatus::CANCELLED->value))
                ->count();
        }

        return [
            'period_days' => $periodDays,
            'total_customers' => [
                'value' => $total,
                'delta_percent' => $this->delta($total, $totalThen),
                'new_this_period' => $newThisPeriod,
            ],
            'active_accounts' => [
                'value' => $active,
                'delta_percent' => $snapshot ? $this->delta($active, (int) ($snapshot->onboarding + $snapshot->active + $snapshot->renewal_due)) : null,
                'share_percent' => $total > 0 ? round($active / $total * 100, 1) : 0.0,
            ],
            'avg_lifetime_value' => [
                'value_gbp' => CustomerEngines::toGbp($avgLtv, 'USD'),
                'delta_percent' => $snapshot ? $this->delta($avgLtv, (float) $snapshot->avg_ltv_usd) : null,
            ],
            'status_counts' => $this->statusCounts($base()),
            'engine_counts' => $engineCounts,
            'engines' => collect(CustomerEngines::all())->map(fn ($e, $slug) => [
                'slug' => $slug, 'label' => $e['label'], 'color' => $e['color'],
            ])->values()->all(),
            // Texts for the page's ⓘ hints (they quote the current business rules).
            'definitions' => CustomerMetricDefinitions::all($periodDays, $isScoped),
        ];
    }

    /**
     * Customers that existed and were not inactive at $at.
     */
    public function totalAt(Builder $base, Carbon $at): int
    {
        return (clone $base)->where('customer_since', '<=', $at)
            ->where(fn (Builder $q) => $q->whereNull('inactive_at')->orWhere('inactive_at', '>', $at))
            ->count();
    }

    /**
     * @return array<string, int>
     */
    private function statusCounts(Builder $base): array
    {
        $counts = (clone $base)->toBase()->selectRaw('status, count(*) as aggregate')->groupBy('status')->pluck('aggregate', 'status');
        $out = [];
        foreach (CustomerStatus::values() as $status) {
            $out[$status] = (int) ($counts[$status] ?? 0);
        }

        return $out;
    }

    private function delta(float|int $now, float|int $then): ?float
    {
        if ($then <= 0) {
            return $now > 0 ? null : 0.0;
        }

        return round(($now - $then) / $then * 100, 1);
    }

    /**
     * Store today's workspace-wide numbers (customers:snapshot-metrics, daily).
     */
    public function snapshot(int $organizationId, ?Carbon $date = null): CustomerMetricsDaily
    {
        $date ??= now();
        $base = Customer::query()->where('organization_id', $organizationId);
        $counts = (clone $base)->toBase()->selectRaw('status, count(*) as aggregate')->groupBy('status')->pluck('aggregate', 'status');
        $live = (clone $base)->where('status', '!=', CustomerStatus::INACTIVE->value);

        $engines = [];
        foreach (CustomerEngines::slugs() as $engine) {
            $engines[$engine] = (clone $live)->whereHas('engagements', fn (Builder $q) => $q->where('engine', $engine)
                ->where('status', '!=', EngagementStatus::CANCELLED->value))->count();
        }

        return CustomerMetricsDaily::query()->updateOrCreate(
            ['organization_id' => $organizationId, 'date' => $date->toDateString()],
            [
                'total' => (clone $live)->count(),
                'active' => (int) ($counts['active'] ?? 0),
                'onboarding' => (int) ($counts['onboarding'] ?? 0),
                'renewal_due' => (int) ($counts['renewal_due'] ?? 0),
                'at_risk' => (int) ($counts['at_risk'] ?? 0),
                'inactive' => (int) ($counts['inactive'] ?? 0),
                'new_customers' => (clone $base)->whereDate('customer_since', $date->toDateString())->count(),
                'total_ltv_usd' => round((float) (clone $live)->sum('lifetime_value_usd'), 2),
                'avg_ltv_usd' => round((float) (clone $live)->avg('lifetime_value_usd'), 2),
                'engine_counts' => $engines,
            ],
        );
    }
}
