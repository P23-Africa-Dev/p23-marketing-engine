<?php

namespace App\Services\Reports;

use App\Models\Reports\ReportRun;
use App\Models\Reports\SavedReport;
use App\Models\User;
use App\Notifications\ScheduledReportNotification;
use App\Services\Crm\CrmLeadService;
use App\Support\OrgContext;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Generate reports (now, or on a schedule), keep each CSV for the history
 * period, and email scheduled ones to their recipients. Reports are built
 * with the permissions of whoever runs them (a schedule runs as the report's
 * owner), so nobody receives figures they couldn't see in the app.
 */
class ReportService
{
    public const DISK = 'local';

    public const MAX_RECIPIENTS = 20;

    public function __construct(
        private readonly ReportCatalog $catalog,
        private readonly CrmLeadService $crm,
    ) {}

    public function orgId(): int
    {
        return (int) $this->crm->org()->id;
    }

    /** @param array<string, mixed> $options */
    public function run(User $user, string $kind, string $range, array $options, string $trigger = 'manual', ?SavedReport $saved = null): ReportRun
    {
        $this->assertKind($kind, $range, $options);
        $run = new ReportRun([
            'organization_id' => $saved?->organization_id ?? $this->orgId(), 'saved_report_id' => $saved?->id,
            'name' => $saved?->name ?? ReportCatalog::kinds()[$kind]['label'], 'kind' => $kind, 'range' => $range,
            'trigger' => $trigger, 'user_id' => $user->id,
        ]);
        try {
            $out = $this->catalog->generate($kind, $user, $range, $options);
            $path = 'reports/'.now()->format('Y/m').'/'.Str::uuid().'.csv';
            Storage::disk(self::DISK)->put($path, $out['csv']);
            $run->fill(['status' => 'ready', 'file_path' => $path, 'filename' => $out['filename'], 'bytes' => strlen($out['csv'])])->save();
        } catch (Throwable $e) {
            Log::error('Report generation failed.', ['kind' => $kind, 'error' => $e->getMessage()]);
            $run->fill(['status' => 'failed', 'error' => mb_substr($e->getMessage(), 0, 300)])->save();
        }

        return $run;
    }

    public function contents(ReportRun $run): ?string
    {
        return $run->status === 'ready' && $run->file_path && Storage::disk(self::DISK)->exists($run->file_path)
            ? Storage::disk(self::DISK)->get($run->file_path) : null;
    }

    /** @param array<string, mixed> $input */
    public function save(User $user, array $input, ?SavedReport $existing = null): SavedReport
    {
        $data = $this->validateSaved($input, $existing);
        $report = $existing ?? new SavedReport(['organization_id' => $this->orgId(), 'owner_user_id' => $user->id]);
        $report->fill($data);
        if ($report->schedule === 'none') {
            $report->fill(['schedule_day' => null, 'next_run_at' => null]);
        } else {
            $report->next_run_at = self::nextRun($report->schedule, (int) $report->schedule_day, (int) $report->schedule_hour, CarbonImmutable::now());
        }
        $report->save();

        return $report;
    }

    /** Send every scheduled report that is due. @return array{sent: int, failed: int} */
    public function sendDue(): array
    {
        $counts = ['sent' => 0, 'failed' => 0];
        // Runs from the scheduler, outside any request: work in the single workspace.
        OrgContext::set(OrgContext::workspace());
        SavedReport::query()->where('schedule', '!=', 'none')->where('next_run_at', '<=', now())->with('owner')->get()
            ->each(function (SavedReport $report) use (&$counts) {
                $report->update([
                    'last_run_at' => now(),
                    'next_run_at' => self::nextRun($report->schedule, (int) $report->schedule_day, (int) $report->schedule_hour, CarbonImmutable::now()),
                ]);
                $owner = $report->owner;
                if (! $owner instanceof User || ! $owner->isActive()) {
                    Log::warning('Scheduled report skipped: its owner is not an active team member.', ['report' => $report->id]);
                    $counts['failed']++;

                    return;
                }
                $run = $this->run($owner, $report->kind, $report->range, (array) $report->options, 'schedule', $report);
                $csv = $this->contents($run);
                if ($csv === null) {
                    $counts['failed']++;

                    return;
                }
                $recipients = array_values(array_unique(array_filter((array) $report->recipients ?: [$owner->email])));
                Notification::route('mail', $recipients)->notify(new ScheduledReportNotification($run, $csv, $this->periodLabel($report->range)));
                $run->update(['emailed_to' => $recipients]);
                $counts['sent']++;
            });

        return $counts;
    }

