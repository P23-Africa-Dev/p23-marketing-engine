<?php

namespace App\Services\Discovery;

use App\Models\Company;
use App\Models\DiscoveryRun;
use App\Models\IcpProfile;
use App\Models\Lead;
use App\Models\LeadSignal;
use App\Models\Organization;
use App\Models\User;
use App\Services\CompanyCache\CompanyCacheService;
use App\Services\Discovery\Contracts\DiscoverySourceInterface;
use App\Services\Discovery\DTO\IcpBrief;
use App\Services\Discovery\DTO\RawDiscoveryHit;
use App\Services\Discovery\DTO\SearchContext;
use App\Services\Enrichment\LeadProfileEnrichmentService;
use App\Services\Enrichment\PersonHeadlineResolver;
use App\Services\Enrichment\ProfileUrlValidator;
use App\Services\Extraction\ExtractionService;
use App\Services\IcpFiltering\IcpFilterService;
use App\Services\Scoring\ScoringService;
use Illuminate\Support\Collection;

class DiscoveryOrchestrator
{
    use Concerns\CollectsDiscoveryHits, Concerns\GatesDiscoveryCandidates, Concerns\ReportsDiscoveryProgress, Concerns\ShapesDiscoveryLeads;

    public const MAX_LEAD_LIMIT = 150;

    public const QUALITY_STRICT = 'strict';

    public const QUALITY_BALANCED = 'balanced';

    public const QUALITY_VOLUME = 'volume';

    public const MAX_BACKFILL_PASSES = 3;

    /** Leads below this evidence score are never shown, even to fill a short batch. */
    public const MIN_SHOWN_SCORE = 40;

    /** Soft target for returning a first batch (seconds). */
    public const FIRST_BATCH_SOFT_SECONDS = 90;

    /** Stop discovering and complete with whatever we have (seconds). */
    public const HARD_DEADLINE_SECONDS = 150;

    /** Extended hard stop when filling more than a first page. */
    public const HARD_DEADLINE_CONTINUATION_SECONDS = 300;

    /** First page size shown while the same job keeps filling. */
    public const FIRST_PAGE_SIZE = 20;

    private string $qualityThreshold = self::QUALITY_STRICT;

    private float $deadlineAt = 0.0;

    private float $startedAt = 0.0;

    /** @var array<string, float> Seconds spent per pipeline stage (server-side diagnostics). */
    private array $timings = [];

    private bool $deferContactEnrichment = true;

    private int $requestedLeadLimit = 20;

    /** @var list<string> */
    private array $selectedCountryLabels = [];

    private bool $firstPagePublished = false;

    /** @var array<string, Collection<int, RawDiscoveryHit>> */
    private array $registryHitCache = [];

    /** @var array<string, int> */
    private array $gateStats = [
        'dropped_creatability' => 0,
        'dropped_hard_gate' => 0,
        'kept_advisory_profile' => 0,
        'gather_junk_title' => 0,
        'gather_invalid_name' => 0,
        'gather_empty_extract' => 0,
        'gather_creatability' => 0,
        'gather_time_cut' => 0,
        'unknown_geo_kept' => 0,
        'wrong_country_dropped' => 0,
        'dropped_unverified_country' => 0,
        'dropped_icp_exclusion' => 0,
    ];

    /** Compact raw hits from this run, used to persist leftover URLs for Generate more. */
    private array $allCollectedHits = [];

    /** @var Collection<int, RawDiscoveryHit>|null */
    private ?Collection $seedHits = null;

    /** @param  list<DiscoverySourceInterface>  $sources */
    public function __construct(
        private readonly array $sources,
        private readonly CompanyCacheService $cache,
        private readonly ExtractionService $extraction,
        private readonly ScoringService $scoring,
        private readonly QueryIntentService $queryIntent,
        private readonly PersonNameValidator $personNameValidator,
        private readonly CompanyNameValidator $companyNameValidator,
        private readonly FactualListSynthesizer $factualListSynthesizer,
        private readonly LeadProfileEnrichmentService $enrichment,
        private readonly QueryVariationGenerator $queryVariationGenerator,
        private readonly ProfileUrlValidator $profileUrlValidator,
        private readonly LeadQueryNormalizer $leadQueryNormalizer,
        private readonly IcpFilterService $icpFilter = new IcpFilterService,
        private readonly DiscoveryGeo $discoveryGeo = new DiscoveryGeo,
        private readonly DiscoveryProviderHealth $providerHealth = new DiscoveryProviderHealth,
    ) {}

    public function setQualityThreshold(string $threshold): self
    {
        if (in_array($threshold, [self::QUALITY_STRICT, self::QUALITY_BALANCED, self::QUALITY_VOLUME], true)) {
            $this->qualityThreshold = $threshold;
        }

        return $this;
    }

