<?php

namespace App\Notifications;

use App\Enums\NotificationCategory;
use App\Enums\NotificationPriority;
use App\Models\WhatsApp\WhatsAppConversation;
use App\Models\WhatsApp\WhatsAppMessage;
use App\Notifications\Channels\InAppChannel;
use App\Services\WhatsApp\WhatsAppMessenger;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * Tells the rep a lead wrote on WhatsApp. Sent only for the first message
 * after a quiet spell, so an active chat does not fill their inbox.
 */
class NewWhatsAppReplyNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public WhatsAppConversation $conversation, public WhatsAppMessage $message)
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
        $conversation = $this->conversation->loadMissing('lead');
        $name = $conversation->displayName();
        $company = $conversation->lead?->company_name ? " ({$conversation->lead->company_name})" : '';
        $frontend = rtrim((string) config('marketing.frontend_url'), '/');
        $url = $conversation->crm_lead_id
            ? $frontend.'/crm/leads?leadId='.$conversation->crm_lead_id.'&tab=whatsapp'
            : $frontend.'/crm/whatsapp?conversation='.$conversation->id;

        return (new MailMessage)
            ->subject('💬 '.$name.$company.' replied on WhatsApp')
            ->greeting('Hi '.($notifiable->name ?? 'there').',')
            ->line("{$name}{$company} sent a WhatsApp message:")
            ->line('> '.str(WhatsAppMessenger::preview($this->message))->limit(400))
            ->action('Reply on WhatsApp', $url)
            ->line('You can reply freely for 24 hours after their last message.');
    }

    /**
     * @return array<string, mixed>
     */
    public function toInApp(object $notifiable): array
    {
        $conversation = $this->conversation->loadMissing('lead');

        return [
            'type' => 'whatsapp.reply',
            'category' => NotificationCategory::WHATSAPP->value,
            'priority' => NotificationPriority::HIGH->value,
            'title' => $conversation->displayName().' replied on WhatsApp',
            'message' => str(WhatsAppMessenger::preview($this->message))->limit(200)->toString(),
            'action_url' => $conversation->crm_lead_id
                ? '/crm/leads?leadId='.$conversation->crm_lead_id.'&tab=whatsapp'
                : '/crm/whatsapp?conversation='.$conversation->id,
            'reference_type' => 'whatsapp_conversation',
            'reference_id' => $conversation->id,
        ];
    }
}
