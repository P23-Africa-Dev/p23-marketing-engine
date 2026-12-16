<?php

namespace App\Support\Reporting;

use Illuminate\Support\Str;

/**
 * Maps a country (name or ISO code, as typed on the website) to a reporting
 * region from config/reporting.php. Unlisted countries are "Other"; a blank
 * country is "Unknown".
 */
final class RegionResolver
{
    /** @var array<string, array{0: string, 1: string}>|null code or lower-case name => [region, country name] */
    private static ?array $index = null;

    /** @return array{0: string, 1: ?string} [region, country name] */
    public static function resolve(?string $country): array
    {
        $raw = trim((string) $country);
        if ($raw === '') {
            return ['Unknown', null];
        }
        $index = self::index();
        $key = Str::lower($raw);
        $alias = config('reporting.country_aliases')[$key] ?? null;

        return $index[strtoupper($alias ?? '')] ?? $index[strtoupper($raw)] ?? $index[$key] ?? ['Other', $raw];
    }

    public static function flush(): void
    {
        self::$index = null;
    }

    /** @return array<string, array{0: string, 1: string}> */
    private static function index(): array
    {
        if (self::$index !== null) {
            return self::$index;
        }
        $index = [];
        foreach ((array) config('reporting.regions') as $region => $countries) {
            foreach ($countries as $code => $name) {
                $index[strtoupper($code)] = [$region, $name];
                $index[Str::lower($name)] = [$region, $name];
            }
        }

        return self::$index = $index;
    }
}
