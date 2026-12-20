<?php

namespace App\Services\Discovery\Concerns;

use App\Jobs\ResolveLeadLocationJob;
use App\Models\ChatMessage;
use App\Models\DiscoveryRun;
use App\Services\Discovery\DiscoveryOrchestrator;
use App\Services\Discovery\DTO\IcpBrief;

/**
 * Part of DiscoveryOrchestrator. Run stages and progress, partial results published to the chat while a run is going, and the follow-up location jobs.
 *
 * @see DiscoveryOrchestrator
 */
trait ReportsDiscoveryProgress
{
    private function appendStage(DiscoveryRun $run, string $stage): void
    {
        $stages = $run->stages ?? [];
        $stages[] = $stage;
        $run->update(['stages' => $stages]);
    }

    private function updateProgress(
        DiscoveryRun $run,
        int $step,
        ?int $sourcesChecked = null,
        ?int $candidatesFound = null,
    ): void {
        $summary = is_array($run->result_summary) ? $run->result_summary : [];
        $progress = $summary['progress'] ?? [
            'total_steps' => 4,
            'sources_checked' => 0,
            'candidates_found' => 0,
        ];

        $progress['step'] = $step;
        $progress['total_steps'] = 4;

        if ($sourcesChecked !== null) {
            $progress['sources_checked'] = $sourcesChecked;
        }
        if ($candidatesFound !== null) {
            $progress['candidates_found'] = $candidatesFound;
        }

        $summary['progress'] = $progress;
        $run->update(['result_summary' => $summary]);
    }

    /**
     * Persist first-page (and growing) leads so the chat poll can show them while search continues.
     *
     * @param  list<array<string, mixed>>  $leadsPayload
     */
    private function publishPartialProgress(DiscoveryRun $run, array $leadsPayload, int $effectiveLimit): void
    {
        $count = count($leadsPayload);
        if ($count < 1) {
            return;
        }

        $showCount = min($count, max(self::FIRST_PAGE_SIZE, $count));
        $partial = array_slice($leadsPayload, 0, $showCount);
        $countries = $this->selectedCountryLabels;
        $countryText = $countries === []
            ? 'selected markets'
            : (count($countries) === 1
                ? $countries[0]
                : $countries[0].' and '.$countries[1].(count($countries) > 2 ? ' (+'.(count($countries) - 2).')' : ''));

        $stillSearching = $count < $effectiveLimit;
        $progressMessage = $stillSearching
            ? sprintf('%d of %d — still searching %s.', min($count, $effectiveLimit), $effectiveLimit, $countryText)
            : sprintf('%d of %d — search complete.', min($count, $effectiveLimit), $effectiveLimit);

        $summary = is_array($run->result_summary) ? $run->result_summary : [];
        $summary['partial_leads'] = $partial;
        $summary['partial_lead_count'] = $count;
        $summary['requested_lead_count'] = $effectiveLimit;
        $summary['progress_message'] = $progressMessage;
        $summary['searching_countries'] = $countries;
        $run->update(['result_summary' => $summary]);

        if ($count >= min(3, $effectiveLimit) || $this->firstPagePublished) {
            $this->firstPagePublished = true;
            $this->syncPartialLeadsToChat($run, $partial, $progressMessage, $stillSearching);
        }
    }

    /**
     * @param  list<array<string, mixed>>  $partial
     */
    private function syncPartialLeadsToChat(
        DiscoveryRun $run,
        array $partial,
        string $progressMessage,
        bool $stillSearching,
    ): void {
        if (! $run->chat_session_id) {
            return;
        }

        $placeholder = ChatMessage::query()
            ->where('chat_session_id', $run->chat_session_id)
            ->where('role', 'assistant')
            ->orderByDesc('id')
            ->get()
            ->first(function ($message) use ($run) {
                return (int) ($message->meta['discovery_run_id'] ?? 0) === (int) $run->id
                    && (bool) ($message->meta['pending'] ?? false);
            });

        if (! $placeholder) {
            return;
        }

        $meta = is_array($placeholder->meta) ? $placeholder->meta : [];
        $meta['pending'] = true;
        $meta['partial'] = $stillSearching;
        $meta['progress_message'] = $progressMessage;

        $placeholder->update([
            'body' => $progressMessage,
            'leads' => $partial,
            'meta' => $meta,
        ]);
    }

    /**
     * @param  list<array<string, mixed>>  $leadsPayload
     */
    private function dispatchLocationResolveJobs(array $leadsPayload, IcpBrief $brief): void
    {
        if ($brief->territories === [] || app()->runningUnitTests()) {
            return;
        }

        foreach ($leadsPayload as $lead) {
            $leadId = (int) ($lead['id'] ?? 0);
            if ($leadId < 1) {
                continue;
            }
            $location = trim((string) ($lead['location'] ?? ''));
            $status = (string) ($lead['location_status'] ?? '');
            if ($location !== '' && $status !== 'unknown') {
                continue;
            }

            ResolveLeadLocationJob::dispatch($leadId);
        }
    }
}
