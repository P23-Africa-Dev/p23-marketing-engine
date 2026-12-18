<?php

namespace App\Services\Customers;

use App\Enums\CustomerStatus;
use App\Enums\EngagementStatus;
use App\Models\Crm\CrmLabel;
use App\Models\Crm\CrmLead;
use App\Models\CrmEmailMessage;
use App\Models\Customers\Customer;
use App\Models\Customers\CustomerActivity;
use App\Models\Customers\CustomerEngagement;
use App\Support\CustomerEngines;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * Derives a customer's lifetime value, primary engine, health score and
 * status from its engagements, activity and open opportunities.
 *
 * Health (0–100) is the sum of five explainable components, stored in
 * customers.health_breakdown so the inspector can say why:
 *   recency 30 · contract 25 · breadth 15 · momentum 15 · engagement 15
 * (minus a sentiment penalty for poor event feedback).
 */
class CustomerHealthService
{
    public function __construct(private readonly AutomationEventRecorder $events) {}

    /**
     * Recompute and persist everything derived. Returns the customer.
     */
    public function refresh(Customer $customer, ?Carbon $now = null): Customer
    {
        $now ??= now();
        // The first computation (new or backfilled customer) sets a baseline; it
        // is not a status change and must not fire automation events.
        $firstComputation = $customer->health_computed_at === null;
        $engagements = CustomerEngagement::query()->where('customer_id', $customer->id)->get();
        $live = $engagements->reject(fn (CustomerEngagement $e) => $e->isCancelled());

        $customer->lifetime_value_usd = round((float) $live->sum(fn (CustomerEngagement $e) => (float) $e->value_usd), 2);
        $customer->primary_engine = $this->primaryEngine($live) ?? $customer->primary_engine;

        $lastActivity = $this->lastActivityAt($customer);
        if ($lastActivity && (! $customer->last_activity_at || $lastActivity->gt($customer->last_activity_at))) {
            $customer->last_activity_at = $lastActivity;
        }

        $breakdown = $this->breakdown($customer, $live, $now);
        $customer->health_score = $breakdown['score'];
        $customer->health_breakdown = $breakdown;
        $customer->health_computed_at = $now;

        $previous = $customer->status;
        $derived = $this->deriveStatus($customer, $live, $now);
        $status = $customer->pinned_status ?: $derived;

        if ($status !== $previous) {
            $customer->status = $status;
            $customer->status_changed_at = $now;
            $customer->inactive_at = $status === CustomerStatus::INACTIVE->value ? $now : null;
        }

        $previousScore = (int) $customer->getOriginal('health_score');
        $customer->save();

        if ($firstComputation) {
            return $customer;
        }
        if ($status !== $previous && $previous !== null) {
            $this->recordStatusChange($customer, $previous, $status, $now);
        }
        $this->events->healthChanged($customer, $previousScore, (int) $customer->health_score, $now);

        return $customer;
    }

    /**
     * @param  Collection<int, CustomerEngagement>  $live
     */
    public function primaryEngine(Collection $live): ?string
    {
        if ($live->isEmpty()) {
            return null;
        }

        return $live->groupBy('engine')
            ->map(fn (Collection $items) => [(float) $items->sum(fn ($e) => (float) $e->value_usd), $items->max('starts_at')])
            ->sort(fn ($a, $b) => [$b[0], $b[1]] <=> [$a[0], $a[1]])
            ->keys()->first();
    }

