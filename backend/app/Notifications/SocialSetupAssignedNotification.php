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
 * Tells a team member an admin has asked them to connect P23's social media
 * accounts, with a link straight to the setup in Settings.
 */
class SocialSetupAssignedNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(
        public string $assignedByName,
        public ?string $note,
    ) {
        $this->onQueue('default');
        $this->afterCommit();
    }

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return ['mail', InAppChannel::class];
    }

    public function setupUrl(): string
    {
        return rtrim((string) config('marketing.frontend_url'), '/').'/settings/social-accounts';
    }

    public function toMail(object $notifiable): MailMessage
    {
        $mail = (new MailMessage)
            ->subject("{$this->assignedByName} asked you to set up P23's social media connections")
            ->greeting('Hello '.($notifiable->name ?? '').',')
            ->line("{$this->assignedByName} has asked you to connect P23's social media accounts (YouTube, Facebook and Instagram, LinkedIn, X and TikTok) to the Marketing Engine, so Analytics shows their real views, engagement, followers and posts.");

        if ($this->note) {
            $mail->line('Their note: “'.$this->note.'”');
        }

        return $mail
            ->line('For each platform you create a free developer app, paste its two keys into Settings, and click Connect. Settings walks you through every step, with the links and the values to copy.')
            ->action('Open the setup', $this->setupUrl())
            ->line('You now have access to Settings → Social accounts until an admin removes it.');
    }

    /**
     * @return array<string, mixed>
     */
    public function toInApp(object $notifiable): array
    {
        return [
            'type' => 'social.setup_assigned',
            'category' => NotificationCategory::SOCIAL->value,
            'priority' => NotificationPriority::NORMAL->value,
            'title' => "{$this->assignedByName} asked you to connect P23's social accounts",
            'message' => $this->note ?: 'Open Settings › Social accounts to connect each platform.',
            'action_url' => '/settings/social-accounts',
        ];
    }
}
