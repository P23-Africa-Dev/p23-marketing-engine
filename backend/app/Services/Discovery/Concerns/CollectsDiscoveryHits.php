<?php

namespace App\Services\Discovery\Concerns;

use App\Models\Company;
use App\Models\DiscoveryRun;
use App\Services\Discovery\Adapters\SerperDiscoveryAdapter;
use App\Services\Discovery\Contracts\DiscoverySourceInterface;
use App\Services\Discovery\DiscoveryOrchestrator;
use App\Services\Discovery\DTO\IcpBrief;
use App\Services\Discovery\DTO\RawDiscoveryHit;
use App\Services\Discovery\DTO\SearchContext;
use Illuminate\Support\Collection;

/**
 * Part of DiscoveryOrchestrator. Gathering search hits: per region and territory, from each source, deduplicated, plus the seed hits reused from earlier runs in the same chat.
 *
 * @see DiscoveryOrchestrator
 */
trait CollectsDiscoveryHits
{
    /**
     * @param  list<string>|null  $overrideQueries  When set, run these queries instead of generating a fresh fan-out set.
     * @return array{0: Collection<int, RawDiscoveryHit>, 1: int, 2: array{queries_executed: list<string>, sources_hit_count: array<string, int>, fan_out_strategy_used: bool, candidates_extracted?: int}}
     */
    /**
     * @param  list<string>|null  $overrideQueries  When set, run these queries instead of generating a fresh fan-out set.
     * @return array{0: Collection<int, RawDiscoveryHit>, 1: int, 2: array{queries_executed: list<string>, sources_hit_count: array<string, int>, fan_out_strategy_used: bool, candidates_extracted?: int}}
     */
    private function collectHits(
        IcpBrief $brief,
        SearchContext $ctx,
        int $effectiveLimit,
        ?array $overrideQueries = null,
    ): array {
        return $this->timed('search', fn (): array => $this->collectHitsAcrossRegions($brief, $ctx, $effectiveLimit, $overrideQueries));
    }

    /**
     * Time a pipeline stage; totals land in result_summary.timings (never sent to the browser).
     *
     * @template T
     *
     * @param  callable(): T  $work
     * @return T
     */
    private function timed(string $stage, callable $work): mixed
    {
        $started = microtime(true);
        try {
            return $work();
        } finally {
            $this->timings[$stage] = round(($this->timings[$stage] ?? 0) + (microtime(true) - $started), 2);
        }
    }

    private function collectHitsAcrossRegions(
        IcpBrief $brief,
        SearchContext $ctx,
        int $effectiveLimit,
        ?array $overrideQueries = null,
    ): array {
        $regions = $this->discoveryGeo->selectedRegions($brief);
        if (count($regions) <= 1) {
            return $this->collectHitsForTerritory($brief, $ctx, $effectiveLimit, $overrideQueries);
        }

        // One wave for every selected country. Running a full pass per country meant the
        // first country consumed the clock and the rest were never searched at all.
        return $this->collectHitsForTerritory(
            $brief,
            $ctx,
            $effectiveLimit,
            $overrideQueries,
            $regions,
        );
    }

    /**
     * @param  array{label: string, gl: string, hunterCountry: string, aliases: list<string>, cities: array<string, string>}  $region
     * @return list<string>
     */
    private function territoriesForRegion(IcpBrief $brief, array $region): array
    {
        $kept = [];
        foreach ($brief->territories as $territory) {
            $resolved = $this->discoveryGeo->regionFromValue((string) $territory);
            if ($resolved !== null && $resolved['gl'] === $region['gl']) {
                $kept[] = (string) $territory;
            }
        }

        return $kept !== [] ? $kept : [$region['label']];
    }

