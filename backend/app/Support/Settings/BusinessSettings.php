<?php

namespace App\Support\Settings;

use App\Jobs\RecalculateAfterSettingsChange;
use App\Models\Organization;
use App\Models\Settings\BusinessSetting;
use App\Models\Settings\BusinessSettingChange;
use App\Models\User;
use App\Support\OrgContext;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Settings → Business rules.
 *
 * Saved values are laid over the config of the same key when the app boots
 * (and again in long-running queue workers when a save bumps the version),
 * so the code keeps reading config() and every rule has its config value as
 * the default. A value equal to the default is not stored.
 */
class BusinessSettings
{
    public const VERSION_KEY = 'business-settings:version';

    /** @var array<string, mixed> config defaults, captured before any override */
    private static array $defaults = [];

    /** @var array<string, mixed> raw config at each path a field writes, restored when its saved value is removed */
    private static array $raw = [];

    private static ?int $appliedVersion = null;

    /** Capture the defaults and apply saved values (service provider boot). */
    public static function boot(): void
    {
        self::$defaults = [];
        self::$raw = [];
        foreach (SettingsRegistry::fields() as $key => $field) {
            self::$defaults[$key] = self::readConfig($field);
            foreach (self::paths($field) as $path) {
                self::$raw[$path] = config($path);
            }
        }
        self::$appliedVersion = null;
        self::refresh();
    }

    /** Re-apply when another process saved (cheap: one cache read). */
    public static function refresh(): void
    {
        try {
            $version = (int) Cache::get(self::VERSION_KEY, 0);
        } catch (Throwable) {
            return; // no cache/database yet (composer scripts, CI build, fresh install): config defaults apply
        }
        if (self::$appliedVersion === $version) {
            return;
        }
        $saved = self::saved($version);
        foreach (SettingsRegistry::fields() as $key => $field) {
            if (isset($field['org_column'])) {
                continue;
            }
            if (array_key_exists($key, $saved)) {
                self::writeConfig($field, $saved[$key]);
            } else {
                foreach (self::paths($field) as $path) {
                    if (array_key_exists($path, self::$raw)) {
                        config([$path => self::$raw[$path]]);
                    }
                }
            }
        }
        self::$appliedVersion = $version;
    }

    public static function defaultValue(string $key): mixed
    {
        if (! array_key_exists($key, self::$defaults)) {
            $field = SettingsRegistry::fields()[$key] ?? null;
            self::$defaults[$key] = $field ? self::readConfig($field) : null;
        }

        return self::$defaults[$key];
    }

    public static function value(string $key): mixed
    {
        $field = SettingsRegistry::fields()[$key];
        if (isset($field['org_column'])) {
            $org = self::organization()->{$field['org_column']};

            return $org !== null ? (int) $org : self::defaultValue($key);
        }

        return self::readConfig($field);
    }

    /** The page: every group with its fields, values, defaults and last change. */
    public static function describe(bool $canEdit): array
    {
        $rows = self::rowsByKey();
        $lastChanges = BusinessSettingChange::query()->with('user:id,name')
            ->whereIn('id', BusinessSettingChange::query()->selectRaw('max(id)')->groupBy('group'))
            ->get()->keyBy('group');

        return [
            'canEdit' => $canEdit,
            'groups' => collect(SettingsRegistry::groups())->map(function (array $group) use ($rows, $lastChanges) {
                $last = $lastChanges->get($group['id']);

                return [
                    'id' => $group['id'],
                    'title' => $group['title'],
                    'description' => $group['description'],
                    'icon' => $group['icon'],
                    'recalc' => collect($group['recalc'])->map(fn (string $task) => self::recalcStatus($task))->values(),
                    'lastChange' => $last ? ['by' => $last->user?->name, 'at' => $last->created_at?->toIso8601String()] : null,
                    'fields' => collect($group['fields'])->map(function (array $field) use ($rows) {
                        $key = $field['key'];
                        $default = self::defaultValue($key);
                        $public = Arr::except($field, ['paths', 'transform', 'org_column', 'itemPattern', 'keyPattern']);

                        return $public + [
                            'value' => self::value($key),
                            'default' => $default,
                            'customised' => isset($field['org_column'])
                                ? self::organization()->{$field['org_column']} !== null
                                : $rows->has($key),
                            'itemPattern' => isset($field['itemPattern']) ? trim($field['itemPattern'], '/') : null,
                            'keyPattern' => isset($field['keyPattern']) ? trim($field['keyPattern'], '/') : null,
                        ];
                    })->values(),
                ];
            })->values(),
        ];
    }

