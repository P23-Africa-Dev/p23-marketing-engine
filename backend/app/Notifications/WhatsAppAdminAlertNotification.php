<?php

namespace App\Notifications;

use App\Enums\NotificationCategory;
use App\Enums\NotificationPriority;
use App\Notifications\Channels\InAppChannel;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class WhatsAppAdminAlertNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(public string $subjectLine, public string $body)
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
        return (new MailMessage)
            ->subject('WhatsApp: '.$this->subjectLine)
            ->greeting('Hi '.($notifiable->name ?? 'there').',')
            ->line($this->body)
            ->action('Open WhatsApp settings', rtrim((string) config('marketing.frontend_url'), '/').'/settings#settings-whatsapp');
    }

    /**
     * @return array<string, mixed>
     */
    public function toInApp(object $notifiable): array
    {
        return [
            'type' => 'whatsapp.admin_alert',
            'category' => NotificationCategory::WHATSAPP->value,
            'priority' => NotificationPriority::HIGH->value,
            'title' => 'WhatsApp: '.$this->subjectLine,
            'message' => $this->body,
            'action_url' => '/settings/whatsapp',
        ];
    }
}