    /**
     * @param  list<array{label: string, gl: string, hunterCountry: string, aliases: list<string>, cities: array<string, string>}>|null  $regions
     *                                                                                                                                             When set, every region is searched in the same wave with its own geography.
     */
    private function collectHitsForTerritory(
        IcpBrief $brief,
        SearchContext $ctx,
        int $effectiveLimit,
        ?array $overrideQueries = null,
        ?array $regions = null,
    ): array {
        $hits = collect();
        $sourcesHitCount = [];
        $fanOut = $overrideQueries !== null || $this->shouldUseFanOut($effectiveLimit);
        $enabledSources = array_values(array_filter(
            $this->sources,
            fn (DiscoverySourceInterface $source): bool => $source->isEnabled()
        ));
        $sourcesChecked = count($enabledSources);

        // One brief per market: geography stays scoped so query text and gl/location agree.
        $briefsByRegion = [];
        if ($regions !== null && $regions !== []) {
            foreach ($regions as $region) {
                $briefsByRegion[(string) $region['label']] = [
                    'region' => $region,
                    'brief' => $brief->withTerritories($this->territoriesForRegion($brief, $region)),
                ];
            }
        } else {
            $briefsByRegion[''] = ['region' => null, 'brief' => $brief];
        }

        $searchPlan = [];
        $queriesExecuted = [];

        foreach ($briefsByRegion as $label => $scoped) {
            $scopedBrief = $scoped['brief'];
            $geo = $scoped['region'] === null
                ? []
                : $this->regionSerperParams($scopedBrief, $scoped['region']);

            if ($overrideQueries !== null) {
                $variations = $overrideQueries;
            } elseif ($fanOut) {
                $variations = $this->queryVariationGenerator->generate($scopedBrief, $effectiveLimit);
            } else {
                $variations = [$this->discoveryGeo->appendTerritoryClause($scopedBrief, $scopedBrief->searchQuery())];
            }

            foreach (array_filter(array_map('strval', $variations)) as $query) {
                $searchPlan[] = [
                    'q' => $query,
                    'gl' => $geo['gl'] ?? null,
                    'location' => $geo['location'] ?? null,
                    'region' => $label !== '' ? $label : null,
                ];
                $queriesExecuted[] = $query;
            }
        }

        $queriesByCountry = [];
        foreach ($searchPlan as $entry) {
            $country = trim((string) ($entry['region'] ?? ''));
            if ($country === '') {
                $country = $this->discoveryGeo->primaryLabel($brief) ?: 'default';
            }
            $queriesByCountry[$country] = ($queriesByCountry[$country] ?? 0) + 1;
        }

        $queriesExecuted = array_values(array_unique($queriesExecuted));

        $serper = null;
        $otherSources = [];
        foreach ($enabledSources as $source) {
            if ($source instanceof SerperDiscoveryAdapter) {
                $serper = $source;
            } else {
                $otherSources[] = $source;
            }
        }

        if ($serper !== null && $searchPlan !== []) {
            $batch = $serper->searchMany($searchPlan, $brief, $ctx);
            $sourcesHitCount['serper'] = ($sourcesHitCount['serper'] ?? 0) + $batch->count();
            $hits = $hits->merge($batch);
        }

        // Freemium quota guard: Fylings/Hunter/Mono run once per market on the primary
        // query, not once per Serper fan-out variation (would burn monthly caps quickly).
        foreach ($briefsByRegion as $label => $scoped) {
            $scopedBrief = $scoped['brief'];
            $primaryQuery = $scopedBrief->searchQuery();
            if ($primaryQuery === '' && $queriesExecuted !== []) {
                $primaryQuery = (string) $queriesExecuted[0];
            }
            $primaryBrief = $primaryQuery !== ''
                ? $scopedBrief->withSearchQueryOverride($primaryQuery)
                : $scopedBrief;

            foreach ($otherSources as $source) {
                if ($this->pastDeadline()) {
                    break 2;
                }

                if (! $this->registryAppliesToPass($source, $brief)) {
                    continue;
                }

                $cacheKey = $source->key().'|'.mb_strtolower(trim($primaryBrief->searchQuery())).'|'.$effectiveLimit.'|'.mb_strtolower($this->discoveryGeo->primaryLabel($scopedBrief));
                if (isset($this->registryHitCache[$cacheKey])) {
                    $batch = $this->registryHitCache[$cacheKey];
                } else {
                    $passCtx = new SearchContext(
                        $ctx->organizationId,
                        $ctx->userId,
                        max(1, $effectiveLimit),
                        $ctx->intent,
                    );
                    $batch = $source->search($primaryBrief, $passCtx);
                    $registryCap = $this->gatherCap($effectiveLimit);
                    if ($batch->count() > $registryCap) {
                        $batch = $batch->take($registryCap)->values();
                    }
                    $this->registryHitCache[$cacheKey] = $batch;
                }

                if ($label !== '') {
                    $batch = $batch
                        ->map(fn (RawDiscoveryHit $hit): RawDiscoveryHit => $hit->withRegion($label))
                        ->values();
                }

                $key = $source->key();
                $sourcesHitCount[$key] = ($sourcesHitCount[$key] ?? 0) + $batch->count();
                $hits = $hits->merge($batch);
            }
        }

        $hits = $this->preferLinkedInHits($this->dedupeHits($hits), $brief);
        $this->rememberCollectedHits($hits);

        return [
            $hits,
            max(1, $sourcesChecked),
            [
                'queries_executed' => $queriesExecuted,
                'queries_by_country' => $queriesByCountry,
                'sources_hit_count' => $sourcesHitCount,
                'fan_out_strategy_used' => $fanOut || count($briefsByRegion) > 1,
                'candidates_extracted' => $hits->count(),
            ],
        ];
    }

