<?php

namespace Tests\Feature\Reports;

use App\Models\Reports\ReportRun;
use App\Models\Reports\SavedReport;
use App\Models\User;
use App\Notifications\ScheduledReportNotification;
use App\Services\Crm\CrmLeadService;
use App\Services\Reports\ReportService;
use App\Support\OrgContext;
use App\Support\Roles;
use Carbon\CarbonImmutable;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Tests\Feature\Customers\CustomersTestCase;

/** /api/v1/reports: generate, save, schedule, email and download. */
class ReportsTest extends CustomersTestCase
{
    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        // Wednesday 16 Dec 2026, 12:00 UTC (13:00 Lagos).
        Carbon::setTestNow('2026-12-16 12:00:00');
        CarbonImmutable::setTestNow('2026-12-16 12:00:00');
        OrgContext::set(OrgContext::workspace());
        app(CrmLeadService::class)->ensureDefaults();
        $this->admin = $this->user(Roles::ADMIN, 'Ada');
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        CarbonImmutable::setTestNow();
        parent::tearDown();
    }

    public function test_every_report_in_the_catalogue_generates_a_csv_that_can_be_downloaded(): void
    {
        $this->as($this->admin);
        $catalog = $this->getJson('/api/v1/reports')->assertOk()->json('data.catalog');
        $this->assertSame(['executive', 'website', 'social', 'campaigns'], array_column($catalog, 'kind'));

        foreach (['executive' => '30d', 'website' => 'all', 'social' => '90d', 'campaigns' => '1y'] as $kind => $range) {
            $run = $this->postJson('/api/v1/reports/generate', ['kind' => $kind, 'range' => $range])->assertCreated()->json('data');
            $this->assertSame('ready', $run['status'], $kind);
            $csv = $this->get("/api/v1/reports/runs/{$run['id']}/download")->assertOk()->streamedContent();
            $this->assertStringStartsWith("\u{FEFF}\"P23 Africa", $csv, $kind);
        }

        $this->postJson('/api/v1/reports/generate', ['kind' => 'executive', 'range' => 'all'])->assertStatus(422)->assertJsonValidationErrors('range');
        $this->postJson('/api/v1/reports/generate', ['kind' => 'campaigns', 'range' => '30d', 'options' => ['attribution' => 'middle']])->assertStatus(422);
        $this->postJson('/api/v1/reports/generate', ['kind' => 'payroll', 'range' => '30d'])->assertStatus(422);
        $this->assertCount(4, $this->getJson('/api/v1/reports')->json('data.runs'));
    }

    public function test_a_weekly_report_is_emailed_to_team_members_when_due_and_files_expire(): void
    {
        Notification::fake();
        $this->as($this->admin);
        OrgContext::set(null); // the scheduler has no request context
        $colleague = $this->user(Roles::SUPERVISOR, 'Bayo');

        $this->postJson('/api/v1/reports/saved', ['name' => 'Monday growth', 'kind' => 'executive', 'range' => '7d', 'schedule' => 'weekly',
            'schedule_day' => 1, 'schedule_hour' => 8, 'recipients' => ['outsider@gmail.com']])
            ->assertStatus(422)->assertJsonValidationErrors('recipients');
        $this->postJson('/api/v1/reports/saved', ['name' => 'Bad', 'kind' => 'executive', 'range' => '7d', 'schedule' => 'weekly', 'schedule_day' => 9])
            ->assertStatus(422)->assertJsonValidationErrors('schedule_day');

        $saved = $this->postJson('/api/v1/reports/saved', ['name' => 'Monday growth', 'kind' => 'executive', 'range' => '7d', 'schedule' => 'weekly',
            'schedule_day' => 1, 'schedule_hour' => 8, 'recipients' => [strtoupper($colleague->email), $this->admin->email]])
            ->assertCreated()->json('data');
        // Next Monday 21 Dec, 08:00 Lagos = 07:00 UTC.
        $this->assertSame('2026-12-21T07:00:00+00:00', $saved['nextRunAt']);

        $service = app(ReportService::class);
        $this->assertSame(0, $service->sendDue()['sent']);

        Carbon::setTestNow('2026-12-21 07:05:00');
        CarbonImmutable::setTestNow('2026-12-21 07:05:00');
        $this->assertSame(1, $service->sendDue()['sent']);
        Notification::assertSentTo(new AnonymousNotifiable, ScheduledReportNotification::class,
            fn ($n, $channels, $notifiable) => $notifiable->routes['mail'] === [mb_strtolower($colleague->email), mb_strtolower($this->admin->email)]);
        $report = SavedReport::query()->find($saved['id']);
        $this->assertSame('2026-12-28 07:00:00', $report->next_run_at->format('Y-m-d H:i:s'));
        $run = ReportRun::query()->where('trigger', 'schedule')->firstOrFail();
        $this->assertSame('ready', $run->status);

        // Past the history period the file goes; the entry stays.
        Carbon::setTestNow('2027-04-01 00:00:00');
        $this->assertSame(1, $service->prune());
        $this->as($this->admin)->get("/api/v1/reports/runs/{$run->id}/download")->assertStatus(410);
    }

    public function test_schedule_times_and_access(): void
    {
        $from = CarbonImmutable::parse('2026-12-16 12:00', 'UTC');
        $this->assertSame('2027-01-01 07:00', ReportService::nextRun('monthly', 1, 8, $from)->format('Y-m-d H:i'));
        $this->assertSame('2026-12-17 06:00', ReportService::nextRun('weekly', 4, 7, $from)->format('Y-m-d H:i'));
        $this->assertSame('2026-12-23 11:00', ReportService::nextRun('weekly', 3, 12, $from)->format('Y-m-d H:i'));

        $this->as($this->user(Roles::STAFF, 'Sam'));
        $this->getJson('/api/v1/reports')->assertForbidden();
    }
}
