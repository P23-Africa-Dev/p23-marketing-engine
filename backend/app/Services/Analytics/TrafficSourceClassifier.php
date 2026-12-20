<?php

namespace App\Services\Analytics;

use Illuminate\Support\Str;

/**
 * Decides where a website visit came from, from its landing URL (UTM tags,
 * click ids) and its referrer, by the rules in config/analytics.php:
 *
 * 0. An ad click id (gclid, msclkid, li_fat_id, ttclid…, config
 *    analytics.paid_click_ids) → paid, whatever the UTM tags or referrer say:
 *    ad platforms add it only to ad clicks.
 * 1. UTM tags win: a utm_source naming a social platform → that platform;
 *    a known utm_medium (social, email, cpc…) → its class; another utm_source
 *    is classified like a referrer host.
 * 2. Otherwise the referrer host: search engines, social platforms, email
 *    apps, AI assistants; the site's own hosts or no referrer → direct;
 *    anything else → referral.
 * 3. A bare Facebook click id (fbclid) with no referrer → Facebook.
 */
class TrafficSourceClassifier
{
    /**
     * @return array{source: string, platform: ?string, referrer_host: ?string, utm_source: ?string, utm_medium: ?string, utm_campaign: ?string, utm_content: ?string}
     */
    public function classify(?string $url, ?string $referrer): array
    {
        $query = [];
        parse_str((string) parse_url((string) $url, PHP_URL_QUERY), $query);
        $utm = fn (string $key) => ($v = trim((string) ($query[$key] ?? ''))) === '' ? null : Str::limit($v, 180, '');
        $utmSource = $utm('utm_source');
        $utmMedium = $utm('utm_medium');
        $utmCampaign = $utm('utm_campaign');
        $utmContent = $utm('utm_content');
        $host = $this->host($referrer);

        $result = fn (string $source, ?string $platform = null) => [
            'source' => $source,
            'platform' => $platform,
            'referrer_host' => $host,
            'utm_source' => $utmSource,
            'utm_medium' => $utmMedium,
            'utm_campaign' => $utmCampaign,
            'utm_content' => $utmContent,
        ];

        // 0. Ad click ids.
        foreach ((array) config('analytics.paid_click_ids') as $param => $platform) {
            if (trim((string) ($query[$param] ?? '')) !== '') {
                return $result('paid', $platform ?? $this->platformForUtm(Str::lower((string) $utmSource)));
            }
        }

        // 1. UTM tags.
        if ($utmSource !== null || $utmMedium !== null) {
            $src = Str::lower((string) $utmSource);
            $medium = Str::lower((string) $utmMedium);
            $platform = $this->platformForUtm($src) ?? ($src !== '' ? $this->platformForHost($this->host('https://'.$src)) : null);
            $mediumClass = $this->classForMedium($medium);

            if ($mediumClass === 'paid') {
                return $result('paid', $platform);
            }
            if ($platform !== null) {
                return $result('social', $platform);
            }
            if ($mediumClass !== null) {
                return $result($mediumClass);
            }
            if ($src !== '') {
                $byHost = $this->classForHost($this->host('https://'.$src));
                if ($byHost !== null) {
                    return $result($byHost[0], $byHost[1]);
                }

                return $result('referral');
            }
        }

        // 2. Referrer.
        if ($host !== null && ! $this->isOwnHost($host)) {
            $byHost = $this->classForHost($host);

            return $byHost !== null ? $result($byHost[0], $byHost[1]) : $result('referral');
        }

        // 3. Facebook click id without a referrer (in-app browsers strip it).
        if (isset($query['fbclid']) && $host === null) {
            return $result('social', 'facebook');
        }

        return $result('direct');
    }

    /** Lower-case host without "www." and a trailing dot; Android app referrers ("android-app://com.x") keep the package. */
    public function host(?string $referrer): ?string
    {
        $referrer = trim((string) $referrer);
        if ($referrer === '') {
            return null;
        }
        $host = parse_url($referrer, PHP_URL_HOST);
        if (! is_string($host) || $host === '') {
            return null;
        }
        $host = rtrim(Str::lower($host), '.');

        return Str::startsWith($host, 'www.') ? substr($host, 4) : $host;
    }

    public function isOwnHost(string $host): bool
    {
        foreach ((array) config('analytics.own_hosts') as $own) {
            $own = Str::lower($own);
            if ($host === $own || $host === preg_replace('/^www\./', '', $own) || Str::endsWith($host, '.'.$own)) {
                return true;
            }
        }

        return false;
    }

    /** @return array{0: string, 1: ?string}|null */
    private function classForHost(?string $host): ?array
    {
        if ($host === null) {
            return null;
        }
        if (($platform = $this->platformForHost($host)) !== null) {
            return ['social', $platform];
        }
        foreach (['email' => 'email_hosts', 'ai' => 'ai_hosts', 'organic_search' => 'search_hosts'] as $class => $key) {
            foreach ((array) config("analytics.{$key}") as $pattern) {
                if ($this->hostMatches($host, $pattern)) {
                    return [$class, null];
                }
            }
        }

        return null;
    }

    private function platformForHost(?string $host): ?string
    {
        if ($host === null) {
            return null;
        }
        foreach ($this->allPlatforms() as $key => $platform) {
            foreach ((array) $platform['hosts'] as $pattern) {
                if ($this->hostMatches($host, $pattern)) {
                    return $key;
                }
            }
        }

        return null;
    }

    private function platformForUtm(string $source): ?string
    {
        if ($source === '') {
            return null;
        }
        foreach ($this->allPlatforms() as $key => $platform) {
            if (in_array($source, (array) $platform['utm'], true)) {
                return $key;
            }
        }

        return null;
    }

    private function classForMedium(string $medium): ?string
    {
        if ($medium === '') {
            return null;
        }
        foreach ((array) config('analytics.utm_medium_classes') as $class => $values) {
            if (in_array($medium, (array) $values, true)) {
                return $class;
            }
        }

        return null;
    }

    /** "google." matches google.com, google.co.uk…; other patterns match the host or any subdomain of it. */
    private function hostMatches(string $host, string $pattern): bool
    {
        $pattern = Str::lower($pattern);
        if (Str::endsWith($pattern, '.')) {
            return Str::startsWith($host, $pattern) || Str::contains($host, '.'.$pattern);
        }

        return $host === $pattern || Str::endsWith($host, '.'.$pattern);
    }

    /** @return array<string, array{label: string, hosts: list<string>, utm: list<string>}> */
    private function allPlatforms(): array
    {
        return (array) config('analytics.platforms') + (array) config('analytics.other_social');
    }

    /** Social platform keys with their own analytics page. */
    public static function platformKeys(): array
    {
        return array_keys((array) config('analytics.platforms'));
    }

    public static function platformLabel(?string $key): string
    {
        return (string) (config("analytics.platforms.{$key}.label") ?? config("analytics.other_social.{$key}.label") ?? Str::headline((string) $key));
    }
}