    /**
     * @param  list<string>  $excludeLeadNames  Names already shown (generate-more).
     * @param  string|null  $searchQueryOverride  When set (ICP Search Brief), Serper uses this while
     *                                            `$query` stays the user's ask for hasUserQuery / hard-gate mode.
     * @param  string|null  $entityMode  Explicit UI choice (both|companies|people). A locked choice is never switched by rescue passes.
     * @return array{run: DiscoveryRun, leads: list<array<string, mixed>>, companies: Collection}
     */
    public function run(
        Organization $organization,
        IcpProfile $icp,
        ?User $user = null,
        string $query = '',
        string $intent = 'generate_leads',
        ?int $chatSessionId = null,
        int $limit = 20,
        ?DiscoveryRun $existingRun = null,
        array $excludeLeadNames = [],
        bool $deferContactEnrichment = true,
        ?string $searchQueryOverride = null,
        array $seedHitSnapshots = [],
        ?string $entityMode = null,
    ): array {
        $briefSeed = IcpBrief::fromIcpProfile($icp, $query, $entityMode)->forCompanySearch();
        if ($searchQueryOverride !== null && trim($searchQueryOverride) !== '') {
            $briefSeed = $briefSeed->withSearchQueryOverride(trim($searchQueryOverride));
        }
        $storedQuery = $briefSeed->searchQuery();

        $run = $existingRun ?? DiscoveryRun::query()->create([
            'organization_id' => $organization->id,
            'user_id' => $user?->id,
            'icp_profile_id' => $icp->id,
            'chat_session_id' => $chatSessionId,
            'status' => 'running',
            'query' => $storedQuery,
            'intent' => $intent,
            'stages' => ['analyzing_brief'],
            'started_at' => now(),
        ]);

        if ($existingRun) {
            $run->update([
                'status' => 'running',
                'query' => $storedQuery,
                'intent' => $intent,
                'stages' => ['analyzing_brief'],
                'started_at' => now(),
            ]);
        }

        try {
            $this->startedAt = microtime(true);
            $this->timings = [];
            $brief = $briefSeed;
            $hasUserQuery = $brief->hasUserQuery();
            $effectiveLimit = min(self::MAX_LEAD_LIMIT, max(1, $limit > 0 ? $limit : $brief->requestedLimit));
            $this->requestedLeadLimit = $effectiveLimit;
            $this->selectedCountryLabels = $this->discoveryGeo->selectedCountryLabels($brief);
            $this->firstPagePublished = false;
            $hardSeconds = $effectiveLimit > self::FIRST_PAGE_SIZE
                ? self::HARD_DEADLINE_CONTINUATION_SECONDS
                : self::HARD_DEADLINE_SECONDS;
            $this->deadlineAt = $this->startedAt + $hardSeconds;
            $this->deferContactEnrichment = $deferContactEnrichment;
            $this->registryHitCache = [];
            $this->allCollectedHits = [];
            $this->seedHits = collect();
            $this->gateStats = [
                'dropped_creatability' => 0,
                'dropped_hard_gate' => 0,
                'kept_advisory_profile' => 0,
                'gather_junk_title' => 0,
                'gather_invalid_name' => 0,
                'gather_empty_extract' => 0,
                'gather_creatability' => 0,
                'gather_time_cut' => 0,
                'unknown_geo_kept' => 0,
                'wrong_country_dropped' => 0,
                'dropped_unverified_country' => 0,
                'dropped_icp_exclusion' => 0,
            ];
            $this->providerHealth->reset();
            // Contacts are found after the leads are shown (EnrichLeadContactsJob), so the search
            // clock is spent finding better leads, not crawling websites one lead at a time.
            $this->enrichment->setDeferContactWaterfall(
                $deferContactEnrichment || (bool) config('services.contact_finder.async', true),
            );
            if ($seedHitSnapshots !== []) {
                $this->seedHits = $this->hydrateHitSnapshots($seedHitSnapshots, $excludeLeadNames);
            } elseif (in_array($intent, ['generate_more_leads'], true)) {
                $this->seedHits = $this->loadUnusedHitsFromSession($chatSessionId, $run->id, $excludeLeadNames);
            }

            $this->qualityThreshold = $this->resolveQualityThreshold($effectiveLimit);
            $ctx = new SearchContext($organization->id, $user?->id, $effectiveLimit, $intent);

            $this->updateProgress($run, 1, 0, 0);

            $this->appendStage($run, 'searching_sources');
            $this->enrichment->resetBudget();
            $this->profileUrlValidator->resetBudget();

            $leadsPayload = [];
            $companies = collect();
            $candidatesFound = 0;
            $allQueriesExecuted = [];
            $allSourcesHitCount = [];
            $allQueriesByCountry = [];
            $fanOutUsed = false;
            $sourcesChecked = 0;
            $backfillPasses = 0;
            $seenLeadNames = [];
            foreach ($excludeLeadNames as $excluded) {
                $key = self::leadKey((string) $excluded);
                if ($key !== '') {
                    $seenLeadNames[$key] = true;
                }
            }

            $minUsableBatch = max(1, (int) ceil($effectiveLimit / 4));
            $softCompletedEarly = false;

            $targetPasses = [];
            if ($brief->isBothSearch() && in_array($intent, ['generate_leads', 'generate_more_leads'], true)) {
                // People first so LinkedIn contacts land before Hunter fills company slots.
                $peopleLimit = max(1, (int) ceil($effectiveLimit * 0.5));
                $companyLimit = max(0, $effectiveLimit - $peopleLimit);
                if ($companyLimit < 1 && $effectiveLimit >= 2) {
                    $companyLimit = 1;
                    $peopleLimit = $effectiveLimit - 1;
                }
                $targetPasses = [
                    [
                        'stage' => 'people_pass',
                        'brief' => $brief->withTarget(QueryIntentService::TARGET_PEOPLE),
                        'limit' => $peopleLimit,
                    ],
                ];
                if ($companyLimit >= 1) {
                    $targetPasses[] = [
                        'stage' => 'company_pass',
                        'brief' => $brief->withTarget(QueryIntentService::TARGET_COMPANIES),
                        'limit' => $companyLimit,
                    ];
                }
            } else {
                $targetPasses = [
                    [
                        'stage' => null,
                        'brief' => $brief,
                        'limit' => $effectiveLimit,
                    ],
                ];
            }

            $peoplePassCompleted = ! $brief->isBothSearch();

            foreach ($targetPasses as $passIndex => $targetPass) {
                if ($this->pastDeadline() || $this->strongLeadCount($leadsPayload) >= $effectiveLimit) {
                    break;
                }

                /** @var IcpBrief $passBrief */
                $passBrief = $targetPass['brief'];
                $passLimit = (int) $targetPass['limit'];
                if (count($targetPasses) > 1 && $passIndex === count($targetPasses) - 1) {
                    // An earlier pass may have found nothing (the people pass is web-only, so it
                    // returns zero when web search is down). Hand its unused quota to this pass
                    // instead of returning half of what the user asked for.
                    $passLimit = max($passLimit, $effectiveLimit - $this->strongLeadCount($leadsPayload));
                }
                $isAuthoritativePass = $passBrief->isAuthoritativePeopleQuery();
                $isPeoplePass = ($targetPass['stage'] ?? null) === 'people_pass'
                    || ($passBrief->isPeopleSearch() && ! $brief->isBothSearch());

                if (is_string($targetPass['stage'] ?? null) && $targetPass['stage'] !== '') {
                    $this->appendStage($run, (string) $targetPass['stage']);
                }

                $passStartCount = count($leadsPayload);
                $multiTarget = count($targetPasses) > 1;
                $passMinUsable = $multiTarget
                    ? max(1, (int) ceil($passLimit / 4))
                    : $minUsableBatch;

                for ($pass = 0; $pass <= self::MAX_BACKFILL_PASSES; $pass++) {
                    if ($this->pastDeadline()) {
                        $softCompletedEarly = true;
                        break;
                    }

                    // Only strong matches (>= quality bar) count toward the quota, so a batch padded
                    // with partial matches keeps searching; the final sort + slice keeps the best.
                    $passYield = $this->strongLeadCount($leadsPayload, $passStartCount);
                    $remaining = min(
                        $passLimit - $passYield,
                        $effectiveLimit - $this->strongLeadCount($leadsPayload),
                    );
                    if ($remaining <= 0) {
                        break;
                    }

                    $isBackfill = $pass > 0;
                    if ($isBackfill) {
                        // Keep backfilling while under the requested limit until the hard deadline.
                        // Soft deadline alone must not stop when yield is still below what the user asked for.
                        if ($passYield >= $passLimit) {
                            break;
                        }

                        if ($isPeoplePass && $this->providerHealth->isWebSearchDown()) {
                            // People retrieval has no database fallback; retrying a dead
                            // provider only burns the clock the company pass needs.
                            break;
                        }

                        $this->qualityThreshold = self::QUALITY_VOLUME;
                        $this->appendStage($run, 'backfill_pass_'.$pass);
                        $backfillPasses++;

                        $backfillQueries = $this->queryVariationGenerator->generateBackfill(
                            $passBrief,
                            $passLimit,
                            $allQueriesExecuted,
                        );

                        if ($backfillQueries === []) {
                            break;
                        }

                        [$hits, $sourcesChecked, $fanOutMeta] = $this->collectHits(
                            $passBrief,
                            $ctx,
                            $passLimit,
                            $backfillQueries,
                        );
                    } else {
                        $firstPassQueries = null;
                        // LinkedIn-first shortcut only for small people batches (chat default),
                        // not company searches or high-capacity fan-out / backfill paths.
                        if (
                            in_array($intent, ['generate_leads', 'generate_more_leads'], true)
                            && $passBrief->isPeopleSearch()
                            && ! $passBrief->isAuthoritativePeopleQuery()
                            && $passLimit <= QueryIntentService::DEFAULT_LEAD_LIMIT
                        ) {
                            $firstPassQueries = $this->leadQueryNormalizer->firstBatchPeopleQueries($passBrief);
                        } elseif (
                            in_array($intent, ['generate_leads', 'generate_more_leads'], true)
                            && $passBrief->isCompanySearch()
                            && ! $passBrief->isAuthoritativePeopleQuery()
                            && $passLimit <= QueryIntentService::DEFAULT_LEAD_LIMIT
                        ) {
                            $firstPassQueries = $this->leadQueryNormalizer->firstBatchCompanyQueries($passBrief);
                        }

                        $reuseOnly = $intent === 'generate_more_leads'
                            && $this->seedHitsForBrief($passBrief)->count() >= $remaining;

                        if ($reuseOnly) {
                            $hits = collect();
                            $fanOutMeta = [
                                'queries_executed' => [],
                                'sources_hit_count' => [
                                    'unused_cache' => $this->seedHitsForBrief($passBrief)->count(),
                                ],
                                'fan_out_strategy_used' => false,
                            ];
                        } else {
                            [$hits, $sourcesChecked, $fanOutMeta] = $this->collectHits(
                                $passBrief,
                                $ctx,
                                $passLimit,
                                $firstPassQueries !== [] ? $firstPassQueries : null,
                            );
                        }
                    }

                    $hits = $this->mergeSeedHits($hits, $passBrief);

                    $allQueriesExecuted = array_values(array_unique(array_merge(
                        $allQueriesExecuted,
                        $fanOutMeta['queries_executed'] ?? [],
                    )));
                    foreach ($fanOutMeta['sources_hit_count'] ?? [] as $key => $count) {
                        $allSourcesHitCount[$key] = ($allSourcesHitCount[$key] ?? 0) + (int) $count;
                    }
                    foreach ($fanOutMeta['queries_by_country'] ?? [] as $country => $count) {
                        $allQueriesByCountry[$country] = ($allQueriesByCountry[$country] ?? 0) + (int) $count;
                    }
                    $fanOutUsed = $fanOutUsed || (bool) ($fanOutMeta['fan_out_strategy_used'] ?? false);

                    $this->updateProgress($run, 2, $sourcesChecked, $candidatesFound);
                    if (! $isBackfill) {
                        $this->appendStage($run, 'extracting');
                    }

                    if ($this->pastDeadline()) {
                        $softCompletedEarly = true;
                        break;
                    }

                    if ($isAuthoritativePass && ! $isBackfill) {
                        [$passLeads, $passCompanies, $passFound] = $this->processAuthoritativePeopleQuery(
                            $organization,
                            $icp,
                            $passBrief,
                            $hits,
                            $intent,
                            $hasUserQuery,
                            $remaining,
                            $sourcesChecked,
                            $run,
                            $seenLeadNames,
                        );
                    } else {
                        [$passLeads, $passCompanies, $passFound] = $this->processStandardQuery(
                            $organization,
                            $icp,
                            $passBrief,
                            $hits,
                            $intent,
                            $hasUserQuery,
                            $remaining,
                            $sourcesChecked,
                            $run,
                            $seenLeadNames,
                        );
                    }

                    foreach ($passLeads as $lead) {
                        $nameKey = self::leadKey((string) ($lead['name'] ?? ''));
                        if ($nameKey !== '') {
                            $seenLeadNames[$nameKey] = true;
                        }
                        $leadsPayload[] = $lead;
                    }
                    $companies = $companies->merge($passCompanies);
                    $candidatesFound += $passFound;
                    $this->absorbUnusedHitsAsSeed($seenLeadNames);
                    $this->publishPartialProgress($run, $leadsPayload, $effectiveLimit);

                    $passYield = $this->strongLeadCount($leadsPayload, $passStartCount);
                    if ($passYield >= $passLimit || $this->strongLeadCount($leadsPayload) >= $effectiveLimit) {
                        break;
                    }

                    // Soft-complete a pass only with usable yield past soft deadline.
                    // Never abort while under half of the requested quota (keep backfilling).
                    // Never abort the whole both-mode run before people_pass has finished at least one cycle.
                    if ($this->shouldSoftCompletePass($passYield, $passMinUsable, count($leadsPayload), $effectiveLimit)) {
                        if ($brief->isBothSearch() && ! $peoplePassCompleted && ! $isPeoplePass) {
                            // Still need to give people_pass a turn — skip further company backfill only.
                            break;
                        }
                        $softCompletedEarly = true;
                        break;
                    }
                }

                if ($isPeoplePass) {
                    $peoplePassCompleted = true;
                }
            }

            // People searches that still yield nothing → company rescue (skip if out of time).
            if (
                $leadsPayload === []
                && $brief->isPeopleSearch()
                && ! $brief->targetLocked
                && in_array($intent, ['generate_leads', 'generate_more_leads'], true)
                && ! $this->pastSoftDeadline()
            ) {
                $this->appendStage($run, 'company_rescue_pass');
                $this->qualityThreshold = self::QUALITY_VOLUME;
                $companyBrief = $brief->withTarget(QueryIntentService::TARGET_COMPANIES);
                $rescueQueries = $this->queryVariationGenerator->generateBackfill(
                    $companyBrief,
                    $effectiveLimit,
                    $allQueriesExecuted,
                );
                if ($rescueQueries === []) {
                    $rescueQueries = $this->queryVariationGenerator->generate($companyBrief, $effectiveLimit);
                }

                if ($rescueQueries !== []) {
                    [$hits, $sourcesChecked, $fanOutMeta] = $this->collectHits(
                        $companyBrief,
                        $ctx,
                        $effectiveLimit,
                        $rescueQueries,
                    );
                    $allQueriesExecuted = array_values(array_unique(array_merge(
                        $allQueriesExecuted,
                        $fanOutMeta['queries_executed'] ?? [],
                    )));
                    foreach ($fanOutMeta['sources_hit_count'] ?? [] as $key => $count) {
                        $allSourcesHitCount[$key] = ($allSourcesHitCount[$key] ?? 0) + (int) $count;
                    }
                    foreach ($fanOutMeta['queries_by_country'] ?? [] as $country => $count) {
                        $allQueriesByCountry[$country] = ($allQueriesByCountry[$country] ?? 0) + (int) $count;
                    }
                    $fanOutUsed = true;

                    [$passLeads, $passCompanies, $passFound] = $this->processStandardQuery(
                        $organization,
                        $icp,
                        $companyBrief,
                        $hits,
                        $intent,
                        $hasUserQuery,
                        $effectiveLimit,
                        $sourcesChecked,
                        $run,
                        $seenLeadNames,
                    );

                    foreach ($passLeads as $lead) {
                        $nameKey = self::leadKey((string) ($lead['name'] ?? ''));
                        if ($nameKey !== '') {
                            $seenLeadNames[$nameKey] = true;
                        }
                        $leadsPayload[] = $lead;
                    }
                    $companies = $companies->merge($passCompanies);
                    $candidatesFound += $passFound;
                    $this->publishPartialProgress($run, $leadsPayload, $effectiveLimit);
                }
            }

            // Company searches that still yield nothing → people rescue (symmetric, empty-only).
            if (
                $leadsPayload === []
                && $brief->isCompanySearch()
                && ! $brief->targetLocked
                && in_array($intent, ['generate_leads', 'generate_more_leads'], true)
                && ! $this->pastSoftDeadline()
            ) {
                $this->appendStage($run, 'people_rescue_pass');
                $this->qualityThreshold = self::QUALITY_VOLUME;
                $peopleBrief = $brief->withTarget(QueryIntentService::TARGET_PEOPLE);
                $rescueQueries = $this->queryVariationGenerator->generateBackfill(
                    $peopleBrief,
                    $effectiveLimit,
                    $allQueriesExecuted,
                );
                if ($rescueQueries === []) {
                    $rescueQueries = $this->queryVariationGenerator->generate($peopleBrief, $effectiveLimit);
                }

                if ($rescueQueries !== []) {
                    [$hits, $sourcesChecked, $fanOutMeta] = $this->collectHits(
                        $peopleBrief,
                        $ctx,
                        $effectiveLimit,
                        $rescueQueries,
                    );
                    $allQueriesExecuted = array_values(array_unique(array_merge(
                        $allQueriesExecuted,
                        $fanOutMeta['queries_executed'] ?? [],
                    )));
                    foreach ($fanOutMeta['sources_hit_count'] ?? [] as $key => $count) {
                        $allSourcesHitCount[$key] = ($allSourcesHitCount[$key] ?? 0) + (int) $count;
                    }
                    foreach ($fanOutMeta['queries_by_country'] ?? [] as $country => $count) {
                        $allQueriesByCountry[$country] = ($allQueriesByCountry[$country] ?? 0) + (int) $count;
                    }
                    $fanOutUsed = true;

                    [$passLeads, $passCompanies, $passFound] = $this->processStandardQuery(
                        $organization,
                        $icp,
                        $peopleBrief,
                        $hits,
                        $intent,
                        $hasUserQuery,
                        $effectiveLimit,
                        $sourcesChecked,
                        $run,
                        $seenLeadNames,
                    );

                    foreach ($passLeads as $lead) {
                        $nameKey = self::leadKey((string) ($lead['name'] ?? ''));
                        if ($nameKey !== '') {
                            $seenLeadNames[$nameKey] = true;
                        }
                        $leadsPayload[] = $lead;
                    }
                    $companies = $companies->merge($passCompanies);
                    $candidatesFound += $passFound;
                    $this->publishPartialProgress($run, $leadsPayload, $effectiveLimit);
                }
            }

            $createdLeadIds = array_values(array_filter(array_map(
                static fn (array $lead): int => (int) ($lead['id'] ?? 0),
                $leadsPayload,
            )));
            // A 29% "partial match" padding a short ICP batch costs the user's trust more than a
            // shorter list. Typed searches are exempt: there the user asked for exactly these results.
            if (! $brief->hasUserQuery()) {
                $leadsPayload = array_values(array_filter(
                    $leadsPayload,
                    static fn (array $lead): bool => (float) ($lead['score'] ?? 0) >= self::MIN_SHOWN_SCORE,
                ));
            }
            $leadsPayload = $this->dedupeLeads($leadsPayload);
            $leadsPayload = $this->sortLeadsPayload($this->applyAdvisoryCap($leadsPayload, $effectiveLimit));
            if ($brief->isBothSearch()) {
                $leadsPayload = $this->interleaveEntityTypes($leadsPayload);
            }
            $leadsPayload = array_slice($leadsPayload, 0, $effectiveLimit);
            $this->discardTrimmedDraftLeads($organization, $createdLeadIds, $leadsPayload);
            $unusedHits = $this->unusedHitsForReuse($leadsPayload);

            $this->appendStage($run, 'compiling_results');
            $this->updateProgress($run, 4, $sourcesChecked, $candidatesFound);

            $icp->lead_count = Lead::query()
                ->where('organization_id', $organization->id)
                ->where('icp_profile_id', $icp->id)
                ->count();
            $icp->save();

            $run->update([
                'status' => 'completed',
                'error' => null,
                'result_summary' => array_merge(
                    is_array($run->result_summary) ? $run->result_summary : [],
                    [
                        'lead_count' => count($leadsPayload),
                        'requested_lead_count' => $effectiveLimit,
                        'leads_by_country' => $this->leadsByCountry($leadsPayload),
                        'queries_by_country' => $allQueriesByCountry,
                        'searching_countries' => $this->selectedCountryLabels,
                        'sources_enabled' => collect($this->sources)->filter->isEnabled()->map->key()->values()->all(),
                        'queries_executed' => $allQueriesExecuted,
                        'sources_hit_count' => $allSourcesHitCount,
                        'candidates_extracted' => array_sum($allSourcesHitCount),
                        'candidates_passed_gates' => $candidatesFound,
                        'dropped_creatability' => $this->gateStats['dropped_creatability'],
                        'dropped_hard_gate' => $this->gateStats['dropped_hard_gate'],
                        'kept_advisory_profile' => $this->gateStats['kept_advisory_profile'],
                        'unknown_geo_kept' => $this->gateStats['unknown_geo_kept'],
                        'wrong_country_dropped' => $this->gateStats['wrong_country_dropped'],
                        'dropped_unverified_country' => $this->gateStats['dropped_unverified_country'],
                        'provider_failures' => $this->providerHealth->snapshot(),
                        'retrieval_degraded' => $this->providerHealth->isWebSearchDown(),
                        'retrieval_degraded_reason' => $this->providerHealth->webSearchReason(),
                        'gather_junk_title' => $this->gateStats['gather_junk_title'],
                        'gather_invalid_name' => $this->gateStats['gather_invalid_name'],
                        'gather_empty_extract' => $this->gateStats['gather_empty_extract'],
                        'gather_creatability' => $this->gateStats['gather_creatability'],
                        'gather_time_cut' => $this->gateStats['gather_time_cut'],
                        'gate_stats' => $this->gateStats,
                        'unused_hits' => $unusedHits,
                        'unused_hit_urls' => array_values(array_filter(array_map(
                            static fn (array $hit): string => trim((string) ($hit['url'] ?? '')),
                            $unusedHits,
                        ))),
                        'serper_geo' => $this->discoveryGeo->shouldApplyRetrievalGeo($brief)
                            ? $this->discoveryGeo->serperParams($brief)
                            : [],
                        'fan_out_strategy_used' => $fanOutUsed,
                        'quality_threshold' => $this->qualityThreshold,
                        'backfill_passes' => $backfillPasses,
                        'soft_completed_early' => $softCompletedEarly,
                        'elapsed_seconds' => round(microtime(true) - $this->startedAt, 1),
                        'timings' => $this->timings,
                        'contact_enrichment_deferred' => $this->deferContactEnrichment,
                    ]
                ),
                'finished_at' => now(),
            ]);

            $this->dispatchLocationResolveJobs($leadsPayload, $brief);

            return ['run' => $run->fresh(), 'leads' => $leadsPayload, 'companies' => $companies];
        } catch (\Throwable $e) {
            $run->update([
                'status' => 'failed',
                'error' => $e->getMessage(),
                'finished_at' => now(),
            ]);
            throw $e;
        } finally {
            $this->enrichment->setDeferContactWaterfall(false);
        }
    }

