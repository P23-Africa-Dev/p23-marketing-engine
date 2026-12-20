<?php

declare(strict_types=1);

namespace App\Support\Reporting;

/**
 * Number formatting shared by every report (dashboard, analytics, exports),
 * so a change or a share is computed and written the same way everywhere.
 */
final class Format
{
    /** 100 × (current − prior) / prior, 2 decimals; ±100 from zero, 0 when both are zero. */
    public static function delta(float|int $current, float|int $prior): float
    {
        if ((float) $prior == 0.0) {
            return (float) $current == 0.0 ? 0.0 : ((float) $current > 0 ? 100.0 : -100.0);
        }

        return round(100 * ($current - $prior) / abs($prior), 2);
    }

    /** The same change as a whole number; 100 from zero, 0 when both are zero. */
    public static function wholeDelta(int $current, int $prior): int
    {
        if ($prior === 0) {
            return $current > 0 ? 100 : 0;
        }

        return (int) round((($current - $prior) / $prior) * 100);
    }

    /**
     * Percentages of the total rounded to 2 decimals, the rounding residual
     * going to the largest value so they add up to exactly 100 (or all 0).
     *
     * @param  array<string, float|int>  $values
     * @return array<string, float>
     */
    public static function shares(array $values): array
    {
        $total = array_sum($values);
        if ($total <= 0) {
            return array_map(fn () => 0.0, $values);
        }
        $shares = array_map(fn ($v) => round(100 * $v / $total, 2), $values);
        $largest = array_keys($values, max($values))[0];
        $shares[$largest] = round($shares[$largest] + (100 - array_sum($shares)), 2);

        return $shares;
    }

    /** Pounds sterling, whole units: £1,234 / -£50. */
    public static function gbp(float|int $amount): string
    {
        return ($amount < 0 ? '-' : '').'£'.number_format(abs(round($amount)));
    }

    /** +£1,234 / -£50 / £0. */
    public static function signedGbp(float|int $amount): string
    {
        return ($amount > 0 ? '+' : '').self::gbp($amount);
    }

    /** 12.5 → "12.5%", 12.0 → "12%". */
    public static function percent(float $value): string
    {
        return rtrim(rtrim(number_format($value, 2, '.', ''), '0'), '.').'%';
    }

    /** +12.5% / -3% / 0%. */
    public static function signedPercent(float $value): string
    {
        return ($value > 0 ? '+' : '').self::percent($value);
    }
}
