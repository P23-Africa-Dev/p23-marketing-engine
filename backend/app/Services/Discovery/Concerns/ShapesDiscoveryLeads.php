<?php

namespace App\Services\Discovery\Concerns;

use App\Models\Company;
use App\Models\Lead;
use App\Models\Organization;
use App\Models\User;
use App\Services\Discovery\DiscoveryOrchestrator;
use App\Services\Discovery\DTO\IcpBrief;
use App\Services\Discovery\DTO\RawDiscoveryHit;
use App\Services\Enrichment\WebsiteContactCrawler;

/**
 * Part of DiscoveryOrchestrator. Ordering, capping, deduplicating and scoring the lead list a run returns.
 *
 * @see DiscoveryOrchestrator
 */
trait ShapesDiscoveryLeads
{
    /**
     * Let every selected market take turns, strongest market first in each cycle.
     * Ranking by score alone let one country spend the whole batch: run 159 returned
     * four Nigerian leads for an ICP that also selected England, Germany and France.
     *
     * @param  list<array<string, mixed>>  $scoredCandidates
     * @return list<array<string, mixed>>
     */
    private function interleaveByRegion(array $scoredCandidates, IcpBrief $brief): array
    {
        if (count($this->discoveryGeo->selectedRegions($brief)) <= 1 || $scoredCandidates === []) {
            return $scoredCandidates;
        }

        $buckets = [];
        foreach ($scoredCandidates as $candidate) {
            $buckets[$this->candidateRegionLabel($candidate)][] = $candidate;
        }

        if (count($buckets) <= 1) {
            return $scoredCandidates;
        }

        // Markets with the strongest lead go first in each cycle; unplaced leads go last.
        uksort($buckets, function (string $a, string $b) use ($buckets): int {
            if ($a === '' || $b === '') {
                return $a === '' ? 1 : -1;
            }

            return ($buckets[$b][0]['scores']['priority_score'] ?? 0)
                <=> ($buckets[$a][0]['scores']['priority_score'] ?? 0);
        });

        $ordered = [];
        while ($buckets !== []) {
            foreach (array_keys($buckets) as $label) {
                $ordered[] = array_shift($buckets[$label]);
                if ($buckets[$label] === []) {
                    unset($buckets[$label]);
                }
            }
        }

        return $ordered;
    }

    /**
     * Confirmed location decides the market; otherwise the market it was searched under.
     *
     * @param  array<string, mixed>  $candidate
     */
    private function candidateRegionLabel(array $candidate): string
    {
        $extracted = is_array($candidate['extracted'] ?? null) ? $candidate['extracted'] : [];
        $location = trim((string) ($extracted['location'] ?? $extracted['territory'] ?? $extracted['city'] ?? ''));
        if ($location !== '') {
            $region = $this->discoveryGeo->regionFromValue($location);
            if ($region !== null) {
                return (string) $region['label'];
            }
        }

        $hit = $candidate['hit'] ?? null;

        return $hit instanceof RawDiscoveryHit ? trim((string) ($hit->region ?? '')) : '';
    }

    /**
     * Delivered leads per market, so a run can show the spread instead of implying one.
     *
     * @param  list<array<string, mixed>>  $leadsPayload
     * @return array<string, int>
     */
    private function leadsByCountry(array $leadsPayload): array
    {
        $counts = [];

        foreach ($leadsPayload as $lead) {
            $location = trim((string) ($lead['location'] ?? ''));
            $region = $location !== '' ? $this->discoveryGeo->regionFromValue($location) : null;
            $label = $region !== null ? (string) $region['label'] : ($location !== '' ? $location : 'Unconfirmed');
            $counts[$label] = ($counts[$label] ?? 0) + 1;
        }

        arsort($counts);

        return $counts;
    }

    /**
     * Recommended-first assembly: advisory/low-confidence at most 25% of the requested batch.
     *
     * @param  list<array<string, mixed>>  $leadsPayload
     * @return list<array<string, mixed>>
     */
    private function applyAdvisoryCap(array $leadsPayload, int $effectiveLimit): array
    {
        $effectiveLimit = max(1, $effectiveLimit);

        $recommended = [];
        $advisory = [];
        foreach ($leadsPayload as $lead) {
            $isAdvisory = ! (bool) ($lead['icp_recommended'] ?? false)
                || (bool) ($lead['low_confidence'] ?? false);
            if ($isAdvisory) {
                $advisory[] = $lead;
            } else {
                $recommended[] = $lead;
            }
        }

        $recommendedTake = array_slice($recommended, 0, $effectiveLimit);

        // Retrieval is finished by the time this runs. Holding advisory rows to 25% here
        // would hand back a short batch while usable, clearly labelled leads sit unused.
        $advisoryRoom = max(0, $effectiveLimit - count($recommendedTake));

        return array_merge($recommendedTake, array_slice($advisory, 0, $advisoryRoom));
    }

