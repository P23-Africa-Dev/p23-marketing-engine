<?php

namespace App\Support\Settings;

use Illuminate\Validation\ValidationException;

/**
 * Cleans one submitted value against its registry field, or throws a
 * ValidationException with a plain message. Fixed-key maps keep their keys:
 * a missing key falls back to its default.
 */
class SettingValidator
{
    private const MAX_ITEMS = 300;

    private const MAX_TEXT = 120;

    public static function clean(array $field, mixed $value, mixed $default): mixed
    {
        return match ($field['type']) {
            'int' => self::int($field, $value),
            'money' => self::number($field, $value, 2),
            'bool' => self::bool($value),
            'select' => self::select($field, $value),
            'multiselect' => self::multiselect($field, $value),
            'list' => self::list($field, $value),
            'number_map' => self::numberMap($field, $value, (array) $default),
            'text_map' => self::textMap($field, $value),
            'list_map' => self::listMap($field, $value, (array) $default),
            'label_colors' => self::labelColors($value, (array) $default),
            'engines' => self::engines($value, (array) $default),
            default => self::fail('This setting can\'t be changed here.'),
        };
    }

    /**
     * Rules between fields of a group. Gets the group's full set of values
     * (submitted ones over current ones).
     *
     * @return array<string, array<int, string>>
     */
    public static function crossCheck(string $group, array $values): array
    {
        $errors = [];
        if ($group === 'hot_leads') {
            $t = (array) ($values['reporting.hot_leads.temperatures'] ?? []);
            if (($t['Hot'] ?? 0) < ($t['Warm'] ?? 0) || ($t['Warm'] ?? 0) < ($t['Moderate'] ?? 0)) {
                $errors['reporting.hot_leads.temperatures'] = ['Hot must be at least Warm, and Warm at least Moderate.'];
            }
        }
        if ($group === 'intake') {
            $from = (float) ($values['customers.intake.budget_routes.consultation_from'] ?? 0);
            $above = (float) ($values['customers.intake.budget_routes.discovery_above'] ?? 0);
            if ($from > $above) {
                $errors['customers.intake.budget_routes.consultation_from'] = ['The consultation amount can\'t be above the discovery-call amount.'];
            }
        }
        if ($group === 'engines') {
            $fx = (array) ($values['customers.fx_to_usd'] ?? []);
            if ((float) ($fx['USD'] ?? 0) !== 1.0) {
                $errors['customers.fx_to_usd'] = ['USD must stay 1 (it is the base the other rates convert to).'];
            }
            if (! array_key_exists((string) ($values['customers.default_engine'] ?? ''), (array) ($values['customers.engines'] ?? []))) {
                $errors['customers.default_engine'] = ['Pick one of the engines.'];
            }
        }
        if ($group === 'website_analytics') {
            $hosts = (array) ($values['analytics.own_hosts'] ?? []);
            if ($hosts === []) {
                $errors['analytics.own_hosts'] = ['Keep at least P23\'s main domain.'];
            }
        }

        return $errors;
    }

    // ------------------------------------------------------------------

    private static function int(array $field, mixed $value): int
    {
        if (! is_numeric($value) || (float) $value != (int) $value) {
            self::fail('Enter a whole number.');
        }
        $n = (int) $value;
        self::range($field, $n);

        return $n;
    }

    private static function number(array $field, mixed $value, int $decimals): float|int
    {
        if (! is_numeric($value)) {
            self::fail('Enter a number.');
        }
        $n = round((float) $value, $decimals);
        self::range($field, $n);

        return $n == (int) $n ? (int) $n : $n;
    }

    private static function range(array $field, float|int $n, ?string $prefix = null): void
    {
        $p = $prefix ? "{$prefix}: " : '';
        if (isset($field['min']) && $n < $field['min']) {
            self::fail("{$p}Use at least {$field['min']}.");
        }
        if (isset($field['max']) && $n > $field['max']) {
            self::fail("{$p}Use at most {$field['max']}.");
        }
    }