    /**
     * Company registries hold no personal profiles, so they stay out of a people-only
     * search. In both-mode they must still run: starving them left run 159 with zero
     * company hits because the people half spent the whole clock.
     */
    private function registryAppliesToPass(DiscoverySourceInterface $source, IcpBrief $brief): bool
    {
        if ($source->key() !== 'hunter') {
            return true;
        }

        return ! $brief->isPeopleSearch() || $brief->isBothSearch();
    }

    /**
     * @param  array{label: string, gl: string, hunterCountry: string, aliases: list<string>, cities: array<string, string>}  $region
     * @return array<string, string>
     */
    private function regionSerperParams(IcpBrief $brief, array $region): array
    {
        if (! $this->discoveryGeo->shouldApplyRetrievalGeo($brief)) {
            return [];
        }

        return $this->discoveryGeo->serperParams($brief, $region);
    }

    /**
     * @param  Collection<int, RawDiscoveryHit>  $hits
     * @return Collection<int, RawDiscoveryHit>
     */
    private function dedupeHits(Collection $hits): Collection
    {
        $seen = [];

        return $hits->filter(function (RawDiscoveryHit $hit) use (&$seen): bool {
            $nameKey = mb_strtolower(trim($hit->name));
            $urlKey = mb_strtolower(trim((string) ($hit->url ?? '')));
            $dedupeKey = $urlKey !== '' ? $nameKey.'|'.$urlKey : $nameKey;

            if ($dedupeKey === '' || isset($seen[$dedupeKey])) {
                return false;
            }

            $seen[$dedupeKey] = true;

            return true;
        })->values();
    }

    /**
     * Prefer LinkedIn profile/company hits over bare registry domains.
     *
     * @param  Collection<int, RawDiscoveryHit>  $hits
     * @return Collection<int, RawDiscoveryHit>
     */
    private function preferLinkedInHits(Collection $hits, IcpBrief $brief): Collection
    {
        return $hits->sortByDesc(function (RawDiscoveryHit $hit) use ($brief): int {
            $url = mb_strtolower((string) ($hit->url ?? ''));
            $provider = mb_strtolower((string) ($hit->provider ?? ''));
            if ($brief->isPeopleSearch() && str_contains($url, 'linkedin.com/in/')) {
                return 100;
            }
            if ($brief->isCompanySearch() && str_contains($url, 'linkedin.com/company/')) {
                return 90;
            }
            if (str_contains($url, 'linkedin.com/')) {
                return 50;
            }
            if ($provider === 'hunter') {
                return 5;
            }

            return 20;
        })->values();
    }

    private function gatherCap(int $effectiveLimit, int $hitPool = 0): int
    {
        $effectiveLimit = max(1, $effectiveLimit);
        $base = $effectiveLimit <= 40
            ? min(80, max($effectiveLimit * 4, $effectiveLimit))
            : max($effectiveLimit, (int) ceil($effectiveLimit * 1.5));

        if ($hitPool > $base) {
            return min(80, max($base, $effectiveLimit * 3));
        }

        return $base;
    }