    /**
     * @param  Collection<int, CustomerEngagement>  $live
     * @return array<string, mixed>
     */
    public function breakdown(Customer $customer, Collection $live, Carbon $now): array
    {
        $last = $customer->last_activity_at ?? $customer->customer_since ?? $customer->created_at ?? $now;
        $daysQuiet = (int) max(0, $last->diffInDays($now));
        $recency = match (true) {
            $daysQuiet <= 7 => 30,
            $daysQuiet <= 14 => 25,
            $daysQuiet <= 30 => 18,
            $daysQuiet <= 60 => 10,
            $daysQuiet <= 90 => 5,
            default => 0,
        };

        $contract = $this->contractScore($live, $now);

        $engines = $live->pluck('engine')->unique()->count();
        $breadth = match (true) {
            $engines >= 3 => 15,
            $engines === 2 => 11,
            $engines === 1 => 7,
            default => 0,
        };

        $openOpps = $this->openOpportunities($customer);
        $recentWin = $live->contains(fn (CustomerEngagement $e) => $e->starts_at && $e->starts_at->gte($now->copy()->subDays(90)));
        $momentum = min(15, ($recentWin ? 10 : 0) + ($openOpps > 0 ? 5 + ($recentWin ? 0 : 3) : 0));

        $recentActivities = CustomerActivity::query()
            ->where('customer_id', $customer->id)
            ->where('happened_at', '>=', $now->copy()->subDays(90))
            ->where('happened_at', '<=', $now)
            ->get(['type', 'meta']);
        $touches = $recentActivities->reject(fn (CustomerActivity $a) => in_array($a->type, ['status_change', 'deal_reopened', 'system'], true))->count()
            + $this->recentEmailTouches($customer, $now);
        $engagement = min(15, $touches * 3);

        $poorFeedback = CustomerActivity::query()
            ->where('customer_id', $customer->id)
            ->where('type', 'feedback')
            ->where('happened_at', '>=', $now->copy()->subDays(180))
            ->get(['meta'])
            ->contains(fn (CustomerActivity $a) => is_numeric($a->meta['rating'] ?? null) && (float) $a->meta['rating'] <= 2);
        $sentiment = $poorFeedback ? -10 : 0;

        $score = (int) max(0, min(100, $recency + $contract + $breadth + $momentum + $engagement + $sentiment));

        return [
            'score' => $score,
            'components' => [
                ['key' => 'recency', 'label' => 'Recent contact', 'score' => $recency, 'max' => 30, 'detail' => $daysQuiet === 0 ? 'Active today' : "{$daysQuiet} days since last touch"],
                ['key' => 'contract', 'label' => 'Contract & renewal', 'score' => $contract, 'max' => 25, 'detail' => $this->contractDetail($live, $now)],
                ['key' => 'breadth', 'label' => 'Engines owned', 'score' => $breadth, 'max' => 15, 'detail' => $engines.' of '.count(CustomerEngines::slugs()).' engines'],
                ['key' => 'momentum', 'label' => 'Momentum', 'score' => $momentum, 'max' => 15, 'detail' => trim(($recentWin ? 'Purchase in last 90 days. ' : '').($openOpps > 0 ? "{$openOpps} open opportunit".($openOpps === 1 ? 'y' : 'ies').'.' : '')) ?: 'No recent purchase or open opportunity'],
                ['key' => 'engagement', 'label' => 'Engagement', 'score' => $engagement, 'max' => 15, 'detail' => "{$touches} touchpoint".($touches === 1 ? '' : 's').' in 90 days'],
            ],
            'penalties' => $sentiment < 0 ? [['key' => 'sentiment', 'label' => 'Poor event feedback', 'score' => $sentiment]] : [],
        ];
    }

    /**
     * @param  Collection<int, CustomerEngagement>  $live
     */
    private function contractScore(Collection $live, Carbon $now): int
    {
        $window = (int) config('customers.health.renewal_window_days', 45);
        $terms = $live->filter(fn (CustomerEngagement $e) => $e->isTerm());

        if ($terms->isNotEmpty()) {
            $current = $terms->filter(fn (CustomerEngagement $e) => ! $e->ends_at || $e->ends_at->gte($now));
            if ($current->contains(fn (CustomerEngagement $e) => ! $e->ends_at || $e->ends_at->gt($now->copy()->addDays($window)))) {
                return 25;
            }
            if ($current->isNotEmpty()) {
                return 15;
            }
            // Every term has ended; a recent one-off purchase still counts for something.
        }

        $lastOneOff = $live->reject(fn (CustomerEngagement $e) => $e->isTerm())->max('starts_at');
        if ($lastOneOff) {
            $days = $lastOneOff->diffInDays($now);

            return match (true) {
                $days <= 180 => 20,
                $days <= 365 => 10,
                default => 3,
            };
        }

        return 0;
    }

    /**
     * @param  Collection<int, CustomerEngagement>  $live
     */
    private function contractDetail(Collection $live, Carbon $now): string
    {
        $next = $live->filter(fn (CustomerEngagement $e) => $e->isTerm() && $e->ends_at && $e->ends_at->gte($now))
            ->sortBy('ends_at')->first();
        if ($next) {
            return 'Renews in '.(int) $now->diffInDays($next->ends_at).' days ('.$next->product_name.')';
        }
        if ($live->contains(fn (CustomerEngagement $e) => $e->isTerm())) {
            return 'Term ended, not renewed';
        }
        if ($live->isNotEmpty()) {
            return 'One-off purchases only';
        }

        return 'No live engagement';
    }

