<?php

namespace App\Services\Discovery\Concerns;

use App\Models\Company;
use App\Models\Lead;
use App\Services\Discovery\DiscoveryOrchestrator;
use App\Services\Discovery\DTO\IcpBrief;
use App\Services\Discovery\DTO\RawDiscoveryHit;
use App\Services\IcpFiltering\DTO\CandidateCompany;
use App\Services\IcpFiltering\DTO\IcpFilterResult;

/**
 * Part of DiscoveryOrchestrator. The quality gates a candidate must pass before it becomes a lead: ICP hard gate, query match, creatability, company and profile evidence.
 *
 * @see DiscoveryOrchestrator
 */
trait GatesDiscoveryCandidates
{
    /**
     * @param  array<string, mixed>  $extracted
     */
    private function passesIcpHardGate(IcpBrief $brief, array $extracted): bool
    {
        return $this->icpHardGateResult($brief, $extracted)->passed;
    }

    /**
     * @param  array<string, mixed>  $extracted
     */
    private function icpHardGateResult(IcpBrief $brief, array $extracted): IcpFilterResult
    {
        // Company extraction returns `sector`; reading only `industry` silently skipped the gate.
        $industry = trim((string) ($extracted['industry'] ?? $extracted['sector'] ?? '')) ?: null;
        $territory = trim((string) ($extracted['location'] ?? $extracted['territory'] ?? $extracted['city'] ?? '')) ?: null;
        $companySize = trim((string) ($extracted['company_size'] ?? $extracted['employee_count'] ?? '')) ?: null;
        $revenue = trim((string) ($extracted['revenue'] ?? '')) ?: null;

        $available = [];
        if ($industry !== null) {
            $available[] = 'industry';
        }
        if ($territory !== null && $brief->territories !== []) {
            $available[] = 'territory';
        }
        if ($companySize !== null) {
            $available[] = 'companySize';
        }
        if ($revenue !== null) {
            $available[] = 'revenue';
        }

        // What the lead says it is, for the ICP's "exclude …" list. Name,
        // industry, role and a short summary — not page body text, which
        // often mentions the excluded thing in passing.
        $profileText = trim(implode(' ', array_filter([
            (string) ($extracted['name'] ?? ''),
            (string) ($extracted['company'] ?? ''),
            (string) ($extracted['industry'] ?? ''),
            (string) ($extracted['sector'] ?? ''),
            (string) ($extracted['title'] ?? $extracted['role'] ?? ''),
            mb_substr((string) ($extracted['summary'] ?? ''), 0, 200),
        ], static fn (string $part) => trim($part) !== '')));

        return $this->icpFilter->passes(
            $brief,
            new CandidateCompany(
                industry: $industry,
                companySize: $companySize,
                revenue: $revenue,
                territory: $territory,
                profileText: $profileText !== '' ? $profileText : null,
            ),
            $available,
        );
    }

    /**
     * @param  array<string, mixed>  $extracted
     * @param  array{icp_fit_score: float, intent_score: float, priority_score: float, query_relevance_score: float, rationale: string}  $scores
     */
    private function resolveQueryMatch(
        bool $hasUserQuery,
        bool $factualQuery,
        bool $fromListicle,
        string $displayName,
        array $extracted,
        array $scores,
    ): bool {
        if (! $hasUserQuery) {
            return ($scores['query_relevance_score'] ?? 0) >= 50;
        }

        if ($factualQuery && $this->personNameValidator->isValidPersonName($displayName, $extracted)) {
            return true;
        }

        if ($fromListicle && $this->personNameValidator->isValidPersonName($displayName, $extracted)) {
            return true;
        }

        return ($scores['query_relevance_score'] ?? 0) >= 50;
    }