    private function gatherPriority(RawDiscoveryHit $hit, IcpBrief $brief): int
    {
        $url = mb_strtolower((string) $hit->url);
        $provider = mb_strtolower((string) ($hit->provider ?? ''));
        $score = 0;

        if ($this->hitHasGeoEvidence($hit)) {
            $score += 80;
        }
        if ($provider === 'hunter' && filled($hit->location)) {
            $score += 50;
        }
        if ($brief->isPeopleSearch() && str_contains($url, 'linkedin.com/in/')) {
            $score += 50;
        }
        if ($brief->isCompanySearch() && str_contains($url, 'linkedin.com/company/')) {
            $score += 50;
        }
        if (str_contains($url, 'linkedin.com/')) {
            $score += 20;
        }

        return $score;
    }

    private function hitHasGeoEvidence(RawDiscoveryHit $hit): bool
    {
        if (filled($hit->location)) {
            return true;
        }

        $haystack = trim($hit->name.' '.($hit->snippet ?? '').' '.($hit->url ?? '').' '.($hit->website ?? ''));

        return $this->discoveryGeo->inferLocationFromText($haystack) !== null;
    }

    /**
     * @param  Collection<int, RawDiscoveryHit>  $hits
     * @return Collection<int, RawDiscoveryHit>
     */
    private function mergeSeedHits(Collection $hits, IcpBrief $brief): Collection
    {
        $seed = $this->seedHitsForBrief($brief);
        if ($seed->isEmpty()) {
            return $hits;
        }

        $this->rememberCollectedHits($seed);

        return $this->dedupeHits($seed->merge($hits)->values());
    }

    /**
     * @return Collection<int, RawDiscoveryHit>
     */
    private function seedHitsForBrief(IcpBrief $brief): Collection
    {
        $seed = $this->seedHits ?? collect();
        if ($seed->isEmpty()) {
            return collect();
        }

        if ($brief->isPeopleSearch()) {
            return $seed->filter(
                fn (RawDiscoveryHit $hit): bool => str_contains(mb_strtolower((string) $hit->url), 'linkedin.com/in/')
            )->values();
        }

        if ($brief->isCompanySearch()) {
            return $seed->filter(
                fn (RawDiscoveryHit $hit): bool => ! str_contains(mb_strtolower((string) $hit->url), 'linkedin.com/in/')
            )->values();
        }

        return $seed->values();
    }

    /**
     * @param  Collection<int, RawDiscoveryHit>  $hits
     */
    private function rememberCollectedHits(Collection $hits): void
    {
        foreach ($hits as $hit) {
            $this->allCollectedHits[] = $this->snapshotHit($hit);
        }
    }

    /**
     * @return array<string, mixed>
     */
    private function snapshotHit(RawDiscoveryHit $hit): array
    {
        return [
            'name' => $hit->name,
            'source' => $hit->source,
            'provider' => $hit->provider,
            'website' => $hit->website,
            'location' => $hit->location,
            'sector' => $hit->sector,
            'snippet' => mb_substr((string) ($hit->snippet ?? ''), 0, 280),
            'url' => $hit->url,
            'externalId' => $hit->externalId,
            'region' => $hit->region,
        ];
    }

    /**
     * Leftover hits from this run become seed for the next backfill, so we stop
     * re-searching URLs we already have while the batch is still short.
     *
     * @param  array<string, true>  $seenLeadNames
     */
    private function absorbUnusedHitsAsSeed(array $seenLeadNames): void
    {
        $existing = $this->seedHits ?? collect();
        $extra = $this->hydrateHitSnapshots($this->unusedHitsForReuse([]), array_keys($seenLeadNames));
        if ($extra->isEmpty()) {
            return;
        }

        $this->seedHits = $this->dedupeHits($existing->merge($extra));
    }