    private function pastDeadline(): bool
    {
        return $this->deadlineAt > 0 && microtime(true) >= $this->deadlineAt;
    }

    private function pastSoftDeadline(): bool
    {
        return $this->startedAt > 0 && (microtime(true) - $this->startedAt) >= self::FIRST_BATCH_SOFT_SECONDS;
    }

    private function remainingSeconds(): float
    {
        if ($this->deadlineAt <= 0) {
            return 999;
        }

        return max(0, $this->deadlineAt - microtime(true));
    }

    /**
     * Soft-complete only when we already have at least half the requested quota.
     * Under-quota runs keep backfilling until the hard deadline.
     */
    private function shouldSoftCompletePass(
        int $passYield,
        int $passMinUsable,
        int $leadCount,
        int $effectiveLimit,
    ): bool {
        $halfQuota = (int) ceil($effectiveLimit / 2);

        return $passYield >= $passMinUsable
            && $leadCount >= $halfQuota
            && $this->pastSoftDeadline()
            && $this->remainingSeconds() < 25;
    }

    private function shouldUseFanOut(int $limit): bool
    {
        return $limit >= QueryVariationGenerator::FAN_OUT_THRESHOLD;
    }

    private function resolveQualityThreshold(int $effectiveLimit): string
    {
        if ($effectiveLimit >= 50) {
            return self::QUALITY_VOLUME;
        }

        if ($effectiveLimit >= 12) {
            return self::QUALITY_BALANCED;
        }

        return self::QUALITY_STRICT;
    }