    /**
     * Final creatability gate: only persist leads that look like real people or companies.
     *
     * @param  array<string, mixed>  $extracted
     */
    private function passesCreatabilityGate(
        IcpBrief $brief,
        string $displayName,
        array $extracted,
        bool $fromListicle,
    ): bool {
        if ($displayName === '') {
            return false;
        }

        if (! $fromListicle && $this->queryIntent->looksLikeContentOrGenericPhrase($displayName)) {
            return false;
        }

        if ($brief->isPeopleSearch()) {
            if (! $this->personNameValidator->isValidPersonName($displayName, $extracted)) {
                return false;
            }

            // Authoritative / listicle digests synthesize people from articles — no profile URL yet.
            if (
                $fromListicle
                || $brief->isListiclePeopleQuery()
                || $brief->isAuthoritativePeopleQuery()
            ) {
                return true;
            }

            // A profile URL (LinkedIn /in/ or other) is the strongest proof, but team pages and
            // press bios that name the person's role and employer are real people too.
            if ($this->hasPersonProfileUrl($extracted)) {
                return true;
            }

            return filled($extracted['title'] ?? null) && filled($extracted['company'] ?? null);
        }

        return $this->companyNameValidator->isValidCompanyName($displayName, $extracted)
            || $this->hasCompanyEntityEvidence($displayName, $extracted);
    }

    /**
     * Company leads with a clear name plus website or LinkedIn company URL are creatable.
     *
     * @param  array<string, mixed>  $extracted
     */
    private function hasCompanyEntityEvidence(string $displayName, array $extracted): bool
    {
        if ($this->queryIntent->looksLikeContentOrGenericPhrase($displayName)) {
            return false;
        }

        $linkedin = mb_strtolower(trim((string) ($extracted['linkedin_url'] ?? '')));
        if ($linkedin !== '' && str_contains($linkedin, 'linkedin.com/company/')) {
            return true;
        }

        $profileUrls = $extracted['profile_urls'] ?? [];
        if (is_array($profileUrls)) {
            foreach ($profileUrls as $url) {
                if (is_string($url) && str_contains(mb_strtolower($url), 'linkedin.com/company/')) {
                    return true;
                }
            }
        }

        $website = trim((string) ($extracted['website'] ?? ''));
        if ($website !== '' && ! $this->isProfileOrSocialHost($website)) {
            return mb_strlen($displayName) >= 3 && mb_strlen($displayName) <= 80;
        }

        return false;
    }

    /**
     * Company homepage / website evidence for geo-aimed unknown-location keep.
     *
     * @param  array<string, mixed>  $extracted
     */
    private function hasCompanyHomepageEvidence(RawDiscoveryHit $hit, array $extracted): bool
    {
        $url = mb_strtolower(trim((string) ($hit->url ?? '')));
        if ($url !== '' && ! str_contains($url, 'linkedin.com/') && $this->looksLikeCompanyHomepageUrl($url)) {
            return true;
        }

        $website = trim((string) ($extracted['website'] ?? $hit->website ?? ''));
        if ($website !== '' && ! $this->isProfileOrSocialHost($website)) {
            return true;
        }

        return false;
    }

    private function looksLikeCompanyHomepageUrl(string $urlLower): bool
    {
        $path = parse_url($urlLower, PHP_URL_PATH) ?? '/';
        $path = rtrim((string) $path, '/') ?: '/';

        return $path === '/'
            || (bool) preg_match('#^/(about|about-us|home|index|company|contact)?$#u', $path);
    }

    /**
     * Drop LinkedIn posts/pulse and research hosts before expensive extract.
     */
    private function isNonEntityLeadUrl(string $urlLower): bool
    {
        if ($urlLower === '') {
            return false;
        }

        if (preg_match('~linkedin\.com/(pulse|posts|feed|recent-activity)\b~', $urlLower)) {
            return true;
        }

        if (preg_match('~activity-\d~', $urlLower)) {
            return true;
        }

        return (bool) preg_match(
            '~(kenresearch|statista\.com|wikipedia\.org|market-research|market-report)~',
            $urlLower,
        );
    }

