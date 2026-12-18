<?php

namespace App\Services\Customers;

use App\Enums\CustomerStatus;
use App\Enums\EngagementStatus;
use App\Models\Customers\Customer;
use App\Models\Customers\CustomerEngagement;
use Illuminate\Support\Carbon;

/**
 * The nightly pass: time moves health and status even when nobody touches a
 * customer (renewals approach, silence grows), and time-based automation
 * triggers fire: renewal windows (30/14/3 days) and inactivity (21 days).
 */
class CustomerNightlyService
{
    public const RENEWAL_WINDOWS = [30, 14, 3];

    public function __construct(
        private readonly CustomerHealthService $health,
        private readonly AutomationEventRecorder $events,
    ) {}

    /**
     * @return array{customers: int, renewal_events: int, inactivity_events: int, expired: int}
     */
    public function run(?Carbon $now = null): array
    {
        $now ??= now();
        $stats = ['customers' => 0, 'renewal_events' => 0, 'inactivity_events' => 0, 'expired' => 0];

        // Term engagements past their end date (beyond the renewal grace) expire.
        $stats['expired'] = CustomerEngagement::query()
            ->whereIn('billing_type', ['term', 'retainer'])
            ->whereIn('status', [EngagementStatus::ONBOARDING->value, EngagementStatus::ACTIVE->value])
            ->where('ends_at', '<', $now->copy()->subDays((int) config('customers.health.term_grace_days', 30)))
            ->update(['status' => EngagementStatus::EXPIRED->value, 'updated_at' => $now]);

        $inactiveDays = (int) config('customers.health.inactivity_days', 21);

        Customer::query()->chunkById(200, function ($customers) use ($now, $inactiveDays, &$stats) {
            foreach ($customers as $customer) {
                $customer = $this->health->refresh($customer, $now);
                $stats['customers']++;

                if ($customer->status === CustomerStatus::INACTIVE->value) {
                    continue;
                }

                if ($customer->last_activity_at && $customer->last_activity_at->lte($now->copy()->subDays($inactiveDays))
                    && $this->events->inactive($customer, $inactiveDays, $now)) {
                    $stats['inactivity_events']++;
                }

                $terms = CustomerEngagement::query()->where('customer_id', $customer->id)
                    ->whereIn('billing_type', ['term', 'retainer'])
                    ->whereIn('status', [EngagementStatus::ONBOARDING->value, EngagementStatus::ACTIVE->value])
                    ->whereBetween('ends_at', [$now, $now->copy()->addDays(max(self::RENEWAL_WINDOWS))])
                    ->get();
                foreach ($terms as $engagement) {
                    $renewed = CustomerEngagement::query()->where('renewed_from_id', $engagement->id)->exists();
                    if ($renewed) {
                        continue;
                    }
                    $daysLeft = (int) ceil($now->diffInDays($engagement->ends_at));
                    // The tightest window the end date has entered (30 → 14 → 3).
                    $window = collect(self::RENEWAL_WINDOWS)->sort()->first(fn ($w) => $daysLeft <= $w);
                    if ($window && $this->events->renewalWindow($customer, $engagement, $window, $now)) {
                        $stats['renewal_events']++;
                    }
                }
            }
        });

        return $stats;
    }
}
