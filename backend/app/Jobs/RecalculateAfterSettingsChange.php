<?php

namespace App\Jobs;

use App\Models\Crm\CrmLead;
use App\Models\Customers\Customer;
use App\Services\Crm\CrmLeadService;
use App\Services\Customers\AutomationEventRecorder;
use App\Services\Customers\CustomerHealthService;
use App\Support\Settings\BusinessSettings;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldBeUniqueUntilProcessing;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Support\Facades\Artisan;
use Throwable;

/**
 * After a business rule changes, bring stored figures in line with it so
 * every period is judged by the same rule (Settings → Business rules).
 */
class RecalculateAfterSettingsChange implements ShouldBeUniqueUntilProcessing, ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable;

    public int $tries = 1;

    public int $timeout = 1800;

    public function __construct(public string $task)
    {
        $this->afterCommit();
    }

    public function uniqueId(): string
    {
        return $this->task;
    }

    public function handle(): void
    {
        BusinessSettings::refresh();
        BusinessSettings::markRecalc($this->task, 'running');

        try {
            $message = match ($this->task) {
                'analytics_sessions' => $this->rebuildSessions(),
                'hot_flags' => $this->flagHotLeads(),
                'customer_health' => $this->recomputeHealth(),
                default => 'Nothing to do.',
            };
            BusinessSettings::bump('analytics:version');
            BusinessSettings::bump('reporting:version');
            BusinessSettings::markRecalc($this->task, 'done', $message);
        } catch (Throwable $e) {
            BusinessSettings::markRecalc($this->task, 'failed', mb_substr($e->getMessage(), 0, 200));
            report($e);
        }
    }

    private function rebuildSessions(): string
    {
        Artisan::call('analytics:build-sessions');

        return trim((string) collect(explode("\n", Artisan::output()))->filter()->last());
    }

    /** Leads already hot stay hot (other triggers may have set it); newly qualifying ones are flagged. */
    private function flagHotLeads(): string
    {
        $score = CrmLeadService::hotScore();
        $flagged = CrmLead::query()->where('is_hot', false)->whereNotNull('score')->where('score', '>=', $score)
            ->update(['is_hot' => true, 'hot_trigger_reason' => "High fit score ({$score}+)", 'hot_triggered_at' => now()]);

        return "{$flagged} leads newly flagged hot.";
    }

    /** Status only; no automation emails are sent for changes caused by the new rule. */
    private function recomputeHealth(): string
    {
        $recorder = app(AutomationEventRecorder::class);
        $health = app()->make(CustomerHealthService::class, ['events' => $recorder]);
        $count = 0;
        $recorder->muted(function () use ($health, &$count) {
            Customer::query()->chunkById(200, function ($customers) use ($health, &$count) {
                foreach ($customers as $customer) {
                    $health->refresh($customer);
                    $count++;
                }
            });
        });

        return "{$count} customers recomputed.";
    }
}
