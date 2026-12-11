<?php

namespace App\Jobs;

use App\Models\SignalReminder;
use App\Models\User;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

/**
 * Emails the user a reminder for a social-listening signal once it is due.
 * Sent through the app's default mailer (Resend in production).
 */
class ProcessSignalReminderJob implements ShouldQueue
{
    use Queueable;

    public function __construct(public int $reminderId) {}

    public function handle(): void
    {
        $reminder = SignalReminder::query()
            ->with(['signal', 'signal.organization'])
            ->find($this->reminderId);

        if (! $reminder || $reminder->completed_at || $reminder->cancelled_at || ! $reminder->signal) {
            return;
        }

        if ($reminder->remind_at && $reminder->remind_at->isFuture()) {
            return;
        }

        $user = User::query()->find($reminder->user_id);
        if (! $user || ! $user->email) {
            $reminder->update(['completed_at' => now()]);

            return;
        }

        $signal = $reminder->signal;
        $note = trim((string) $reminder->note);
        $body = "Follow up on this social listening opportunity:\n\n".$signal->post_text
            .($note !== '' ? "\n\nYour note:\n".$note : '')
            .($signal->suggested_message ? "\n\nSuggested message:\n".$signal->suggested_message : '')
            .($signal->post_url ? "\n\nOriginal post: ".$signal->post_url : '');

        try {
            Mail::raw($body, function ($message) use ($user) {
                $message->to($user->email, $user->name)
                    ->subject('Reminder: Social listening opportunity');
            });
        } catch (\Throwable $e) {
            Log::warning('Signal reminder email failed', ['reminder_id' => $this->reminderId, 'error' => $e->getMessage()]);
        }

        $reminder->update(['completed_at' => now()]);
    }
}