    /**
     * @param  list<array<string, mixed>>  $leadsPayload
     * @return list<array<string, mixed>>
     */
    private function sortLeadsPayload(array $leadsPayload): array
    {
        usort($leadsPayload, function (array $a, array $b): int {
            $strongA = ($a['partial_match'] ?? false) ? 0 : 1;
            $strongB = ($b['partial_match'] ?? false) ? 0 : 1;
            if ($strongA !== $strongB) {
                return $strongB <=> $strongA;
            }

            $queryMatchA = ($a['query_match'] ?? false) ? 1 : 0;
            $queryMatchB = ($b['query_match'] ?? false) ? 1 : 0;
            if ($queryMatchA !== $queryMatchB) {
                return $queryMatchB <=> $queryMatchA;
            }

            $lowA = (bool) ($a['low_confidence'] ?? false) ? 0 : 1;
            $lowB = (bool) ($b['low_confidence'] ?? false) ? 0 : 1;
            if ($lowA !== $lowB) {
                return $lowB <=> $lowA;
            }

            $icpA = ($a['icp_recommended'] ?? false) ? 1 : 0;
            $icpB = ($b['icp_recommended'] ?? false) ? 1 : 0;
            if ($icpA !== $icpB) {
                return $icpB <=> $icpA;
            }

            return ($b['score'] ?? 0) <=> ($a['score'] ?? 0);
        });

        return $leadsPayload;
    }

    /**
     * Company homepages say what a business actually does. Read the title, meta description
     * and opening text of the top candidates' websites so the score can confirm industry and
     * niche fit from the source instead of marking it "unknown". Fetched in parallel and cached
     * per domain for 14 days (shared with the contact crawler).
     *
     * @param  list<array<string, mixed>>  $payloads
     * @return list<array<string, mixed>>
     */
    private function attachWebsiteEvidence(array $payloads, IcpBrief $brief): array
    {
        if (
            $brief->isPeopleSearch()
            || ! (bool) config('services.contact_finder.evidence_check', true)
            || $this->remainingSeconds() < 60
        ) {
            return $payloads;
        }

        $maxChecks = min(16, max(4, $this->requestedLeadLimit * 2));
        $hostsByIndex = [];
        foreach ($payloads as $index => $payload) {
            if (count($hostsByIndex) >= $maxChecks) {
                break;
            }
            $website = trim((string) ($payload['website'] ?? ''));
            if ($website === '' || $this->isProfileOrSocialHost($website)) {
                continue;
            }
            $host = parse_url(str_contains($website, '://') ? $website : 'https://'.$website, PHP_URL_HOST);
            if (is_string($host) && $host !== '') {
                $hostsByIndex[$index] = mb_strtolower(preg_replace('/^www\./i', '', $host) ?? $host);
            }
        }

        if ($hostsByIndex === []) {
            return $payloads;
        }

        try {
            $profiles = app(WebsiteContactCrawler::class)->fetchProfiles(array_values($hostsByIndex));
        } catch (\Throwable) {
            return $payloads;
        }

        foreach ($hostsByIndex as $index => $host) {
            $profile = $profiles[$host] ?? null;
            if (! is_array($profile)) {
                continue;
            }
            $summary = trim(implode(' ', array_filter([
                (string) ($profile['title'] ?? ''),
                (string) ($profile['description'] ?? ''),
                (string) ($profile['excerpt'] ?? ''),
            ])));
            if ($summary !== '') {
                $payloads[$index]['website_summary'] = mb_substr($summary, 0, 600);
            }
        }

        return $payloads;
    }

    /**
     * One person or company, however it was spelled: "Femi Adefaka" (headline) and
     * "Femiadefaka" (URL slug) are the same lead.
     */
    public static function leadKey(string $name): string
    {
        return preg_replace('/[^\p{L}\p{N}]+/u', '', mb_strtolower(trim($name))) ?? '';
    }

    /**
     * Drop repeats of the same lead (same letters in the name, or the same LinkedIn profile),
     * keeping the higher-scoring row.
     *
     * @param  list<array<string, mixed>>  $leadsPayload
     * @return list<array<string, mixed>>
     */
    private function dedupeLeads(array $leadsPayload): array
    {
        usort($leadsPayload, static fn (array $a, array $b): int => ($b['score'] ?? 0) <=> ($a['score'] ?? 0));
        $seen = [];
        $kept = [];
        foreach ($leadsPayload as $lead) {
            $keys = array_filter([
                'n:'.self::leadKey((string) ($lead['name'] ?? '')),
                filled($lead['linkedin_url'] ?? null) ? 'u:'.rtrim(mb_strtolower((string) preg_replace('#^https?://[a-z]{2,3}\.#i', 'https://www.', (string) $lead['linkedin_url'])), '/') : null,
            ], static fn (?string $key): bool => $key !== null && $key !== 'n:');
            if (array_intersect($keys, array_keys($seen)) !== []) {
                continue;
            }
            foreach ($keys as $key) {
                $seen[$key] = true;
            }
            $kept[] = $lead;
        }

        return $kept;
    }

