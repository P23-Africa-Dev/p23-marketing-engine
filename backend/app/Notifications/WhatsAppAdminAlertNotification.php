<?php

namespace App\Notifications;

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
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject('WhatsApp: '.$this->subjectLine)
            ->greeting('Hi '.($notifiable->name ?? 'there').',')
            ->line($this->body)
            ->action('Open WhatsApp settings', rtrim((string) config('marketing.frontend_url'), '/').'/settings#settings-whatsapp');
    }
}
