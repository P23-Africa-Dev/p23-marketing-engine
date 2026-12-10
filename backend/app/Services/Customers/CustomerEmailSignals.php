<?php

namespace App\Services\Customers;

use App\Enums\CrmEmailDirection;
use App\Models\Crm\CrmLead;
use App\Models\CrmEmailMessage;
use App\Models\Customers\Customer;

/**
 * Email on a customer's CRM deals feeds the customer: any message moves
 * last_activity_at (health recency); a received reply also fires
 * contact.replied, Email Automation's stop-on-reply signal.
 */
class CustomerEmailSignals
{
    public function __construct(
        private readonly CustomerHealthService $health,
        private readonly AutomationEventRecorder $events,
    ) {}

    public function handle(CrmEmailMessage $message, ?CrmEmailDirection $direction): void
    {
        $customerId = CrmLead::query()->whereKey($message->lead_id)->value('customer_id');
        $customer = $customerId ? Customer::query()->find($customerId) : null;
        if (! $customer) {
            return;
        }

        $at = $message->received_at ?? $message->sent_at ?? $message->created_at ?? now();
        if (! $customer->last_activity_at || $at->gt($customer->last_activity_at)) {
            $customer->forceFill(['last_activity_at' => $at])->save();
        }

        $customer = $this->health->refresh($customer->fresh());

        if ($direction === CrmEmailDirection::Received && filled($message->from_email)) {
            $this->events->contactReplied($customer, strtolower((string) $message->from_email), (string) $message->id, [
                'crm_lead_id' => $message->lead_id,
                'thread_id' => $message->thread_id,
                'subject' => $message->subject,
            ], now());
        }
    }
}
