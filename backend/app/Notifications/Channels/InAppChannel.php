<?php

namespace App\Notifications\Channels;

use App\Models\User;
use App\Services\Notification\NotificationService;
use Illuminate\Notifications\Notification;

/**
 * Laravel notification channel that copies a notification into the bell.
 * A notification opts in by listing this class in via() and defining
 * toInApp($notifiable), which returns a NotificationService payload.
 */
class InAppChannel
{
    public function __construct(private readonly NotificationService $notifications) {}

    public function send(object $notifiable, Notification $notification): void
    {
        if (! $notifiable instanceof User || ! method_exists($notification, 'toInApp')) {
            return;
        }

        $this->notifications->store($notifiable, $notification->toInApp($notifiable));
    }
}