    /**
     * @param  list<array<string, mixed>>  $snapshots
     * @param  list<string>  $excludeLeadNames
     * @return Collection<int, RawDiscoveryHit>
     */
    private function hydrateHitSnapshots(array $snapshots, array $excludeLeadNames = []): Collection
    {
        $blocked = [];
        foreach ($excludeLeadNames as $name) {
            $key = mb_strtolower(trim((string) $name));
            if ($key !== '') {
                $blocked[$key] = true;
            }
        }

        $hits = collect();
        foreach ($snapshots as $snap) {
            if (! is_array($snap)) {
                continue;
            }
            $name = trim((string) ($snap['name'] ?? ''));
            if ($name === '' || isset($blocked[mb_strtolower($name)])) {
                continue;
            }

            $hits->push(new RawDiscoveryHit(
                name: $name,
                source: (string) ($snap['source'] ?? 'web'),
                provider: (string) ($snap['provider'] ?? 'serper'),
                website: isset($snap['website']) ? (string) $snap['website'] : null,
                location: isset($snap['location']) ? (string) $snap['location'] : null,
                sector: isset($snap['sector']) ? (string) $snap['sector'] : null,
                snippet: isset($snap['snippet']) ? (string) $snap['snippet'] : null,
                url: isset($snap['url']) ? (string) $snap['url'] : null,
                externalId: isset($snap['externalId']) ? (string) $snap['externalId'] : null,
                region: isset($snap['region']) ? (string) $snap['region'] : null,
            ));
        }

        return $this->dedupeHits($hits);
    }

    /**
     * @param  list<array<string, mixed>>  $leadsPayload
     * @return list<array<string, mixed>>
     */
    private function unusedHitsForReuse(array $leadsPayload): array
    {
        $used = [];
        foreach ($leadsPayload as $lead) {
            $url = mb_strtolower(trim((string) ($lead['source_url'] ?? $lead['linkedin_url'] ?? $lead['website'] ?? '')));
            $name = self::leadKey((string) ($lead['name'] ?? ''));
            if ($url !== '') {
                $used['url:'.$url] = true;
            }
            if ($name !== '') {
                $used['name:'.$name] = true;
            }
        }

        $unused = [];
        $seen = [];
        foreach ($this->allCollectedHits as $snap) {
            $url = mb_strtolower(trim((string) ($snap['url'] ?? '')));
            $name = mb_strtolower(trim((string) ($snap['name'] ?? '')));
            $key = $url !== '' ? 'url:'.$url : 'name:'.$name;
            if ($key === 'url:' || $key === 'name:' || isset($seen[$key])) {
                continue;
            }
            $seen[$key] = true;
            if (isset($used['url:'.$url]) || isset($used['name:'.$name])) {
                continue;
            }
            $unused[] = $snap;
            if (count($unused) >= 40) {
                break;
            }
        }

        return $unused;
    }

    /**
     * @param  list<string>  $excludeLeadNames
     * @return Collection<int, RawDiscoveryHit>
     */
    private function loadUnusedHitsFromSession(?int $chatSessionId, int $currentRunId, array $excludeLeadNames): Collection
    {
        if ($chatSessionId === null || $chatSessionId < 1) {
            return collect();
        }

        $previous = DiscoveryRun::query()
            ->where('chat_session_id', $chatSessionId)
            ->where('status', 'completed')
            ->where('id', '<', $currentRunId)
            ->whereIn('intent', ['generate_leads', 'generate_more_leads'])
            ->latest('id')
            ->first();

        $rows = is_array($previous?->result_summary['unused_hits'] ?? null)
            ? $previous->result_summary['unused_hits']
            : [];
        if ($rows === []) {
            return collect();
        }

        $excluded = [];
        foreach ($excludeLeadNames as $name) {
            $key = mb_strtolower(trim((string) $name));
            if ($key !== '') {
                $excluded[$key] = true;
            }
        }

        return collect($rows)
            ->map(function ($row) use ($excluded): ?RawDiscoveryHit {
                if (! is_array($row)) {
                    return null;
                }
                $name = trim((string) ($row['name'] ?? ''));
                if ($name === '' || isset($excluded[mb_strtolower($name)])) {
                    return null;
                }

                return new RawDiscoveryHit(
                    name: $name,
                    source: (string) ($row['source'] ?? 'cache'),
                    provider: (string) ($row['provider'] ?? 'unused_cache'),
                    website: isset($row['website']) ? (string) $row['website'] : null,
                    location: isset($row['location']) ? (string) $row['location'] : null,
                    sector: isset($row['sector']) ? (string) $row['sector'] : null,
                    snippet: isset($row['snippet']) ? (string) $row['snippet'] : null,
                    url: isset($row['url']) ? (string) $row['url'] : null,
                    externalId: isset($row['externalId']) ? (string) $row['externalId'] : null,
                );
            })
            ->filter()
            ->values();
    }
}
