<?php

namespace App\Notifications;

use App\Enums\NotificationCategory;
use App\Enums\NotificationPriority;
use App\Models\Crm\CrmLead;
use App\Notifications\Channels\InAppChannel;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * Tells the rep a website lead was just assigned to them, so hot enquiries
 * (discovery-call budgets) get a same-day response.
 */
class NewWebsiteLeadNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public CrmLead $lead, public string $origin)
    {
        $this->onQueue('default');
        $this->afterCommit();
    }

    /**
     * @return list<string>
     */
    public function via(object $notifiable): array
    {
        return ['mail', InAppChannel::class];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $lead = $this->lead;
        $meta = $lead->meta ?? [];
        $company = $lead->company_name ? " ({$lead->company_name})" : '';
        $budget = $lead->budget_amount !== null
            ? ($lead->budget_currency === 'GBP' ? '£' : ($lead->budget_currency.' ')).number_format((float) $lead->budget_amount)
            : null;

        $message = (new MailMessage)
            ->subject(($lead->is_hot ? '🔥 Hot ' : 'New ').$this->origin.': '.$lead->name.$company)
            ->greeting('Hi '.($notifiable->name ?? 'there').',')
            ->line("A new {$this->origin} has been assigned to you in the CRM.");

        foreach (array_filter([
            'Name' => $lead->name.$company,
            'Email' => $lead->email,
            'Phone' => $lead->phone,
            'Budget' => $budget,
            'Interested in' => ! empty($meta['interests']) ? implode(', ', (array) $meta['interests']) : null,
            'Target markets' => ! empty($meta['expansion_markets']) ? implode(', ', (array) $meta['expansion_markets']) : null,
            'Timeline' => $meta['start_timeline'] ?? null,
            'Priority' => ucfirst((string) $lead->priority).($lead->is_hot ? ' · hot' : ''),
        ]) as $label => $value) {
            $message->line("**{$label}:** {$value}");
        }

        if ($lead->summary) {
            $message->line('> '.str($lead->summary)->limit(400));
        }

        return $message
            ->action('Open the lead', rtrim((string) config('marketing.frontend_url'), '/').'/crm/leads/'.$lead->id)
            ->line($lead->is_hot ? 'Their budget qualifies for a discovery call. Reach out today.' : 'Reach out while the enquiry is fresh.');
    }

    /**
     * @return array<string, mixed>
     */
    public function toInApp(object $notifiable): array
    {
        $lead = $this->lead;

        return [
            'type' => $lead->is_hot ? 'lead.hot_assigned' : 'lead.assigned',
            'category' => NotificationCategory::LEAD->value,
            'priority' => $lead->is_hot ? NotificationPriority::HIGH->value : NotificationPriority::NORMAL->value,
            'title' => ($lead->is_hot ? 'Hot ' : 'New ').$this->origin.': '.$lead->name,
            'message' => $lead->company_name
                ? "{$lead->name} ({$lead->company_name}) was assigned to you."
                : "{$lead->name} was assigned to you.",
            'action_url' => '/crm/leads?leadId='.$lead->id,
            'reference_type' => 'crm_lead',
            'reference_id' => $lead->id,
        ];
    }
}