    /**
     * Save a group's values (only the keys given). Returns the number of
     * settings that changed.
     *
     * @param  array<string, mixed>  $values
     */
    public static function save(string $groupId, array $values, ?User $user): int
    {
        $group = SettingsRegistry::group($groupId) ?? throw ValidationException::withMessages(['group' => ['Unknown settings group.']]);
        $fields = collect($group['fields'])->keyBy('key');

        $errors = [];
        $clean = [];
        foreach ($values as $key => $value) {
            $field = $fields->get($key);
            if (! $field) {
                $errors[$key] = ['This setting is not part of this group.'];

                continue;
            }
            try {
                $clean[$key] = SettingValidator::clean($field, $value, self::defaultValue($key));
            } catch (ValidationException $e) {
                $errors[$key] = collect($e->errors())->flatten()->all();
            }
        }
        $errors += SettingValidator::crossCheck($groupId, $clean + collect($fields)->mapWithKeys(fn ($f, $k) => [$k => self::value($k)])->all());
        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        $changed = 0;
        DB::transaction(function () use ($clean, $fields, $groupId, $user, &$changed) {
            foreach ($clean as $key => $new) {
                $old = self::value($key);
                if (self::same($old, $new)) {
                    continue;
                }
                self::store($fields->get($key), $new, $user);
                BusinessSettingChange::query()->create([
                    'group' => $groupId, 'key' => $key, 'old_value' => $old, 'new_value' => $new,
                    'user_id' => $user?->id, 'created_at' => now(),
                ]);
                $changed++;
            }
        });

        if ($changed > 0) {
            self::afterChange($group);
        }

        return $changed;
    }

    /** Restore every rule in a group to its default. */
    public static function reset(string $groupId, ?User $user): int
    {
        $group = SettingsRegistry::group($groupId) ?? throw ValidationException::withMessages(['group' => ['Unknown settings group.']]);

        $changed = self::save($groupId, collect($group['fields'])->mapWithKeys(fn ($f) => [$f['key'] => self::defaultValue($f['key'])])->all(), $user);

        // Leave no stored row behind, even one that already equals its default.
        $leftover = BusinessSetting::query()->whereIn('key', array_column($group['fields'], 'key'))->delete();
        if ($changed === 0 && $leftover > 0) {
            self::afterChange($group);
        }

        return $changed;
    }

    /** @return array<int, array<string, mixed>> */
    public static function changes(?string $groupId = null, int $limit = 30): array
    {
        $labels = collect(SettingsRegistry::fields())->map(fn ($f) => $f['label']);

        return BusinessSettingChange::query()->with('user:id,name')
            // Social app key and assignment changes are shown on the Social accounts page instead.
            ->when($groupId, fn ($q) => $q->where('group', $groupId), fn ($q) => $q->whereNotIn('group', ['social_apps', 'social_setup']))
            ->latest('id')->limit($limit)->get()
            ->map(fn (BusinessSettingChange $c) => [
                'id' => $c->id,
                'group' => $c->group,
                'key' => $c->key,
                'label' => $labels->get($c->key, $c->key),
                'old' => $c->old_value,
                'new' => $c->new_value,
                'by' => $c->user?->name,
                'at' => $c->created_at?->toIso8601String(),
            ])->all();
    }

    /** Increment a version counter; works on every cache store (the database store can't increment a missing key). */
    public static function bump(string $key): void
    {
        if (Cache::increment($key) === false) {
            Cache::forever($key, (int) Cache::get($key, 0) + 1);
        }
    }

    public static function recalcStatus(string $task): array
    {
        $status = Cache::get("business-settings:recalc:{$task}");

        return [
            'task' => $task,
            'label' => SettingsRegistry::RECALC_LABELS[$task] ?? $task,
            'state' => $status['state'] ?? 'idle',
            'at' => $status['at'] ?? null,
            'message' => $status['message'] ?? null,
        ];
    }

    public static function markRecalc(string $task, string $state, ?string $message = null): void
    {
        Cache::put("business-settings:recalc:{$task}", ['state' => $state, 'at' => now()->toIso8601String(), 'message' => $message], now()->addDays(30));
    }

    // ------------------------------------------------------------------