    public function enabledSources(): array
    {
        return collect($this->sources)
            ->map(fn (DiscoverySourceInterface $s) => [
                'key' => $s->key(),
                'enabled' => $s->isEnabled(),
            ])
            ->values()
            ->all();
    }

    /**
     * @param  Collection<int, RawDiscoveryHit>  $hits
     * @param  array<string, true>  $seenLeadNames
     * @return array{0: list<array<string, mixed>>, 1: Collection, 2: int}
     */
    private function processAuthoritativePeopleQuery(
        Organization $organization,
        IcpProfile $icp,
        IcpBrief $brief,
        Collection $hits,
        string $intent,
        bool $hasUserQuery,
        int $effectiveLimit,
        int $sourcesChecked,
        DiscoveryRun $run,
        array $seenLeadNames = [],
    ): array {
        $candidates = [];
        $seenNames = $seenLeadNames;

        /** @var RawDiscoveryHit $hit */
        foreach ($hits->unique(fn (RawDiscoveryHit $h) => mb_strtolower($h->name.($h->url ?? ''))) as $hit) {
            $extractions = $this->extraction->extractMany($hit, $brief, $organization);

            foreach ($extractions as $extracted) {
                $displayName = trim((string) ($extracted['person_name'] ?? $extracted['name'] ?? ''));
                $nameKey = self::leadKey($displayName);

                if ($displayName === '' || mb_strtolower($displayName) === mb_strtolower($brief->name)) {
                    continue;
                }

                if (isset($seenNames[$nameKey])) {
                    continue;
                }

                if (! $this->personNameValidator->isValidPersonName($displayName, $extracted)) {
                    continue;
                }

                $seenNames[$nameKey] = true;
                $candidates[] = ['hit' => $hit, 'extracted' => $extracted];
            }
        }

        $candidates = $this->factualListSynthesizer->synthesize($organization, $brief, $candidates, $effectiveLimit);

        return $this->finalizeCandidates(
            $organization,
            $icp,
            $brief,
            $candidates,
            $intent,
            $hasUserQuery,
            $effectiveLimit,
            $sourcesChecked,
            $run,
            true,
        );
    }

