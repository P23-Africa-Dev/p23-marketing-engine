<?php

namespace App\Support;

use App\Models\Crm\CrmLead;
use Illuminate\Support\Str;

/**
 * P23 Africa's business engines (config/customers.php) and how a deal is
 * attributed to one: the deal's own engine, else its pipeline's, else a
 * keyword match on the pipeline name, else the default engine.
 */
class CustomerEngines
{
    /**
     * @return array<string, array<string, mixed>>
     */
    public static function all(): array
    {
        return (array) config('customers.engines', []);
    }

    /**
     * @return list<string>
     */
    public static function slugs(): array
    {
        return array_keys(self::all());
    }

    public static function isValid(?string $slug): bool
    {
        return $slug !== null && array_key_exists($slug, self::all());
    }

    public static function label(?string $slug): string
    {
        return (string) (self::all()[$slug]['label'] ?? Str::headline((string) $slug));
    }

    public static function default(): string
    {
        $default = (string) config('customers.default_engine', 'b2b_market_entry');

        return self::isValid($default) ? $default : (self::slugs()[0] ?? 'b2b_market_entry');
    }

    /**
     * Accepts a slug or a label ("Paid Programmes") and returns the slug.
     */
    public static function normalize(?string $value): ?string
    {
        if (blank($value)) {
            return null;
        }
        $value = trim((string) $value);
        if (self::isValid($value)) {
            return $value;
        }
        $slug = Str::slug($value, '_');
        if (self::isValid($slug)) {
            return $slug;
        }
        foreach (self::all() as $key => $engine) {
            if (strcasecmp((string) $engine['label'], $value) === 0) {
                return $key;
            }
        }

        return null;
    }

    public static function fromText(?string $text): ?string
    {
        $text = Str::lower((string) $text);
        if ($text === '') {
            return null;
        }
        foreach (self::all() as $slug => $engine) {
            foreach ((array) ($engine['keywords'] ?? []) as $keyword) {
                if (str_contains($text, Str::lower((string) $keyword))) {
                    return $slug;
                }
            }
        }

        return null;
    }

    public static function forLead(CrmLead $lead): string
    {
        return self::normalize($lead->engine)
            ?? self::normalize($lead->pipeline?->engine)
            ?? self::fromText($lead->pipeline?->name)
            ?? self::default();
    }

    public static function billingType(string $engine): string
    {
        return (string) (self::all()[$engine]['billing_type'] ?? 'one_off');
    }

    public static function termMonths(string $engine): ?int
    {
        $months = self::all()[$engine]['term_months'] ?? null;

        return $months ? (int) $months : null;
    }

    public static function toUsd(?float $amount, ?string $currency): float
    {
        if ($amount === null) {
            return 0.0;
        }
        $rate = (float) (config('customers.fx_to_usd')[strtoupper((string) ($currency ?: 'USD'))] ?? 1.0);

        return round($amount * $rate, 2);
    }

    /** Any currency to British pounds, through the same USD rate table. */
    public static function toGbp(?float $amount, ?string $currency): float
    {
        if ($amount === null) {
            return 0.0;
        }
        $gbp = (float) (config('customers.fx_to_usd')['GBP'] ?? 1.0) ?: 1.0;
        $currency = strtoupper((string) ($currency ?: 'USD'));

        return $currency === 'GBP' ? round($amount, 2) : round(self::toUsd($amount, $currency) / $gbp, 2);
    }
}