    /**
     * Over-fetching to replace partial matches persists more draft leads than the user sees.
     * Drop the ones this run created but trimmed, so they do not pile up or inflate lead_count.
     *
     * @param  list<int>  $createdLeadIds
     * @param  list<array<string, mixed>>  $returnedLeads
     */
    private function discardTrimmedDraftLeads(Organization $organization, array $createdLeadIds, array $returnedLeads): void
    {
        $returned = array_map(static fn (array $lead): int => (int) ($lead['id'] ?? 0), $returnedLeads);
        $trimmed = array_values(array_diff($createdLeadIds, $returned));
        if ($trimmed === []) {
            return;
        }

        Lead::query()
            ->where('organization_id', $organization->id)
            ->whereIn('id', $trimmed)
            ->where('save_status', Lead::SAVE_DRAFT)
            ->delete();
    }

    /**
     * Leads at or above the quality bar, optionally counted from an offset (one pass's yield).
     *
     * @param  list<array<string, mixed>>  $leadsPayload
     */
    private function strongLeadCount(array $leadsPayload, int $from = 0): int
    {
        $count = 0;
        foreach (array_slice($leadsPayload, $from) as $lead) {
            if (! ($lead['partial_match'] ?? false)) {
                $count++;
            }
        }

        return $count;
    }

    /**
     * "Both" must read as a mix: alternate person / company rows (each list keeps its own ranking)
     * instead of letting one type's sort keys push the other to the bottom.
     *
     * @param  list<array<string, mixed>>  $leadsPayload
     * @return list<array<string, mixed>>
     */
    private function interleaveEntityTypes(array $leadsPayload): array
    {
        $people = [];
        $companies = [];
        foreach ($leadsPayload as $lead) {
            if (($lead['entity_type'] ?? null) === 'person') {
                $people[] = $lead;
            } else {
                $companies[] = $lead;
            }
        }

        $mixed = [];
        $max = max(count($people), count($companies));
        for ($i = 0; $i < $max; $i++) {
            if (isset($people[$i])) {
                $mixed[] = $people[$i];
            }
            if (isset($companies[$i])) {
                $mixed[] = $companies[$i];
            }
        }

        return $mixed;
    }

    /**
     * @param  array{icp_fit_score: float, intent_score: float, priority_score: float, query_relevance_score: float, rationale: string}  $scores
     * @param  array<string, mixed>  $extracted
     * @return array{icp_fit_score: float, intent_score: float, priority_score: float, query_relevance_score: float, rationale: string}
     */
    private function applyScorePenalties(
        array $scores,
        string $displayName,
        IcpBrief $brief,
        array $extracted,
        bool $fromListicle = false,
    ): array {
        $contentPenalty = match ($this->qualityThreshold) {
            self::QUALITY_VOLUME => 20,
            self::QUALITY_BALANCED => 28,
            default => 35,
        };
        $lowConfidencePenalty = match ($this->qualityThreshold) {
            self::QUALITY_VOLUME => 8,
            self::QUALITY_BALANCED => 12,
            default => 15,
        };

        if (mb_strtolower($displayName) === mb_strtolower($brief->name)) {
            $scores['priority_score'] = max(0, $scores['priority_score'] - 40);
            $scores['rationale'] .= ' Penalized: name matched ICP profile.';
        }

        if (! $fromListicle && ! $brief->isListiclePeopleQuery() && $this->queryIntent->looksLikeContentOrGenericPhrase($displayName)) {
            $scores['priority_score'] = max(0, $scores['priority_score'] - $contentPenalty);
            $scores['rationale'] .= ' Penalized: looks like article content.';
        }

        if ((bool) ($extracted['low_confidence'] ?? false)) {
            $scores['priority_score'] = max(0, $scores['priority_score'] - $lowConfidencePenalty);
            $scores['rationale'] .= ' Lower confidence extraction.';
        }

        return $scores;
    }

    private function effectiveMinMatchScore(IcpBrief $brief): int
    {
        return match ($this->qualityThreshold) {
            self::QUALITY_VOLUME => min($brief->minMatchScore, 50),
            self::QUALITY_BALANCED => min($brief->minMatchScore, 55),
            default => $brief->minMatchScore,
        };
    }
}