    /**
     * @param  Collection<int, RawDiscoveryHit>  $hits
     * @param  array<string, true>  $seenLeadNames
     * @return array{0: list<array<string, mixed>>, 1: Collection, 2: int}
     */
    private function processStandardQuery(
        Organization $organization,
        IcpProfile $icp,
        IcpBrief $brief,
        Collection $hits,
        string $intent,
        bool $hasUserQuery,
        int $effectiveLimit,
        int $sourcesChecked,
        DiscoveryRun $run,
        array $seenLeadNames = [],
    ): array {
        $candidates = [];
        $seenNames = $seenLeadNames;

        $orderedHits = $hits
            ->unique(fn (RawDiscoveryHit $h) => mb_strtolower($h->name.'|'.(string) $h->url))
            ->sortByDesc(fn (RawDiscoveryHit $h): int => $this->gatherPriority($h, $brief))
            ->values();
        $gatherCap = $this->gatherCap($effectiveLimit, $orderedHits->count());

        // Cheap gates first, then one batched extraction for everything that survives.
        // Extracting hit by hit was what capped a run at roughly 19 candidates.
        $eligibleHits = [];

        /** @var RawDiscoveryHit $hit */
        foreach ($orderedHits as $hit) {
            if (count($eligibleHits) >= $gatherCap) {
                break;
            }
            if ($this->pastDeadline() || $this->remainingSeconds() < 20) {
                $this->gateStats['gather_time_cut']++;
                break;
            }

            // Gate junk titles before expensive GLM extract/score.
            $urlLower = mb_strtolower((string) $hit->url);
            if ($this->isNonEntityLeadUrl($urlLower)) {
                $this->gateStats['gather_junk_title']++;

                continue;
            }

            if (
                $this->queryIntent->looksLikeContentOrGenericPhrase($hit->name)
                && ! str_contains($urlLower, 'linkedin.com/in/')
                && ! str_contains($urlLower, 'linkedin.com/company/')
            ) {
                $this->gateStats['gather_junk_title']++;

                continue;
            }

            if ($brief->isPeopleSearch()) {
                $normalizedHit = $this->personNameValidator->normalizePersonName($hit->name);
                $probeName = $normalizedHit !== '' ? $normalizedHit : $hit->name;
                $isLinkedInProfile = str_contains(mb_strtolower((string) $hit->url), 'linkedin.com/in/');
                if (
                    ! $isLinkedInProfile
                    && ! $this->personNameValidator->isValidPersonName($probeName, [
                        'linkedin_url' => $hit->url,
                        'title' => $hit->snippet,
                        'company' => $hit->website,
                    ])
                    && ! $this->companyNameValidator->isValidCompanyName($hit->name, [])
                ) {
                    $this->gateStats['gather_invalid_name']++;

                    continue;
                }
            } elseif (! $this->companyNameValidator->isValidCompanyName($hit->name, [
                'website' => $hit->website,
                'url' => $hit->url,
            ])) {
                $this->gateStats['gather_invalid_name']++;

                continue;
            }

            $eligibleHits[] = $hit;
        }

        $extractionsByHit = $this->timed('extract', fn (): array => $this->extraction->extractManyBatch($eligibleHits, $brief, $organization));

        foreach ($eligibleHits as $hitIndex => $hit) {
            if (count($candidates) >= $gatherCap) {
                break;
            }

            foreach ($extractionsByHit[$hitIndex] ?? [] as $extracted) {
                $displayName = trim((string) ($extracted['person_name'] ?? $extracted['name'] ?? $hit->name));
                $nameKey = self::leadKey($displayName);

                if ($displayName === '' || mb_strtolower($displayName) === mb_strtolower($brief->name)) {
                    $this->gateStats['gather_empty_extract']++;

                    continue;
                }

                if (isset($seenNames[$nameKey])) {
                    continue;
                }

                $extracted = $this->attachHitProfileUrls($extracted, $hit);

                if (! $this->passesCreatabilityGate(
                    $brief,
                    $displayName,
                    $extracted,
                    (bool) ($extracted['from_listicle'] ?? false),
                )) {
                    $this->gateStats['gather_creatability']++;

                    continue;
                }

                $seenNames[$nameKey] = true;
                $candidates[] = ['hit' => $hit, 'extracted' => $extracted];
            }
        }

        return $this->finalizeCandidates(
            $organization,
            $icp,
            $brief,
            $candidates,
            $intent,
            $hasUserQuery,
            $effectiveLimit,
            $sourcesChecked,
            $run,
            false,
        );
    }