    /** Remove report files older than the history period; their rows stay, marked expired. */
    public function prune(): int
    {
        $days = max(1, (int) config('reporting.report_history_days', 90));
        $n = 0;
        ReportRun::query()->where('status', 'ready')->where('created_at', '<', now()->subDays($days))->each(function (ReportRun $run) use (&$n) {
            if ($run->file_path) {
                Storage::disk(self::DISK)->delete($run->file_path);
            }
            $run->update(['status' => 'expired', 'file_path' => null]);
            $n++;
        });

        return $n;
    }

    /** Next send time strictly after $from: weekly on ISO day (1 = Monday) or monthly on day 1–28, at the hour, in the schedule time zone. */
    public static function nextRun(string $schedule, int $day, int $hour, CarbonImmutable $from): CarbonImmutable
    {
        $tz = (string) config('reporting.schedule_timezone', 'Africa/Lagos');
        $local = $from->setTimezone($tz);
        if ($schedule === 'weekly') {
            $candidate = $local->startOfWeek()->addDays(max(1, min(7, $day)) - 1)->setTime($hour, 0);
            if ($candidate->lte($local)) {
                $candidate = $candidate->addWeek();
            }
        } else {
            $candidate = $local->startOfMonth()->addDays(max(1, min(28, $day)) - 1)->setTime($hour, 0);
            if ($candidate->lte($local)) {
                $candidate = $candidate->startOfMonth()->addMonth()->addDays(max(1, min(28, $day)) - 1)->setTime($hour, 0);
            }
        }

        return $candidate->setTimezone('UTC');
    }

    public function periodLabel(string $range): string
    {
        return match ($range) {
            '7d' => 'last 7 days', '30d' => 'last 30 days', '90d' => 'last 90 days', '1y' => 'last 12 months', 'all' => 'all time', default => $range,
        };
    }

    /** @param array<string, mixed> $options */
    private function assertKind(string $kind, string $range, array $options): void
    {
        $kinds = ReportCatalog::kinds();
        $errors = [];
        if (! isset($kinds[$kind])) {
            $errors['kind'] = ['Unknown report.'];
        } else {
            if (! in_array($range, $kinds[$kind]['ranges'], true)) {
                $errors['range'] = ['Expected '.implode(', ', $kinds[$kind]['ranges']).'.'];
            }
            foreach ($options as $key => $value) {
                if (! in_array($value, $kinds[$kind]['options'][$key] ?? [], true)) {
                    $errors["options.{$key}"] = ['Not an option for this report.'];
                }
            }
        }
        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    private function validateSaved(array $input, ?SavedReport $existing): array
    {
        $required = $existing ? 'sometimes' : 'required';
        $data = Validator::make($input, [
            'name' => [$required, 'string', 'max:150'],
            'kind' => [$required, Rule::in(array_keys(ReportCatalog::kinds()))],
            'range' => [$required, 'string'],
            'options' => ['sometimes', 'nullable', 'array'],
            'schedule' => ['sometimes', Rule::in(['none', 'weekly', 'monthly'])],
            'schedule_day' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:28'],
            'schedule_hour' => ['sometimes', 'integer', 'min:0', 'max:23'],
            'recipients' => ['sometimes', 'nullable', 'array', 'max:'.self::MAX_RECIPIENTS],
            'recipients.*' => ['email:rfc', 'max:255'],
        ])->validate();

        $kind = $data['kind'] ?? $existing?->kind;
        $range = $data['range'] ?? $existing?->range;
        $this->assertKind((string) $kind, (string) $range, (array) ($data['options'] ?? $existing?->options ?? []));

        $schedule = $data['schedule'] ?? $existing?->schedule ?? 'none';
        $day = $data['schedule_day'] ?? $existing?->schedule_day;
        if ($schedule === 'weekly' && ($day === null || $day > 7)) {
            throw ValidationException::withMessages(['schedule_day' => ['Choose a day of the week (1 = Monday … 7 = Sunday).']]);
        }
        if ($schedule === 'monthly' && $day === null) {
            throw ValidationException::withMessages(['schedule_day' => ['Choose a day of the month (1–28).']]);
        }
        if (isset($data['recipients'])) {
            $data['recipients'] = array_values(array_unique(array_map(fn ($e) => mb_strtolower(trim($e)), $data['recipients'])));
            // Reports hold commercial figures: only active team members receive them.
            $team = User::query()->where('status', User::STATUS_ACTIVE)->whereIn(DB::raw('LOWER(email)'), $data['recipients'])
                ->pluck('email')->map(fn ($e) => mb_strtolower($e))->all();
            $outside = array_values(array_diff($data['recipients'], $team));
            if ($outside !== []) {
                throw ValidationException::withMessages(['recipients' => ['Only active team members can receive reports: '.implode(', ', $outside).'.']]);
            }
        }

        return $data;
    }
}