    /**
     * Geo proxy from URL/snippet that matches ICP territories (e.g. ng.linkedin.com → Nigeria).
     *
     * @param  array<string, mixed>  $extracted
     */
    /**
     * Company databases (Hunter Discover, registries) answer a topical query with
     * brand rows and frequently omit city/country. Web hits carry a URL and snippet
     * that geography can still be inferred from; database rows do not.
     */
    private function isDatabaseProviderHit(RawDiscoveryHit $hit): bool
    {
        $source = mb_strtolower(trim((string) ($hit->source ?? '')));
        if (in_array($source, ['database', 'registry'], true)) {
            return true;
        }

        return in_array(
            mb_strtolower(trim((string) ($hit->provider ?? ''))),
            ['hunter', 'apollo', 'fylings', 'mono'],
            true,
        );
    }

    private function hasStrongGeoProxy(IcpBrief $brief, RawDiscoveryHit $hit, array $extracted): bool
    {
        if ($brief->territories === []) {
            return false;
        }

        $haystack = trim(
            (string) ($extracted['location'] ?? '').' '
                .$hit->name.' '
                .(string) ($hit->snippet ?? '').' '
                .(string) ($hit->url ?? '').' '
                .(string) ($hit->website ?? '')
        );
        $inferred = $this->discoveryGeo->inferLocationFromText($haystack);
        if ($inferred === null || trim($inferred) === '') {
            return false;
        }

        $result = $this->icpFilter->passes(
            $brief,
            new CandidateCompany(territory: $inferred),
            ['territory'],
        );

        return (bool) ($result->reasons['territory'] ?? false);
    }

    /**
     * @param  array<string, mixed>  $extracted
     */
    private function hasPersonProfileUrl(array $extracted): bool
    {
        $linkedin = trim((string) ($extracted['linkedin_url'] ?? ''));
        if ($linkedin !== '' && str_contains(mb_strtolower($linkedin), 'linkedin.com/in/')) {
            return true;
        }

        $profileUrls = $extracted['profile_urls'] ?? [];
        if (! is_array($profileUrls)) {
            return false;
        }

        foreach ($profileUrls as $url) {
            if (! is_string($url) || trim($url) === '') {
                continue;
            }
            if ($this->looksLikeProfileUrl($url)) {
                return true;
            }
        }

        return false;
    }

    /**
     * @param  array<string, mixed>  $extracted
     * @return array<string, mixed>
     */
    private function attachHitProfileUrls(array $extracted, RawDiscoveryHit $hit): array
    {
        $hitUrl = trim((string) ($hit->url ?? ''));
        if ($hitUrl !== '' && $this->looksLikeProfileUrl($hitUrl)) {
            $existing = is_array($extracted['profile_urls'] ?? null) ? $extracted['profile_urls'] : [];
            $existing[] = $hitUrl;
            $extracted['profile_urls'] = array_values(array_unique(array_filter(
                array_map(static fn ($u) => is_string($u) ? trim($u) : '', $existing),
            )));

            $hitLower = mb_strtolower($hitUrl);
            if (
                (str_contains($hitLower, 'linkedin.com/in/') || str_contains($hitLower, 'linkedin.com/company/'))
                && trim((string) ($extracted['linkedin_url'] ?? '')) === ''
            ) {
                $extracted['linkedin_url'] = $hitUrl;
            }
        }

        return $extracted;
    }

    /**
     * @param  array<string, mixed>  $extracted
     */
    private function isContactReady(array $extracted, array $profileUrls): bool
    {
        $email = trim((string) ($extracted['email'] ?? ''));
        $phone = trim((string) ($extracted['phone'] ?? ''));
        $linkedin = trim((string) ($extracted['linkedin_url'] ?? ''));
        $title = trim((string) ($extracted['title'] ?? ''));
        $company = trim((string) ($extracted['company'] ?? ''));

        if ($email !== '' || $phone !== '') {
            return true;
        }

        if ($linkedin !== '' || $profileUrls !== []) {
            return true;
        }

        return $title !== '' && $company !== '';
    }

