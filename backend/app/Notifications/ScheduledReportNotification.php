<?php

namespace App\Notifications;

use App\Models\Reports\ReportRun;
use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** A scheduled report, emailed with its CSV attached. */
class ScheduledReportNotification extends Notification
{
    use Queueable;

    public function __construct(private readonly ReportRun $run, private readonly string $csv, private readonly string $periodLabel) {}

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject($this->run->name.' · P23 Marketing Engine')
            ->greeting($this->run->name)
            ->line('Your scheduled report is attached ('.$this->periodLabel.').')
            ->line('It opens in Excel or Google Sheets. Every figure is defined at the end of the file.')
            ->action('Open Reports', rtrim((string) config('app.frontend_url', config('app.url')), '/').'/reports')
            ->line('You get this because someone added you to the report\'s recipients in the P23 Marketing Engine.')
            ->attachData($this->csv, (string) $this->run->filename, ['mime' => 'text/csv']);
    }
}