    /**
     * @param  list<array{hit: RawDiscoveryHit, extracted: array<string, mixed>}>  $candidates
     * @return array{0: list<array<string, mixed>>, 1: Collection, 2: int}
     */
    private function finalizeCandidates(
        Organization $organization,
        IcpProfile $icp,
        IcpBrief $brief,
        array $candidates,
        string $intent,
        bool $hasUserQuery,
        int $effectiveLimit,
        int $sourcesChecked,
        DiscoveryRun $run,
        bool $factualQuery,
    ): array {
        $leadsPayload = [];
        $advisoryPayload = [];
        $secondaryPayload = [];
        $companies = collect();
        $candidatesFound = 0;
        $scoredCandidates = [];
        $maxAdvisory = (int) floor($effectiveLimit * 0.25);

        $scorePayloads = [];
        $prepared = [];

        foreach ($candidates as $candidate) {
            if ($this->pastDeadline()) {
                break;
            }

            $hit = $candidate['hit'];
            $extracted = $candidate['extracted'];
            $displayName = trim((string) ($extracted['person_name'] ?? $extracted['name'] ?? $hit->name));
            if ($brief->isPeopleSearch()) {
                $normalized = $this->personNameValidator->normalizePersonName($displayName);
                if ($normalized !== '') {
                    $displayName = $normalized;
                    $extracted['person_name'] = $normalized;
                }
            }
            $fromListicle = (bool) ($extracted['from_listicle'] ?? false);

            $prepared[] = compact('hit', 'extracted', 'displayName', 'fromListicle');
            $scorePayloads[] = array_merge($extracted, [
                'name' => $displayName,
                'source' => $hit->source,
                'provider' => $hit->provider,
                'authoritative_source' => $this->isAuthoritativeUrl($hit->url),
            ]);
        }

        // First-batch / near-deadline: heuristic scoring only (skip the model round-trip).
        $heuristicOnly = $this->deferContactEnrichment
            || $this->pastSoftDeadline()
            || $this->remainingSeconds() < 45;

        // People found via posts or thin snippets often lack role/employer; read them from the
        // person's own profile result so the role dimension is evidence, not "unknown".
        if (! $this->pastSoftDeadline() && (bool) config('services.contact_finder.person_headlines', true)) {
            $scorePayloads = $this->timed('person_headlines', fn (): array => app(PersonHeadlineResolver::class)->fill($scorePayloads));
            foreach ($prepared as $index => $candidate) {
                foreach (['title', 'company', 'role_source', 'company_source'] as $field) {
                    if (filled($scorePayloads[$index][$field] ?? null) && blank($candidate['extracted'][$field] ?? null)) {
                        $prepared[$index]['extracted'][$field] = $scorePayloads[$index][$field];
                    }
                }
            }
        }

        $scorePayloads = $this->timed('website_evidence', fn (): array => $this->attachWebsiteEvidence($scorePayloads, $brief));
        $batchScores = $this->timed('score', fn (): array => $this->scoring->scoreBatch($scorePayloads, $brief, $organization, $heuristicOnly));

        foreach ($prepared as $index => $candidate) {
            $scores = $batchScores[$index] ?? $this->scoring->heuristicScore($scorePayloads[$index], $brief);
            $candidate['scores'] = $this->applyScorePenalties(
                $scores,
                $candidate['displayName'],
                $brief,
                $candidate['extracted'],
                $candidate['fromListicle'],
            );

            $scoredCandidates[] = $candidate;
        }

        usort($scoredCandidates, function (array $a, array $b): int {
            return ($b['scores']['priority_score'] ?? 0) <=> ($a['scores']['priority_score'] ?? 0);
        });

        $scoredCandidates = $this->interleaveByRegion($scoredCandidates, $brief);

        foreach ($scoredCandidates as $candidate) {
            $recommendedCount = count($leadsPayload);
            $advisoryCount = count($advisoryPayload);
            if ($recommendedCount + $advisoryCount >= $effectiveLimit || $this->pastDeadline()) {
                break;
            }

            $scores = $candidate['scores'];
            $displayName = $candidate['displayName'];
            $extracted = $this->attachHitProfileUrls($candidate['extracted'], $candidate['hit']);
            $hit = $candidate['hit'];
            $fromListicle = $candidate['fromListicle'];

            if (! $this->passesCreatabilityGate($brief, $displayName, $extracted, $fromListicle)) {
                $this->gateStats['dropped_creatability']++;

                continue;
            }

            $icpRecommended = $scores['icp_fit_score'] >= $brief->minMatchScore;
            $queryMatch = $this->resolveQueryMatch(
                $hasUserQuery,
                $factualQuery,
                $fromListicle,
                $displayName,
                $extracted,
                $scores,
            );

            // Prefer stamped hit location / inference before treating geo as unknown.
            if (trim((string) ($extracted['location'] ?? $extracted['territory'] ?? $extracted['city'] ?? '')) === '') {
                $inferred = trim((string) ($hit->location ?? ''));
                if ($inferred === '') {
                    $haystack = trim($hit->name.' '.($hit->snippet ?? '').' '.($hit->url ?? '').' '.($hit->website ?? ''));
                    $inferred = (string) ($this->discoveryGeo->inferLocationFromText($haystack) ?? '');
                }
                if ($inferred !== '') {
                    $extracted['location'] = $inferred;
                }
            }

            $extractedLocation = trim((string) ($extracted['location'] ?? $extracted['territory'] ?? $extracted['city'] ?? ''));
            $locationUnknown = $extractedLocation === '';
            $gateResult = $this->icpHardGateResult($brief, $extracted);
            $territoryPassed = (bool) ($gateResult->reasons['territory'] ?? true);
            $enforceTerritory = $brief->territories !== []
                && ! $brief->isAuthoritativePeopleQuery()
                && ! $this->discoveryGeo->userNamedDifferentCountry($brief);

            // Known other country: hard drop. Blank location is skipped in the filter, not a fail.
            if ($enforceTerritory && ! $locationUnknown && ! $territoryPassed) {
                $this->gateStats['dropped_hard_gate']++;
                $this->gateStats['wrong_country_dropped']++;

                continue;
            }

            if ($enforceTerritory && $locationUnknown) {
                if ($this->hasStrongGeoProxy($brief, $hit, $extracted)) {
                    $proxyLocation = $this->discoveryGeo->inferLocationFromText(
                        trim($hit->name.' '.($hit->snippet ?? '').' '.($hit->url ?? '').' '.($hit->website ?? ''))
                    );
                    if ($proxyLocation !== null) {
                        $extracted['location'] = $proxyLocation;
                        $extracted['location_status'] = 'inferred_proxy';
                        $locationUnknown = false;
                        $gateResult = $this->icpHardGateResult($brief, $extracted);
                        $territoryPassed = (bool) ($gateResult->reasons['territory'] ?? true);
                    }
                } elseif ($this->isDatabaseProviderHit($hit)) {
                    // Company databases return brand rows with no city or country. Without
                    // location evidence they cannot be shown against a territory-scoped ICP.
                    $this->gateStats['dropped_hard_gate']++;
                    $this->gateStats['dropped_unverified_country']++;

                    continue;
                } elseif (
                    $this->hasTrustedEntityProfileUrl($brief, $extracted, $hit)
                    || $this->hasCompanyHomepageEvidence($hit, $extracted)
                ) {
                    // Geo-aimed search + real entity evidence: keep as recommended-eligible, not junk advisory.
                    $extracted['location_status'] = 'unknown';
                    $this->gateStats['unknown_geo_kept']++;
                } else {
                    $icpRecommended = false;
                    $extracted['low_confidence'] = true;
                    $extracted['location_status'] = 'unknown';
                    $this->gateStats['unknown_geo_kept']++;
                    $this->gateStats['kept_advisory_profile']++;
                }
            }

            // ICP-brief mode: a lead that is what the user said to exclude
            // ("brokers", "consultants") is dropped outright, never kept as advisory.
            // A typed user query wins over the ICP, so it is not applied there.
            if (! $hasUserQuery && ($gateResult->reasons['exclusions'] ?? true) === false) {
                $this->gateStats['dropped_hard_gate']++;
                $this->gateStats['dropped_icp_exclusion']++;

                continue;
            }

            // ICP-brief mode: hard-gate remaining firmographics. Trusted LinkedIn URLs
            // may stay as advisory when industry fails or geo is unconfirmed.
            if (! $hasUserQuery && ! $gateResult->passed) {
                $isHunter = mb_strtolower((string) ($hit->provider ?? '')) === 'hunter';
                $industryFailed = ($gateResult->reasons['industry'] ?? true) === false;
                $territoryFailed = ($gateResult->reasons['territory'] ?? true) === false;
                $industryOnlyFail = $industryFailed && ! $territoryFailed;
                $unknownOrIndustryAdvisory = $locationUnknown || $industryOnlyFail;
                if (
                    ! $isHunter
                    && $unknownOrIndustryAdvisory
                    && $this->hasTrustedEntityProfileUrl($brief, $extracted, $hit)
                ) {
                    $icpRecommended = false;
                    $extracted['low_confidence'] = true;
                    $this->gateStats['kept_advisory_profile']++;
                } elseif ($territoryFailed && ! $locationUnknown) {
                    $this->gateStats['dropped_hard_gate']++;
                    $this->gateStats['wrong_country_dropped']++;

                    continue;
                } elseif ($industryFailed && ! $this->hasTrustedEntityProfileUrl($brief, $extracted, $hit)) {
                    $this->gateStats['dropped_hard_gate']++;

                    continue;
                } else {
                    $icpRecommended = false;
                    $extracted['low_confidence'] = true;
                    $this->gateStats['kept_advisory_profile']++;
                }
            }

            // Missing industry with no trusted URL still drops (evaluate-when-present).
            // Unknown geo is no longer a fail — do not double-drop on enforceTerritory.
            if (
                ! $hasUserQuery
                && $brief->industries !== []
                && ! $locationUnknown
            ) {
                $fit = $this->scoring->assessFirmographicFit(
                    array_merge($extracted, [
                        'industry' => $extracted['industry'] ?? $extracted['sector'] ?? $hit->sector,
                        'sector' => $extracted['sector'] ?? $hit->sector,
                        'location' => $extracted['location'] ?? $hit->location,
                    ]),
                    $brief,
                );
                if ($fit['unknown'] && ! $this->hasTrustedEntityProfileUrl($brief, $extracted, $hit)) {
                    $this->gateStats['dropped_hard_gate']++;

                    continue;
                }
            }

            // Hunter Discover: drop proven wrong country; keep HQ-stamped NG/GB rows.
            if (
                $brief->isCompanySearch()
                && mb_strtolower((string) ($hit->provider ?? '')) === 'hunter'
                && ($brief->industries !== [] || $brief->territories !== [])
            ) {
                $hunterExtracted = array_merge($extracted, [
                    'industry' => $extracted['industry'] ?? $extracted['sector'] ?? $hit->sector,
                    'sector' => $extracted['sector'] ?? $hit->sector,
                    'location' => $extracted['location'] ?? $hit->location,
                ]);
                $hunterLocation = trim((string) ($hunterExtracted['location'] ?? ''));
                if ($hunterLocation === '' && $brief->territories !== []) {
                    // Unverifiable country on a database row: drop rather than imply a match.
                    $this->gateStats['dropped_hard_gate']++;
                    $this->gateStats['dropped_unverified_country']++;

                    continue;
                }
                if ($hunterLocation !== '' && ! $this->passesIcpHardGate($brief, $hunterExtracted)) {
                    $this->gateStats['dropped_hard_gate']++;
                    $this->gateStats['wrong_country_dropped']++;

                    continue;
                }
            }

            // Below-threshold: query mode secondary pool; ICP-brief keeps as advisory.
            $minPriority = $this->effectiveMinMatchScore($brief);
            $isSecondary = $intent === 'generate_leads'
                && $hasUserQuery
                && $scores['priority_score'] < $minPriority;
            if (! $hasUserQuery && $scores['priority_score'] < $minPriority) {
                $icpRecommended = false;
                $extracted['low_confidence'] = true;
            }

            if ($brief->isPeopleSearch()) {
                $enrichedProfile = $this->timed('person_profile', fn () => $this->enrichment->enrich(
                    $organization,
                    $icp,
                    $displayName,
                    $brief->query,
                    $extracted,
                ));
                $extracted = $enrichedProfile->mergeIntoExtraction($extracted);
            } elseif (
                ! $this->deferContactEnrichment
                // With background contact finding on, the decision maker is looked up after the
                // results are shown (EnrichLeadContactsJob); inline it cost 20–40s per search.
                && ! (bool) config('services.contact_finder.async', true)
                && ! $this->pastSoftDeadline()
                && $this->remainingSeconds() >= 45
            ) {
                // Defer company DM enrichment on first-batch / freemium runs so wall-clock
                // is spent creating more leads instead of enriching a thin set.
                $extracted = $this->timed('decision_maker', fn () => $this->enrichment->enrichCompanyDecisionMaker(
                    $organization,
                    $icp,
                    $displayName,
                    $brief,
                    $extracted,
                ));
            }

            // Post-enrichment geo re-check: drop when enrichment stamps a known wrong country.
            if ($enforceTerritory) {
                $postLoc = trim((string) ($extracted['location'] ?? $extracted['territory'] ?? $extracted['city'] ?? ''));
                if ($postLoc !== '') {
                    $postGate = $this->icpHardGateResult($brief, array_merge($extracted, ['location' => $postLoc]));
                    if (! (bool) ($postGate->reasons['territory'] ?? true)) {
                        $this->gateStats['dropped_hard_gate']++;
                        $this->gateStats['wrong_country_dropped']++;

                        continue;
                    }
                    // Strong geo + trusted entity URL → promote out of fallback low-confidence.
                    if (
                        (bool) ($extracted['low_confidence'] ?? false)
                        && $this->hasTrustedEntityProfileUrl($brief, $extracted, $hit)
                        && $icpRecommended
                    ) {
                        $extracted['low_confidence'] = false;
                        unset($extracted['location_status']);
                    }
                }
            }

            // Prefer a real person name on the card only for people searches.
            // Company/account leads keep the company as Lead.name; DM stays in meta.
            if ($brief->isPeopleSearch()) {
                $contactPerson = trim((string) ($extracted['contact_person'] ?? $extracted['person_name'] ?? ''));
                if (
                    $contactPerson !== ''
                    && $contactPerson !== $displayName
                    && $this->personNameValidator->isValidPersonName($contactPerson, $extracted)
                ) {
                    if (trim((string) ($extracted['company'] ?? '')) === '') {
                        $extracted['company'] = $displayName;
                    }
                    $displayName = $contactPerson;
                }
            }

            $isAdvisoryLead = ! $icpRecommended || (bool) ($extracted['low_confidence'] ?? false);
            // The 25% ratio only binds once recommended leads could fill the batch on their
            // own. While the batch is short, a labelled advisory lead beats an empty slot.
            $advisoryAllowance = max($maxAdvisory, $effectiveLimit - count($leadsPayload));
            if ($isAdvisoryLead && ! $isSecondary && $advisoryCount >= $advisoryAllowance) {
                continue;
            }

            $leadPayload = $this->createLeadFromExtraction(
                $organization,
                $icp,
                $brief,
                $hit,
                $extracted,
                $displayName,
                $scores,
                $icpRecommended,
                $queryMatch,
            );

            $companies->push($leadPayload['company']);
            if ($isSecondary) {
                $secondaryPayload[] = $leadPayload['payload'];
            } elseif ($isAdvisoryLead) {
                $advisoryPayload[] = $leadPayload['payload'];
            } else {
                $leadsPayload[] = $leadPayload['payload'];
            }
            $candidatesFound++;
            $this->updateProgress($run, 3, $sourcesChecked, $candidatesFound);
        }

        // Recommended first, then advisory. Advisory is held to 25% while recommended could
        // fill the batch, and allowed to fill the remaining slots when it could not.
        $recommendedTake = array_slice($leadsPayload, 0, $effectiveLimit);
        $advisoryRoom = count($recommendedTake) >= $effectiveLimit
            ? 0
            : max($maxAdvisory, $effectiveLimit - count($recommendedTake));
        $advisoryRoom = min($advisoryRoom, max(0, $effectiveLimit - count($recommendedTake)));
        $advisoryTake = array_slice($advisoryPayload, 0, $advisoryRoom);
        $filled = count($recommendedTake) + count($advisoryTake);
        $secondaryTake = array_slice($secondaryPayload, 0, max(0, $effectiveLimit - $filled));
        $combined = array_merge($recommendedTake, $advisoryTake, $secondaryTake);

        return [$combined, $companies, $candidatesFound];
    }

