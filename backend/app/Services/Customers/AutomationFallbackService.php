<?php

namespace App\Services\Customers;

use App\Enums\CustomerStatus;
use App\Enums\NotificationCategory;
use App\Enums\NotificationPriority;
use App\Models\Automation\AutomationEvent;
use App\Models\Crm\CrmLead;
use App\Models\Crm\CrmReminder;
use App\Models\Customers\Customer;
use App\Models\Customers\CustomerActivity;
use App\Services\Notification\NotificationService;

/**
 * Until Email Automation consumes the outbox, customer trigger events turn
 * into a reminder for the account owner so the signal is acted on by a person.
 * The reminder lives on the customer's latest CRM deal (so it shows in the CRM
 * automation dashboard); customers without a deal get a timeline task.
 */
class AutomationFallbackService
{
    public function __construct(private readonly NotificationService $notifications) {}

    public function handle(AutomationEvent $event, Customer $customer): void
    {
        if (! config('customers.automation.fallback_reminders', true)
            || ! in_array($event->type, (array) config('customers.automation.fallback_types', []), true)) {
            return;
        }

        $note = $this->message($event, $customer);
        if ($note === null) {
            return;
        }

        $lead = CrmLead::query()->where('customer_id', $customer->id)->latest('id')->first()
            ?? ($customer->source_crm_lead_id ? CrmLead::query()->find($customer->source_crm_lead_id) : null);

        if ($lead) {
            CrmReminder::query()->create([
                'organization_id' => $customer->organization_id,
                'crm_lead_id' => $lead->id,
                'owner_id' => $customer->owner_user_id ?? $lead->assigned_to_user_id,
                'note' => $note,
                'due_at' => now()->addDay()->startOfDay()->addHours(9),
            ]);
        } else {
            CustomerActivity::query()->create([
                'organization_id' => $customer->organization_id,
                'customer_id' => $customer->id,
                'type' => 'task',
                'title' => $note,
                'happened_at' => now(),
                'source' => 'system',
                'source_ref' => 'automation_event:'.$event->id,
                'meta' => ['automation_event_id' => $event->id, 'event_type' => $event->type],
            ]);
        }

        if ($customer->owner_user_id) {
            $this->notifications->notifyUser((int) $customer->owner_user_id, [
                'type' => 'customers.'.$event->type,
                'category' => NotificationCategory::CRM->value,
                'company_id' => (int) $customer->organization_id,
                'title' => $customer->name,
                'message' => $note,
                'action_url' => '/customers?customer='.$customer->id,
                'reference_type' => 'customer',
                'reference_id' => $customer->id,
                'priority' => NotificationPriority::NORMAL->value,
            ]);
        }
    }

    private function message(AutomationEvent $event, Customer $customer): ?string
    {
        $p = $event->payload ?? [];

        return match ($event->type) {
            AutomationEventRecorder::STATUS_CHANGED => match ($p['to'] ?? null) {
                CustomerStatus::AT_RISK->value => "{$customer->name} is at risk (health {$customer->health_score}). Reach out and find out what has changed.",
                CustomerStatus::RENEWAL_DUE->value => "{$customer->name} has a renewal coming up. Plan the renewal conversation.",
                CustomerStatus::INACTIVE->value => "{$customer->name} has become inactive (nothing live any more). Consider a win-back call.",
                default => null,
            },
            AutomationEventRecorder::HEALTH_DROPPED => "{$customer->name} health fell to {$p['after']} (was {$p['before']}). Check in with the account.",
            AutomationEventRecorder::INACTIVE => "No contact with {$customer->name} for {$p['days']} days. Schedule a check-in.",
            AutomationEventRecorder::RENEWAL_WINDOW => "{$customer->name}: {$p['product_name']} renews in {$p['days_before']} days. Reach out.",
            default => null,
        };
    }
}