    private static function afterChange(array $group): void
    {
        self::bump(self::VERSION_KEY);
        self::refresh();
        // Every report built from these rules is rebuilt on its next view.
        self::bump('analytics:version');
        self::bump('reporting:version');

        foreach ($group['recalc'] as $task) {
            self::markRecalc($task, 'queued');
            RecalculateAfterSettingsChange::dispatch($task);
        }
    }

    private static function store(array $field, mixed $value, ?User $user): void
    {
        $default = self::defaultValue($field['key']);
        if (isset($field['org_column'])) {
            $org = self::organization();
            $org->forceFill([$field['org_column'] => self::same($value, $default) ? null : $value])->save();

            return;
        }
        if (self::same($value, $default)) {
            BusinessSetting::query()->where('key', $field['key'])->delete();

            return;
        }
        BusinessSetting::query()->updateOrCreate(['key' => $field['key']], ['value' => $value, 'updated_by' => $user?->id]);
    }

    /** @return array<string, mixed> */
    private static function saved(int $version): array
    {
        try {
            return Cache::rememberForever("business-settings:values:v{$version}", fn () => BusinessSetting::query()->pluck('value', 'key')->all());
        } catch (Throwable) {
            return []; // table not migrated yet (fresh install, test bootstrap)
        }
    }

    private static function rowsByKey()
    {
        return BusinessSetting::query()->get()->keyBy('key');
    }

    private static function organization(): Organization
    {
        return OrgContext::get() ?? OrgContext::workspace();
    }

    /** @return array<int, string> config paths a field writes */
    private static function paths(array $field): array
    {
        if (isset($field['org_column'])) {
            return [];
        }
        if (isset($field['paths'])) {
            return collect($field['keys'])->map(fn ($k) => str_replace('{key}', $k['key'], $field['paths']))->all();
        }

        return [$field['key']];
    }

    private static function readConfig(array $field): mixed
    {
        if (isset($field['org_column'])) {
            return config($field['key']);
        }
        if (isset($field['paths'])) {
            return collect($field['keys'])->mapWithKeys(fn ($k) => [
                $k['key'] => array_values((array) config(str_replace('{key}', $k['key'], $field['paths']))),
            ])->all();
        }
        $value = config($field['key']);
        if (($field['transform'] ?? null) === 'wildcard_regex') {
            return collect($field['keys'])->mapWithKeys(fn ($k) => [$k['key'] => self::regexToPatterns((string) ($value[$k['key']] ?? ''))])->all();
        }

        return $value;
    }

    private static function writeConfig(array $field, mixed $value): void
    {
        if (isset($field['paths'])) {
            foreach ((array) $value as $k => $list) {
                config([str_replace('{key}', (string) $k, $field['paths']) => array_values((array) $list)]);
            }

            return;
        }
        if (($field['transform'] ?? null) === 'wildcard_regex') {
            $value = collect((array) $value)->map(fn ($patterns) => self::patternsToRegex((array) $patterns))->all();
        }
        config([$field['key'] => $value]);
    }

    /** "/^(Service_Page|Market_Entry.*)$/" → ["Service_Page", "Market_Entry*"] */
    public static function regexToPatterns(string $regex): array
    {
        if (! preg_match('/^\/\^\((.*)\)\$\/[a-z]*$/', $regex, $m)) {
            return [];
        }

        return array_values(array_filter(array_map(fn ($p) => str_replace('.*', '*', $p), explode('|', $m[1]))));
    }

    /** ["Service_Page", "Market_Entry*"] → "/^(Service_Page|Market_Entry.*)$/"; empty list never matches. */
    public static function patternsToRegex(array $patterns): string
    {
        $parts = array_map(fn ($p) => str_replace('\*', '.*', preg_quote((string) $p, '/')), array_values(array_filter($patterns)));

        return $parts === [] ? '/(?!)/' : '/^('.implode('|', $parts).')$/';
    }

    public static function same(mixed $a, mixed $b): bool
    {
        return json_encode(self::normalise($a)) === json_encode(self::normalise($b));
    }

    private static function normalise(mixed $v): mixed
    {
        if (is_array($v)) {
            if (! array_is_list($v)) {
                ksort($v);
            }

            return array_map(fn ($x) => self::normalise($x), $v);
        }
        if (is_int($v) || is_float($v)) {
            return (float) $v;
        }

        return $v;
    }
}
