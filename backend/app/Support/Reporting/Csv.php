<?php

namespace App\Support\Reporting;

/**
 * Excel-ready CSV used by every report export: UTF-8 with a byte-order mark,
 * every cell quoted, and text that would run as a formula made inert.
 */
final class Csv
{
    /** @param list<list<string|int|float|null>> $rows */
    public static function document(array $rows): string
    {
        return "\u{FEFF}".implode('', array_map(self::line(...), $rows));
    }

    /** @param list<string|int|float|null> $cells */
    public static function line(array $cells): string
    {
        return implode(',', array_map(fn ($c) => '"'.str_replace('"', '""', (string) $c).'"', $cells))."\n";
    }

    /** A leading = + - @ (or tab / CR) would run as a formula in Excel. */
    public static function text(?string $value): string
    {
        $value = (string) $value;

        return $value !== '' && in_array($value[0], ['=', '+', '-', '@', "\t", "\r"], true) ? "'".$value : $value;
    }
}