    private function isAuthoritativeUrl(?string $url): bool
    {
        if (! filled($url)) {
            return false;
        }

        $host = mb_strtolower((string) parse_url($url, PHP_URL_HOST));

        return str_contains($host, 'forbes.com')
            || str_contains($host, 'bloomberg.com')
            || str_contains($host, 'wikipedia.org')
            || str_contains($host, 'visualcapitalist.com');
    }

    private function looksLikeProfileUrl(string $url): bool
    {
        $normalized = trim($url);
        if ($normalized === '') {
            return false;
        }

        $withScheme = str_contains($normalized, '://') ? $normalized : 'https://'.$normalized;
        $host = mb_strtolower((string) (parse_url($withScheme, PHP_URL_HOST) ?: ''));
        $path = (string) (parse_url($withScheme, PHP_URL_PATH) ?: '');

        if (str_contains($host, 'linkedin.com')) {
            if (preg_match('~/(posts|pulse|feed|recent-activity)\b~i', $path) || preg_match('~activity-~i', $path)) {
                return false;
            }

            return (bool) preg_match('~/(in|company)/[^/]+~', $path);
        }

        return str_contains($host, 'about.me')
            || str_contains($host, 'crunchbase.com')
            || str_contains($host, 'xing.com')
            || str_contains($host, 'wellfound.com')
            || str_contains($host, 'angel.co');
    }

    /** True when a URL/host must never be stored as a company website field. */
    private function isProfileOrSocialHost(string $urlOrHost): bool
    {
        $normalized = trim($urlOrHost);
        if ($normalized === '') {
            return false;
        }

        $withScheme = str_contains($normalized, '://') ? $normalized : 'https://'.$normalized;
        $host = mb_strtolower((string) (parse_url($withScheme, PHP_URL_HOST) ?: $normalized));

        return str_contains($host, 'linkedin.com')
            || str_contains($host, 'about.me')
            || str_contains($host, 'crunchbase.com')
            || str_contains($host, 'xing.com')
            || str_contains($host, 'wellfound.com')
            || str_contains($host, 'angel.co');
    }

    /**
     * Trusted identity for ICP unknown-firmographic keep: entity-matching profile URL.
     * People need /in/{slug}; companies need /company/{slug}; never posts/articles.
     *
     * @param  array<string, mixed>  $extracted
     */
    private function hasTrustedEntityProfileUrl(IcpBrief $brief, array $extracted, RawDiscoveryHit $hit): bool
    {
        $wantPerson = $brief->isPeopleSearch();
        $candidates = [];

        foreach (['linkedin_url', 'profile_url', 'url'] as $key) {
            $value = trim((string) ($extracted[$key] ?? ''));
            if ($value !== '') {
                $candidates[] = $value;
            }
        }

        $profileUrls = $extracted['profile_urls'] ?? null;
        if (is_array($profileUrls)) {
            foreach ($profileUrls as $url) {
                $value = trim((string) $url);
                if ($value !== '') {
                    $candidates[] = $value;
                }
            }
        }

        if (filled($hit->url)) {
            $candidates[] = (string) $hit->url;
        }

        foreach ($candidates as $url) {
            if (! $this->looksLikeProfileUrl($url)) {
                continue;
            }

            $withScheme = str_contains($url, '://') ? $url : 'https://'.$url;
            $path = (string) (parse_url($withScheme, PHP_URL_PATH) ?: '');
            $host = mb_strtolower((string) (parse_url($withScheme, PHP_URL_HOST) ?: ''));

            if (str_contains($host, 'linkedin.com')) {
                if ($wantPerson && preg_match('~/in/[^/]+~', $path)) {
                    return true;
                }
                if (! $wantPerson && preg_match('~/company/[^/]+~', $path)) {
                    return true;
                }

                continue;
            }

            // Non-LinkedIn trusted profile hosts count for either entity when looksLikeProfileUrl passed.
            return true;
        }

        return false;
    }
}
