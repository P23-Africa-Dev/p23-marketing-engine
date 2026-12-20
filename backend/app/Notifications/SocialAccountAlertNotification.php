<?php

namespace App\Notifications;

use App\Enums\NotificationCategory;
use App\Enums\NotificationPriority;
use App\Notifications\Channels\InAppChannel;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * One alert about a connected social account, sent after a sync to
 * the people who can manage social accounts.
 */
class SocialAccountAlertNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(
        public string $subjectLine,
        public string $body,
        public string $actionLabel,
        public string $actionPath,
    ) {
        $this->onQueue('default');
        $this->afterCommit();
    }

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return ['mail', InAppChannel::class];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject($this->subjectLine)
            ->greeting('Hi '.($notifiable->name ?? 'there').',')
            ->line($this->body)
            ->action($this->actionLabel, rtrim((string) config('marketing.frontend_url'), '/').$this->actionPath)
            ->line('You get this because you can manage P23\'s social accounts. Change or turn off these alerts in Settings → Business rules → Social account analytics.');
    }

    /**
     * @return array<string, mixed>
     */
    public function toInApp(object $notifiable): array
    {
        return [
            'type' => 'social.account_alert',
            'category' => NotificationCategory::SOCIAL->value,
            'priority' => NotificationPriority::HIGH->value,
            'title' => $this->subjectLine,
            'message' => $this->body,
            'action_url' => $this->actionPath,
        ];
    }
}