    /**
     * @param  array<string, mixed>  $extracted
     * @param  array{icp_fit_score: float, intent_score: float, priority_score: float, query_relevance_score: float, rationale: string}  $scores
     * @return array{company: Company, payload: array<string, mixed>}
     */
    private function createLeadFromExtraction(
        Organization $organization,
        IcpProfile $icp,
        IcpBrief $brief,
        RawDiscoveryHit $hit,
        array $extracted,
        string $displayName,
        array $scores,
        bool $icpRecommended,
        bool $queryMatch,
    ): array {
        $entityType = $brief->isPeopleSearch() ? 'person' : 'company';
        $contactPerson = trim((string) ($extracted['contact_person'] ?? ''));
        if ($entityType === 'company' && $contactPerson === '') {
            $contactPerson = trim((string) ($extracted['person_name'] ?? ''));
            if ($contactPerson !== '' && ! $this->personNameValidator->isValidPersonName($contactPerson, $extracted)) {
                $contactPerson = '';
            }
        }

        $companyName = $entityType === 'company'
            ? $displayName
            : trim((string) ($extracted['company'] ?? $extracted['name'] ?? $displayName));

        $company = $this->cache->upsertFromHit($organization, $hit, [
            'name' => $companyName !== '' ? $companyName : $displayName,
            'sector' => $extracted['sector'] ?? $hit->sector,
            'location' => $extracted['location'] ?? $hit->location,
            'summary' => $extracted['summary'] ?? $hit->snippet,
            'business_fields' => $extracted['business_fields'] ?? null,
            'commercial_signals' => $extracted['commercial_signals'] ?? null,
            'icp_fit_score' => $scores['icp_fit_score'],
            'intent_score' => $scores['intent_score'],
            'priority_score' => $scores['priority_score'],
        ]);

        $signalUrl = is_string($hit->url) ? mb_substr($hit->url, 0, 2048) : null;
        $signalSnippet = is_string($hit->snippet) ? mb_substr($hit->snippet, 0, 5000) : null;

        try {
            LeadSignal::query()->create([
                'organization_id' => $organization->id,
                'company_id' => $company->id,
                'signal_type' => 'discovery',
                'strength' => $scores['icp_fit_score'] / 100,
                'score' => $scores['priority_score'],
                'source' => $hit->provider,
                'url' => $signalUrl,
                'snippet' => $signalSnippet,
                'detected_at' => now(),
            ]);
        } catch (\Throwable) {
            // Signal persistence must never abort lead creation.
        }

        $profileUrls = is_array($extracted['profile_urls'] ?? null)
            ? array_values(array_filter($extracted['profile_urls'], fn ($u) => is_string($u) && trim($u) !== ''))
            : [];

        $candidateUrls = [];
        foreach (
            array_merge(
                [trim((string) ($extracted['linkedin_url'] ?? ''))],
                $profileUrls,
            ) as $candidateUrl
        ) {
            if (is_string($candidateUrl) && trim($candidateUrl) !== '') {
                $candidateUrls[] = trim($candidateUrl);
            }
        }

        // Always attach LinkedIn / social profile URLs found on the discovery hit.
        foreach ([trim((string) ($hit->url ?? '')), trim((string) ($hit->website ?? ''))] as $hitUrl) {
            if ($hitUrl === '' || ! $this->looksLikeProfileUrl($hitUrl)) {
                continue;
            }
            $candidateUrls[] = $hitUrl;
        }

        $trustedUrls = [];
        if (filled($hit->url)) {
            $trustedUrls[] = (string) $hit->url;
        }

        $validUrls = $this->profileUrlValidator->filterValid($candidateUrls, $trustedUrls);
        $allowCompanyLinkedIn = $entityType === 'company';
        $profileUrls = array_values(array_filter(
            $validUrls,
            function (string $url) use ($allowCompanyLinkedIn): bool {
                $host = mb_strtolower((string) (parse_url($url, PHP_URL_HOST) ?: ''));
                if (! str_contains($host, 'linkedin.com')) {
                    return true;
                }
                $path = (string) parse_url($url, PHP_URL_PATH);
                if (preg_match('~/in/~', $path)) {
                    return true;
                }

                return $allowCompanyLinkedIn && (bool) preg_match('~/company/~', $path);
            }
        ));

        $linkedinUrl = '';
        foreach ($validUrls as $url) {
            $host = mb_strtolower((string) parse_url($url, PHP_URL_HOST));
            $path = (string) parse_url($url, PHP_URL_PATH);
            if (! str_contains($host, 'linkedin.com')) {
                continue;
            }
            // Never treat posts/pulse/feed as a profile URL.
            if (preg_match('~/(posts|pulse|feed|recent-activity)\b~i', $path) || preg_match('~activity-~i', $path)) {
                continue;
            }
            if ($entityType === 'person' && preg_match('~/in/[^/]+~', $path)) {
                $linkedinUrl = $url;
                break;
            }
            if ($entityType === 'company' && preg_match('~/company/[^/]+~', $path)) {
                $linkedinUrl = $url;
                break;
            }
        }

        $sourceUrl = trim((string) (
            ($linkedinUrl !== '' ? $linkedinUrl : null)
            ?? ($profileUrls[0] ?? null)
            ?? ($extracted['business_fields']['source_url'] ?? null)
        ));
        // Discovery hit URLs are often posts/articles — only use as source when they are real profiles.
        if ($sourceUrl === '' && filled($hit->url) && $this->looksLikeProfileUrl((string) $hit->url)) {
            $hitPath = (string) (parse_url((string) $hit->url, PHP_URL_PATH) ?: '');
            $hitOk = $entityType === 'person'
                ? (bool) preg_match('~/in/[^/]+~', $hitPath)
                : (bool) preg_match('~/company/[^/]+~', $hitPath);
            if ($hitOk) {
                $sourceUrl = (string) $hit->url;
            }
        }

        $nextAction = trim((string) ($extracted['next_action'] ?? ''));
        if ($nextAction === '') {
            $nextAction = $entityType === 'company'
                ? 'Review account fit and identify a decision maker'
                : 'Review and qualify this lead';
        }

        $summary = trim((string) ($extracted['summary'] ?? ''));
        if ($summary === '') {
            $summary = $scores['rationale'];
        }

        $email = trim((string) ($extracted['email'] ?? ''));
        $phone = trim((string) ($extracted['phone'] ?? ''));
        $website = trim((string) ($extracted['website'] ?? ''));
        if ($website !== '' && $this->isProfileOrSocialHost($website)) {
            $website = '';
        }
        if ($website === '' && filled($hit->website)) {
            $hitWebsite = trim((string) $hit->website);
            if (! $this->isProfileOrSocialHost($hitWebsite)) {
                $website = $hitWebsite;
            }
        }
        if ($website === '' && filled($hit->url)) {
            $host = parse_url((string) $hit->url, PHP_URL_HOST);
            if (is_string($host) && $host !== '' && ! $this->isProfileOrSocialHost($host)) {
                $website = $host;
            }
        }

        $contactReady = $this->isContactReady(
            array_merge($extracted, ['linkedin_url' => $linkedinUrl !== '' ? $linkedinUrl : null]),
            $profileUrls,
        );
        // Tri-state mirror of SocialSignal.enrichment_status (see
        // docs/backend_implementation_plan.md) — 'contact_ready' above stays for
        // backward compatibility; this additionally distinguishes "we tried and
        // found nothing" from "we never tried" (e.g. enrichContactDetails is off
        // on this ICP), which contact_ready alone cannot express.
        $contactStatus = ! ($extracted['enrichment_attempted'] ?? false)
            ? 'not_attempted'
            : ($contactReady ? 'found' : 'not_found');

        $metaCompany = $entityType === 'company'
            ? $displayName
            : ($extracted['company'] ?? null);

        $locationValue = trim((string) ($extracted['location'] ?? ''));
        $locationStatus = trim((string) ($extracted['location_status'] ?? ''));
        if ($locationStatus === '') {
            if ($locationValue === '' && $brief->territories !== []) {
                $locationStatus = 'unknown';
            } elseif ($locationValue !== '') {
                $locationStatus = 'confirmed';
            }
        }

        $lead = Lead::query()->create([
            'organization_id' => $organization->id,
            'company_id' => $company->id,
            'icp_profile_id' => $icp->id,
            'name' => $displayName,
            'source' => $hit->provider,
            'score' => $scores['priority_score'],
            'summary' => $summary,
            'stage' => 'new',
            'save_status' => Lead::SAVE_DRAFT,
            'meta' => array_filter([
                'entity_type' => $entityType,
                'lead_type' => $entityType === 'person' ? 'individual' : 'business',
                'rationale' => $scores['rationale'],
                'low_confidence' => (bool) ($extracted['low_confidence'] ?? false),
                'title' => $extracted['title'] ?? null,
                'company' => $metaCompany,
                'contact_person' => $entityType === 'company' && $contactPerson !== '' ? $contactPerson : null,
                'contact_person_source' => $entityType === 'company' && $contactPerson !== '' ? ($extracted['decision_maker_source'] ?? null) : null,
                'contact_person_source_url' => $entityType === 'company' && $contactPerson !== '' ? ($extracted['decision_maker_source_url'] ?? null) : null,
                'location' => $extracted['location'] ?? null,
                'location_status' => $locationStatus !== '' ? $locationStatus : null,
                'email' => $email !== '' ? $email : null,
                'phone' => $phone !== '' ? $phone : null,
                'phone_type' => $phone !== '' ? ($extracted['phone_type'] ?? null) : null,
                'website' => $website !== '' ? $website : null,
                'profile_urls' => $profileUrls !== [] ? $profileUrls : null,
                'linkedin_url' => $linkedinUrl !== '' ? $linkedinUrl : null,
                'source_url' => $sourceUrl !== '' ? $sourceUrl : null,
                'next_action' => $nextAction,
                'enrichment_confidence' => $extracted['enrichment_confidence'] ?? null,
                'contact_ready' => $contactReady,
                'contact_status' => $contactStatus,
                'contact_enrichment_tier' => $extracted['contact_enrichment_tier'] ?? null,
                'contact_enrichment_provider' => $extracted['contact_enrichment_provider'] ?? null,
                'icp_recommended' => $icpRecommended,
                'icp_fit_score' => (int) round($scores['icp_fit_score']),
                'intent_score' => (int) round($scores['intent_score']),
                'query_relevance_score' => (int) round($scores['query_relevance_score']),
                'query_match' => $queryMatch,
                'icp_relevance_reason' => trim((string) ($scores['icp_relevance_reason'] ?? '')) ?: null,
                'fit_breakdown' => ($scores['fit_breakdown'] ?? []) !== [] ? $scores['fit_breakdown'] : null,
                'partial_match' => (float) $scores['priority_score'] < ScoringService::QUALITY_BAR,
            ], fn ($v) => $v !== null && $v !== ''),
        ]);

        return [
            'company' => $company,
            'payload' => [
                'id' => $lead->id,
                'name' => $lead->name,
                'source' => $lead->source,
                'score' => (int) round((float) $lead->score),
                'summary' => $lead->summary,
                'entity_type' => $entityType,
                'lead_type' => $entityType === 'person' ? 'individual' : 'business',
                'title' => $extracted['title'] ?? null,
                'company' => $metaCompany,
                'contact_person' => $entityType === 'company' && $contactPerson !== '' ? $contactPerson : null,
                'contact_person_source' => $entityType === 'company' && $contactPerson !== '' ? ($extracted['decision_maker_source'] ?? null) : null,
                'contact_person_source_url' => $entityType === 'company' && $contactPerson !== '' ? ($extracted['decision_maker_source_url'] ?? null) : null,
                'location' => $extracted['location'] ?? null,
                'location_status' => $locationStatus !== '' ? $locationStatus : null,
                'website' => $website !== '' ? $website : null,
                'email' => $email !== '' ? $email : null,
                'phone' => $phone !== '' ? $phone : null,
                'linkedin_url' => $linkedinUrl !== '' ? $linkedinUrl : null,
                'profile_urls' => $profileUrls,
                'contact_ready' => $contactReady,
                'contact_status' => $contactStatus,
                'contact_enrichment_tier' => $extracted['contact_enrichment_tier'] ?? null,
                'next_action' => $nextAction,
                'source_url' => $sourceUrl !== '' ? $sourceUrl : null,
                'save_status' => $lead->save_status,
                'crm_synced' => filled($lead->synced_to_f23_at),
                'crm_duplicate' => filled($lead->crm_duplicate_of),
                'crm_duplicate_reason' => $lead->crm_duplicate_reason,
                'crm_fields_updated' => $lead->crm_fields_updated ?? [],
                'f23_lead_id' => $lead->f23_lead_id,
                'low_confidence' => (bool) ($extracted['low_confidence'] ?? false),
                'icp_recommended' => $icpRecommended,
                'icp_fit_score' => (int) round($scores['icp_fit_score']),
                'intent_score' => (int) round($scores['intent_score']),
                'query_relevance_score' => (int) round($scores['query_relevance_score']),
                'query_match' => $queryMatch,
                'icp_relevance_reason' => trim((string) ($scores['icp_relevance_reason'] ?? '')) ?: null,
                'fit_breakdown' => $scores['fit_breakdown'] ?? [],
                'partial_match' => (float) $scores['priority_score'] < ScoringService::QUALITY_BAR,
            ],
        ];
    }
}
