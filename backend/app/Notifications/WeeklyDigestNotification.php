<?php

namespace App\Notifications;

use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** The Monday digest (App\Services\Insights\WeeklyDigest), emailed to admins and supervisors. */
class WeeklyDigestNotification extends Notification
{
    use Queueable;

    /** @param  array<string, mixed>  $digest */
    public function __construct(private readonly array $digest) {}

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $d = $this->digest;
        $app = rtrim((string) config('marketing.frontend_url'), '/');
        $mail = (new MailMessage)
            ->subject('Your week at P23 · '.$d['period'])
            ->greeting('Hi '.($notifiable->name ?? 'there').',')
            ->line('Here is how '.$d['period'].' compared with the week before.');

        foreach ($d['kpis'] as $k) {
            $change = $k['change'] === null ? '' : ' ('.($k['change'] >= 0 ? '+' : '').$k['change'].'%)';
            $mail->line("**{$k['label']}:** {$k['formatted']}{$change}");
        }
        if ($d['sources'] !== []) {
            $mail->line('**Where new leads came from:** '.implode(', ', array_map(fn ($s) => "{$s['label']} {$s['leads']}", $d['sources'])));
        }
        if (($d['hotCount'] ?? 0) > 0) {
            $mail->line("**{$d['hotCount']} new hot ".($d['hotCount'] === 1 ? 'lead' : 'leads').':** '.implode('; ', $d['hot']).($d['hotCount'] > 3 ? '…' : ''));
        }
        if (($d['campaigns'] ?? []) !== []) {
            $mail->line('**Top campaigns:** '.implode('; ', $d['campaigns']));
        }
        if (($d['content'] ?? []) !== []) {
            $mail->line('**Top pages and ebooks:** '.implode('; ', $d['content']));
        }
        if ($d['anomalies'] !== []) {
            $mail->line('**What changed**');
            foreach ($d['anomalies'] as $line) {
                $mail->line('• '.$line);
            }
        }
        if ($d['overdueCount'] > 0) {
            $mail->line("**{$d['overdueCount']} leads are waiting for a first response:** ".implode('; ', $d['overdue']).($d['overdueCount'] > 3 ? '…' : ''));
        }
        if ($d['stalledCount'] > 0) {
            $mail->line("**{$d['stalledCount']} open leads** have not moved stage in {$d['stalledDays']} days or more.");
        }

        return $mail->action('Open Insights', $app.'/insights')
            ->line('You get this as an admin or supervisor. Change the day or switch it off in Settings → Insights.');
    }
}
