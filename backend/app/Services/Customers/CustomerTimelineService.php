<?php

namespace App\Services\Customers;

use App\Enums\CrmEmailDirection;
use App\Models\Crm\CrmLead;
use App\Models\Crm\CrmLeadActivity;
use App\Models\CrmEmailMessage;
use App\Models\Customers\Customer;
use App\Models\Customers\CustomerActivity;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

/**
 * The inspector's "Recent timeline": the customer's own activity merged with
 * the activity and email on its CRM deals, newest first.
 */
class CustomerTimelineService
{
    /**
     * @return array{items: array<int, array<string, mixed>>, has_more: bool}
     */
    public function timeline(Customer $customer, int $limit = 20, int $offset = 0): array
    {
        $take = $offset + $limit + 1;
        $leadIds = CrmLead::query()->where('customer_id', $customer->id)->pluck('id')
            ->push($customer->source_crm_lead_id)->filter()->unique()->values();

        $own = CustomerActivity::query()->with('user:id,name')->where('customer_id', $customer->id)
            ->orderByDesc('happened_at')->orderByDesc('id')->limit($take)->get()
            ->map(fn (CustomerActivity $a) => $this->fromActivity($a));

        $deal = $leadIds->isEmpty() ? collect() : CrmLeadActivity::query()->with(['creator:id,name', 'lead:id,name'])
            ->whereIn('crm_lead_id', $leadIds)
            ->whereNotIn('type', ['stage_change'])
            ->orderByDesc('happened_at')->orderByDesc('id')->limit($take)->get()
            ->map(fn (CrmLeadActivity $a) => $this->fromLeadActivity($a));

        $email = $leadIds->isEmpty() ? collect() : CrmEmailMessage::query()
            ->whereIn('lead_id', $leadIds)
            ->orderByDesc('created_at')->limit($take)->get()
            ->map(fn (CrmEmailMessage $m) => $this->fromEmail($m));

        /** @var Collection<int, array<string, mixed>> $all */
        $all = $own->concat($deal)->concat($email)->sortByDesc('happened_at')->values();

        return [
            'items' => $all->slice($offset, $limit)->values()->all(),
            'has_more' => $all->count() > $offset + $limit,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function fromActivity(CustomerActivity $a): array
    {
        return [
            'id' => 'customer-'.$a->id,
            'kind' => 'customer',
            'type' => $a->type,
            'title' => $a->title,
            'subtitle' => $a->body ?? ($a->user ? 'Logged by '.$a->user->name : null),
            'happened_at' => $a->happened_at?->toIso8601String(),
            'actor' => $a->user?->name,
            'source' => $a->source,
            'meta' => $a->meta,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function fromLeadActivity(CrmLeadActivity $a): array
    {
        return [
            'id' => 'deal-'.$a->id,
            'kind' => 'deal',
            'type' => $a->type,
            'title' => (string) ($a->title ?: Str::headline((string) $a->type)),
            'subtitle' => trim(($a->lead?->name ? $a->lead->name.' · ' : '').Str::limit((string) $a->description, 140), ' ·') ?: null,
            'happened_at' => ($a->happened_at ?? $a->created_at)?->toIso8601String(),
            'actor' => $a->creator?->name,
            'source' => 'crm',
            'meta' => ['crm_lead_id' => $a->crm_lead_id],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function fromEmail(CrmEmailMessage $m): array
    {
        $sent = ($m->direction instanceof CrmEmailDirection ? $m->direction->value : $m->direction) === CrmEmailDirection::Sent->value;

        return [
            'id' => 'email-'.$m->id,
            'kind' => 'email',
            'type' => $sent ? 'email_sent' : 'email_received',
            'title' => ($sent ? 'Email sent: ' : 'Email received: ').($m->subject ?: '(no subject)'),
            'subtitle' => $sent ? null : trim((string) ($m->from_name ?: $m->from_email)),
            'happened_at' => ($m->sent_at ?? $m->received_at ?? $m->created_at)?->toIso8601String(),
            'actor' => $sent ? $m->from_name : null,
            'source' => 'email',
            'meta' => ['crm_lead_id' => $m->lead_id, 'thread_id' => $m->thread_id],
        ];
    }
}