    /**
     * @param  Collection<int, CustomerEngagement>  $live
     */
    public function deriveStatus(Customer $customer, Collection $live, Carbon $now): string
    {
        $health = config('customers.health');
        $lastTouch = $customer->last_activity_at ?? $customer->customer_since ?? $now;

        $isLive = function (CustomerEngagement $e) use ($now, $health, $lastTouch): bool {
            if ($e->isTerm()) {
                return ! $e->ends_at || $e->ends_at->gte($now->copy()->subDays((int) $health['term_grace_days']));
            }
            $since = $now->copy()->subDays((int) $health['one_off_live_days']);

            return ($e->starts_at && $e->starts_at->gte($since)) || $lastTouch->gte($since);
        };

        if ($live->isEmpty() || ! $live->contains($isLive)) {
            return CustomerStatus::INACTIVE->value;
        }

        $window = $now->copy()->addDays((int) $health['renewal_window_days']);
        $grace = $now->copy()->subDays((int) $health['term_grace_days']);
        $renewalDue = $live->contains(fn (CustomerEngagement $e) => $e->isTerm() && $e->ends_at
            && $e->ends_at->between($grace, $window)
            && ! $live->contains(fn (CustomerEngagement $r) => $r->renewed_from_id === $e->id));
        if ($renewalDue) {
            return CustomerStatus::RENEWAL_DUE->value;
        }

        // After renewal: a renewal conversation is the more actionable status, and
        // Email Automation's customer_health_drop trigger covers both anyway.
        if ((int) $customer->health_score < (int) $health['at_risk_below']) {
            return CustomerStatus::AT_RISK->value;
        }

        $since = $customer->customer_since ?? $customer->created_at ?? $now;
        $onboardingOpen = $live->contains(fn (CustomerEngagement $e) => $e->status === EngagementStatus::ONBOARDING->value
            && $e->onboarding_steps_total > 0 && $e->onboarding_steps_done < $e->onboarding_steps_total);
        if ($since->gte($now->copy()->subDays((int) $health['onboarding_days'])) || $onboardingOpen) {
            return CustomerStatus::ONBOARDING->value;
        }

        return CustomerStatus::ACTIVE->value;
    }

    public function openOpportunities(Customer $customer): int
    {
        return CrmLead::query()
            ->where('customer_id', $customer->id)
            ->whereNull('converted_at')
            ->whereNull('lost_at')
            ->whereNotIn('status', $this->closedSlugs((int) $customer->organization_id))
            ->count();
    }

    /**
     * @return array<int, string>
     */
    public function closedSlugs(int $organizationId): array
    {
        return CrmLabel::query()->where('organization_id', $organizationId)
            ->where(fn ($q) => $q->where('is_won', true)->orWhere('is_lost', true))
            ->pluck('slug')->all();
    }

    /**
     * Emails on the customer's deals in the last 90 days: replies count double
     * (they show the customer engaging, not just us sending).
     */
    private function recentEmailTouches(Customer $customer, Carbon $now): int
    {
        $leadIds = CrmLead::query()->where('customer_id', $customer->id)->pluck('id');
        if ($leadIds->isEmpty()) {
            return 0;
        }
        $rows = CrmEmailMessage::query()->whereIn('lead_id', $leadIds)
            ->where('created_at', '>=', $now->copy()->subDays(90))
            ->toBase()->selectRaw('direction, count(*) as aggregate')->groupBy('direction')->pluck('aggregate', 'direction');

        return (int) ($rows['sent'] ?? 0) + 2 * (int) ($rows['received'] ?? 0);
    }

    private function lastActivityAt(Customer $customer): ?Carbon
    {
        $activity = CustomerActivity::query()->where('customer_id', $customer->id)
            ->whereNotIn('type', ['status_change', 'system'])
            ->max('happened_at');

        return $activity ? Carbon::parse($activity) : null;
    }

    private function recordStatusChange(Customer $customer, string $from, string $to, Carbon $now): void
    {
        $fromLabel = CustomerStatus::tryFrom($from)?->label() ?? $from;
        $toLabel = CustomerStatus::tryFrom($to)?->label() ?? $to;

        CustomerActivity::query()->create([
            'organization_id' => $customer->organization_id,
            'customer_id' => $customer->id,
            'type' => 'status_change',
            'title' => "Status changed to {$toLabel}",
            'body' => "From {$fromLabel} · health {$customer->health_score}",
            'happened_at' => $now,
            'source' => 'system',
            'meta' => ['from' => $from, 'to' => $to, 'health_score' => $customer->health_score],
        ]);

        $this->events->statusChanged($customer, $from, $to, $now);
    }
}
