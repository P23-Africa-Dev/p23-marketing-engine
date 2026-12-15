<?php

namespace App\Notifications;

use App\Models\TeamInvitation;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * Emails the link that lets someone join the workspace from Settings › Team.
 */
class TeamInvitationNotification extends Notification implements ShouldQueue
{
    use Queueable;

    public function __construct(
        public TeamInvitation $invitation,
        public string $token,
        public string $organizationName,
        public ?string $inviterName,
    ) {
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

    public function acceptUrl(): string
    {
        return config('marketing.frontend_url').'/onboarding/internal?token='.urlencode($this->token);
    }

    public function toMail(object $notifiable): MailMessage
    {
        $who = $this->inviterName ? "{$this->inviterName} has" : 'You have been';
        $verb = $this->inviterName ? 'invited you' : 'invited';

        return (new MailMessage)
            ->subject("Join {$this->organizationName} on the P23 Marketing Engine")
            ->greeting('Hello,')
            ->line("{$who} {$verb} to join {$this->organizationName} on the P23 Marketing Engine.")
            ->action('Accept invitation', $this->acceptUrl())
            ->line('The link expires on '.$this->invitation->expires_at->format('j M Y').'.')
            ->line('If you were not expecting this, you can ignore this email.');
    }
}