    private static function bool(mixed $value): bool
    {
        $b = filter_var($value, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
        if ($b === null) {
            self::fail('Choose on or off.');
        }

        return $b;
    }

    private static function select(array $field, mixed $value): string
    {
        $allowed = array_column($field['options'], 'value');
        if (! in_array($value, $allowed, true)) {
            self::fail('Choose one of the options.');
        }

        return (string) $value;
    }

    private static function multiselect(array $field, mixed $value): array
    {
        if (! is_array($value)) {
            self::fail('Choose from the options.');
        }
        $allowed = array_column($field['options'], 'value');
        $clean = array_values(array_unique(array_filter($value, fn ($v) => is_string($v))));
        if (array_diff($clean, $allowed) !== []) {
            self::fail('Choose only from the options.');
        }
        if (count($clean) < ($field['minItems'] ?? 0)) {
            self::fail('Choose at least '.($field['minItems'] ?? 1).'.');
        }

        return $clean;
    }

    private static function list(array $field, mixed $value, ?string $prefix = null): array
    {
        $p = $prefix ? "{$prefix}: " : '';
        if (! is_array($value)) {
            self::fail("{$p}Expected a list.");
        }
        $clean = [];
        foreach ($value as $item) {
            if (! is_string($item) && ! is_numeric($item)) {
                self::fail("{$p}Every entry must be text.");
            }
            $item = trim((string) $item);
            if (! empty($field['lowercase'])) {
                $item = mb_strtolower($item);
            }
            if ($item === '') {
                continue;
            }
            if (mb_strlen($item) > self::MAX_TEXT) {
                self::fail("{$p}\"".mb_substr($item, 0, 20).'…" is too long.');
            }
            if (isset($field['itemPattern']) && ! preg_match($field['itemPattern'], $item)) {
                self::fail("{$p}\"{$item}\" has characters that aren't allowed here.");
            }
            $clean[] = $item;
        }
        $clean = array_values(array_unique($clean));
        if (count($clean) > self::MAX_ITEMS) {
            self::fail("{$p}At most ".self::MAX_ITEMS.' entries.');
        }
        if (count($clean) < ($field['minItems'] ?? 0)) {
            self::fail("{$p}Keep at least ".($field['minItems'] ?? 1).'.');
        }

        return $clean;
    }

    private static function numberMap(array $field, mixed $value, array $default): array
    {
        if (! is_array($value)) {
            self::fail('Expected a value for each item.');
        }
        $labels = collect($field['keys'] ?? [])->pluck('label', 'key');
        $keys = ! empty($field['allowAdd']) ? array_keys($value) : array_keys($default);
        $clean = [];
        foreach ($keys as $key) {
            $key = (string) $key;
            if (! empty($field['allowAdd']) && isset($field['keyPattern']) && ! preg_match($field['keyPattern'], $key)) {
                self::fail("\"{$key}\" isn't a valid code.");
            }
            $raw = $value[$key] ?? $default[$key] ?? null;
            $name = $labels->get($key, $key);
            if (! is_numeric($raw)) {
                self::fail("{$name}: enter a number.");
            }
            $n = ($field['step'] ?? null) === 'any' ? (float) $raw : round((float) $raw, 2);
            self::range($field, $n, $name);
            $clean[$key] = $n == (int) $n && ($field['step'] ?? null) !== 'any' ? (int) $n : $n;
        }

        return $clean;
    }

    private static function textMap(array $field, mixed $value): array
    {
        if (! is_array($value)) {
            self::fail('Expected a name for each key.');
        }
        $clean = [];
        foreach ($value as $key => $text) {
            $key = trim((string) $key);
            if ($key === '') {
                continue;
            }
            if (isset($field['keyPattern']) && ! preg_match($field['keyPattern'], $key)) {
                self::fail("\"{$key}\": use lower-case letters, numbers and _ only.");
            }
            $text = trim((string) $text);
            if ($text === '' || mb_strlen($text) > self::MAX_TEXT) {
                self::fail("{$key}: give a name of up to ".self::MAX_TEXT.' characters.');
            }
            $clean[$key] = $text;
        }

        return $clean;
    }

    private static function listMap(array $field, mixed $value, array $default): array
    {
        if (! is_array($value)) {
            self::fail('Expected a list for each item.');
        }
        $labels = collect($field['keys'])->pluck('label', 'key');
        $clean = [];
        foreach (array_keys($default) as $key) {
            $clean[$key] = self::list($field, $value[$key] ?? $default[$key], $labels->get($key, $key));
        }

        return $clean;
    }

    private static function labelColors(mixed $value, array $default): array
    {
        if (! is_array($value)) {
            self::fail('Expected a name and colour for each item.');
        }
        $clean = [];
        foreach ($default as $key => $item) {
            $label = trim((string) ($value[$key]['label'] ?? $item['label']));
            $color = (string) ($value[$key]['color'] ?? $item['color']);
            self::text($label, 40, (string) $item['label']);
            self::color($color, $label);
            $clean[$key] = ['label' => $label, 'color' => strtolower($color)] + $item;
        }

        return $clean;
    }

    private static function engines(mixed $value, array $default): array
    {
        if (! is_array($value)) {
            self::fail('Expected each engine\'s details.');
        }
        $clean = [];
        foreach ($default as $key => $engine) {
            $in = (array) ($value[$key] ?? []);
            $label = trim((string) ($in['label'] ?? $engine['label']));
            self::text($label, 40, (string) $engine['label']);
            $color = (string) ($in['color'] ?? $engine['color']);
            self::color($color, $label);
            $billing = (string) ($in['billing_type'] ?? $engine['billing_type']);
            if (! in_array($billing, ['one_off', 'term'], true)) {
                self::fail("{$label}: billing must be one-off or term.");
            }
            $months = $in['term_months'] ?? $engine['term_months'];
            if ($billing === 'term') {
                if (! is_numeric($months) || (int) $months < 1 || (int) $months > 60) {
                    self::fail("{$label}: give the term in months (1–60).");
                }
                $months = (int) $months;
            } else {
                $months = null;
            }
            $keywords = self::list(['lowercase' => true, 'itemPattern' => '/^[\pL0-9 &\-]+$/u'], $in['keywords'] ?? $engine['keywords'], $label);
            $clean[$key] = ['label' => $label, 'color' => strtolower($color), 'billing_type' => $billing, 'term_months' => $months, 'keywords' => $keywords] + $engine;
        }

        return $clean;
    }

    private static function text(string $text, int $max, string $name): void
    {
        if ($text === '' || mb_strlen($text) > $max) {
            self::fail("{$name}: give a name of up to {$max} characters.");
        }
    }

    private static function color(string $color, string $name): void
    {
        if (! preg_match('/^#[0-9a-fA-F]{6}$/', $color)) {
            self::fail("{$name}: colour must look like #1a2b3c.");
        }
    }

    private static function fail(string $message): never
    {
        throw ValidationException::withMessages(['value' => [$message]]);
    }
}
