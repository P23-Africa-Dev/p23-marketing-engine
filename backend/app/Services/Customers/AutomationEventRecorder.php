<?php

namespace App\Services\Customers;

use App\Enums\CustomerStatus;
use App\Models\Automation\AutomationEvent;
use App\Models\Customers\Customer;
use App\Models\Customers\CustomerEngagement;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;

/**
 * Writes Customers trigger events to the automation_events outbox
 * (guides/email-automation-ai-specs.md §4.1). Each event carries a dedupe
 * key, so re-running a nightly job or re-saving a customer never enrolls the
 * same person twice. Consumers: Email Automation (when it ships) and
 * AutomationFallbackService (owner reminders) until then.
 */
class AutomationEventRecorder
{
    public const STATUS_CHANGED = 'customer.status_changed';

    public const HEALTH_DROPPED = 'customer.health_dropped';

    public const INACTIVE = 'customer.inactive';

    public const RENEWAL_WINDOW = 'engagement.renewal_window';

    public const ENGAGEMENT_STARTED = 'engagement.started';

    public const ENGAGEMENT_COMPLETED = 'engagement.completed';

    public const CONTACT_REPLIED = 'contact.replied';

    public const TYPES = [
        self::STATUS_CHANGED, self::HEALTH_DROPPED, self::INACTIVE, self::RENEWAL_WINDOW,
        self::ENGAGEMENT_STARTED, self::ENGAGEMENT_COMPLETED, self::CONTACT_REPLIED,
    ];

    /** @var array<int, AutomationEvent> Events written during this request/job, for the fallback consumer. */
    private array $recorded = [];

    private bool $muted = false;

    public function __construct(private readonly AutomationFallbackService $fallback) {}

    public function statusChanged(Customer $customer, string $from, string $to, Carbon $now): ?AutomationEvent
    {
        return $this->record(self::STATUS_CHANGED, $customer, "status:{$customer->id}:{$to}:{$now->toDateString()}", [
            'from' => $from,
            'to' => $to,
            'to_label' => CustomerStatus::tryFrom($to)?->label(),
            'health_score' => $customer->health_score,
        ], $now);
    }

    public function healthChanged(Customer $customer, int $before, int $after, Carbon $now): ?AutomationEvent
    {
        $threshold = (int) config('customers.health.at_risk_below', 65);
        if (! ($before >= $threshold && $after < $threshold)) {
            return null;
        }

        return $this->record(self::HEALTH_DROPPED, $customer, "health{$threshold}:{$customer->id}:{$now->format('o-W')}", [
            'before' => $before,
            'after' => $after,
            'threshold' => $threshold,
        ], $now);
    }

    public function inactive(Customer $customer, int $days, Carbon $now): ?AutomationEvent
    {
        $since = $customer->last_activity_at?->toDateString() ?? 'never';

        return $this->record(self::INACTIVE, $customer, "inactive{$days}:{$customer->id}:{$since}", [
            'days' => $days,
            'last_activity_at' => $customer->last_activity_at?->toIso8601String(),
        ], $now);
    }

    public function renewalWindow(Customer $customer, CustomerEngagement $engagement, int $daysBefore, Carbon $now): ?AutomationEvent
    {
        return $this->record(self::RENEWAL_WINDOW, $customer, "renew:{$engagement->id}:{$daysBefore}:{$engagement->ends_at?->toDateString()}", [
            'engagement_id' => $engagement->id,
            'product_name' => $engagement->product_name,
            'tier' => $engagement->tier,
            'days_before' => $daysBefore,
            'ends_at' => $engagement->ends_at?->toIso8601String(),
        ], $now, $engagement->engine);
    }

    public function engagementStarted(Customer $customer, CustomerEngagement $engagement, Carbon $now): ?AutomationEvent
    {
        return $this->record(self::ENGAGEMENT_STARTED, $customer, "start:{$engagement->id}", [
            'engagement_id' => $engagement->id,
            'product_name' => $engagement->product_name,
            'tier' => $engagement->tier,
            'source' => $engagement->source,
            'first_engagement' => CustomerEngagement::query()->where('customer_id', $customer->id)->count() === 1,
        ], $now, $engagement->engine);
    }

    public function engagementCompleted(Customer $customer, CustomerEngagement $engagement, Carbon $now): ?AutomationEvent
    {
        return $this->record(self::ENGAGEMENT_COMPLETED, $customer, "done:{$engagement->id}", [
            'engagement_id' => $engagement->id,
            'product_name' => $engagement->product_name,
        ], $now, $engagement->engine);
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    public function contactReplied(Customer $customer, string $email, string $messageKey, array $payload, Carbon $now): ?AutomationEvent
    {
        return $this->record(self::CONTACT_REPLIED, $customer, "reply:{$customer->id}:{$messageKey}", array_merge([
            'email' => $email,
        ], $payload), $now);
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    public function record(string $type, Customer $customer, string $dedupeKey, array $payload, Carbon $now, ?string $engine = null): ?AutomationEvent
    {
        if ($this->muted) {
            return null;
        }
        if (AutomationEvent::query()->where('dedupe_key', $dedupeKey)->exists()) {
            return null;
        }

        try {
            $event = AutomationEvent::query()->create([
                'organization_id' => $customer->organization_id,
                'type' => $type,
                'subject_type' => 'customer',
                'subject_id' => $customer->id,
                'engine' => $engine ?? $customer->primary_engine,
                'payload' => array_merge([
                    'customer_id' => $customer->id,
                    'customer_name' => $customer->name,
                    'owner_user_id' => $customer->owner_user_id,
                    'status' => $customer->status,
                    'health_score' => $customer->health_score,
                ], $payload),
                'dedupe_key' => $dedupeKey,
                'occurred_at' => $now,
            ]);
        } catch (UniqueConstraintViolationException) {
            return null;
        }

        $this->recorded[] = $event;
        $this->fallback->handle($event, $customer);

        return $event;
    }

    /**
     * Run without writing events: backfills and historical imports describe
     * the past, which must not enroll anyone in an automation.
     *
     * @template T
     *
     * @param  callable(): T  $callback
     * @return T
     */
    public function muted(callable $callback): mixed
    {
        $previous = $this->muted;
        $this->muted = true;
        try {
            return $callback();
        } finally {
            $this->muted = $previous;
        }
    }

    /**
     * @return array<int, AutomationEvent>
     */
    public function recorded(): array
    {
        return $this->recorded;
    }
}
