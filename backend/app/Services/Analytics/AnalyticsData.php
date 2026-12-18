<?php

namespace App\Services\Analytics;

use App\Models\Legacy\LegacySyncState;
use App\Models\User;
use App\Services\Crm\CrmLeadService;
use App\Services\Dashboard\ExecutiveDashboardService as Fmt;
use App\Support\CustomerEngines;
use App\Support\Reporting\ReportingPeriod;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Shared reads for the analytics services: the reporting window, web
 * sessions, CRM leads with their matched visit, and formatting. Everything is
 * computed from stored records; nothing is estimated.
 */
class AnalyticsData
{
    /** @var list<string>|null */
    private ?array $lostSlugCache = null;

    /** @var array<string, string>|null */
    private ?array $titleCache = null;

    public function __construct(private readonly CrmLeadService $crm) {}

    /** 1y (the last 12 months) is the default on the Analytics page. */
    public const RANGES = ['7d', '30d', '90d', '1y', 'all'];

    public function period(string $range, ?CarbonImmutable $cutoff = null): ReportingPeriod
    {
        if ($range === 'all') {
            $first = DB::table('web_sessions')->min('started_at')
                ?? DB::table('legacy_page_visits')->whereNull('deleted_at')->min('legacy_created_at');

            return ReportingPeriod::allTime($first ? CarbonImmutable::parse($first, 'UTC') : ($cutoff ?? CarbonImmutable::now('UTC')), $cutoff);
        }

        return ReportingPeriod::fromKey($range, $cutoff);
    }

    /** Sessions that started in [start, end). */
    public function sessions(CarbonImmutable $start, CarbonImmutable $end): Builder
    {
        return DB::table('web_sessions')
            ->where('started_at', '>=', $start->format('Y-m-d H:i:s'))
            ->where('started_at', '<', $end->format('Y-m-d H:i:s'));
    }

    /**
     * Totals for a set of sessions.
     *
     * @return array{sessions: int, visitors: int, views: int, bounces: int, engaged: int, highIntent: int, engagedHighIntent: int, seconds: int, measured: int}
     */
    public function totals(Builder $sessions): array
    {
        $row = (clone $sessions)->selectRaw('COUNT(*) AS sessions, COUNT(DISTINCT visitor_key) AS visitors, COALESCE(SUM(page_views),0) AS views,
            COALESCE(SUM(CASE WHEN page_views = 1 THEN 1 ELSE 0 END),0) AS bounces,
            COALESCE(SUM(CASE WHEN engaged = 1 THEN 1 ELSE 0 END),0) AS engaged,
            COALESCE(SUM(CASE WHEN high_intent = 1 THEN 1 ELSE 0 END),0) AS high_intent,
            COALESCE(SUM(CASE WHEN engaged = 1 AND high_intent = 1 THEN 1 ELSE 0 END),0) AS engaged_high_intent,
            COALESCE(SUM(measured_seconds),0) AS seconds, COALESCE(SUM(measured_views),0) AS measured')->first();

        return [
            'sessions' => (int) $row->sessions, 'visitors' => (int) $row->visitors, 'views' => (int) $row->views,
            'bounces' => (int) $row->bounces, 'engaged' => (int) $row->engaged, 'highIntent' => (int) $row->high_intent,
            'engagedHighIntent' => (int) $row->engaged_high_intent, 'seconds' => (int) $row->seconds, 'measured' => (int) $row->measured,
        ];
    }

    /** Sessions that viewed a page at any point (for "actions ÷ sessions that saw the page"). */
    public function sessionsViewing(Builder $sessions, string $route): int
    {
        $escaped = str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $route);

        return (clone $sessions)->whereRaw("routes LIKE ? ESCAPE '!'", ['%"'.$escaped.'"%'])->count();
    }

    /** Raw page views in the window and how many of them were left out as bots. */
    public function botViews(CarbonImmutable $start, CarbonImmutable $end, int $humanViews): int
    {
        $all = DB::table('legacy_page_visits')->whereNull('deleted_at')
            ->where('legacy_created_at', '>=', $start->format('Y-m-d H:i:s'))
            ->where('legacy_created_at', '<', $end->format('Y-m-d H:i:s'))->count();

        return max(0, $all - $humanViews);
    }

    /**
     * Every lead the user may see, with the fields analytics needs; meta decoded,
     * acquired_at = real arrival date, budget in GBP.
     *
     * @return Collection<int, object>
     */
    public function leads(User $user): Collection
    {
        return $this->crm->visibleLeads($user)->toBase()
            ->get(['id', 'source', 'capture_method', 'channel', 'status', 'engine', 'budget_amount', 'budget_currency', 'meta', 'acquired_at', 'created_at'])
            ->map(function ($l) {
                $l->meta = is_array($l->meta) ? $l->meta : (json_decode((string) $l->meta, true) ?: []);
                $l->acquired_at = CarbonImmutable::parse($l->acquired_at ?? $l->created_at, 'UTC');
                $l->budget_gbp = $l->budget_amount !== null ? CustomerEngines::toGbp((float) $l->budget_amount, $l->budget_currency ?: 'GBP') : 0.0;
                $l->visit = (array) ($l->meta['web_visit'] ?? []);
                $l->lost = in_array($l->status, $this->lostSlugs(), true);

                return $l;
            });
    }

    /** @return list<string> */
    private function lostSlugs(): array
    {
        return $this->lostSlugCache ??= $this->crm->labels()->where('is_lost', true)->pluck('slug')->all();
    }

    /** Leads that arrived in [start, end). */
    public function between(Collection $leads, CarbonImmutable $start, CarbonImmutable $end): Collection
    {
        return $leads->filter(fn ($l) => $l->acquired_at->gte($start) && $l->acquired_at->lt($end))->values();
    }

    public function isWebsiteLead(object $lead): bool
    {
        return in_array($lead->capture_method, (array) config('analytics.website_capture_methods'), true);
    }

    /** Stated budgets of leads that are not lost, in GBP. */
    public function pipeline(Collection $leads): float
    {
        return (float) $leads->reject(fn ($l) => $l->lost)->sum('budget_gbp');
    }

    /** Engine key of a page (config analytics.engine_routes), or null for General. */
    public function engineOf(?string $route): ?string
    {
        foreach ((array) config('analytics.engine_routes') as $engine => $pattern) {
            if ($route !== null && preg_match($pattern, $route)) {
                return $engine;
            }
        }

        return null;
    }

    public function engineLabel(?string $engine): string
    {
        return $engine ? CustomerEngines::label($engine) : (string) config('analytics.general_engine_label', 'General');
    }

    /** Readable page name: the website's own page title, else the route prettified. */
    public function pageTitles(): array
    {
        return $this->titleCache ??= DB::table('web_sessions')->whereNotNull('entry_route')
            ->selectRaw('entry_route, MAX(entry_title) AS title')->groupBy('entry_route')
            ->pluck('title', 'entry_route')->all();
    }

    public function pageTitle(?string $route): string
    {
        if ($route === null || $route === '') {
            return 'Unknown page';
        }
        $title = trim((string) ($this->pageTitles()[$route] ?? ''));

        return $title !== '' ? $title : Str::headline(str_replace('_Page', '', $route));
    }

    public function sourceLabel(string $source): string
    {
        return $source === 'unknown' ? 'Not matched' : (string) (config("analytics.sources.{$source}.label") ?? Str::headline($source));
    }

    /** When the website's page visits were last pulled in (null when never). */
    public function lastSyncedAt(): ?CarbonImmutable
    {
        $at = LegacySyncState::query()->where('resource', 'page_visits')->value('last_reconciled_at');

        return $at ? CarbonImmutable::parse($at, 'UTC') : null;
    }

    // ---- formatting ---------------------------------------------------------

    public static function num(float|int $n): string
    {
        return number_format(round($n));
    }

    /** a ÷ b as a percentage with 2 decimals (0 when b is 0). */
    public static function rate(float|int $a, float|int $b): float
    {
        return $b > 0 ? round(100 * $a / $b, 2) : 0.0;
    }

    public static function pct(float $value): string
    {
        return Fmt::percent($value);
    }

    public static function gbp(float $amount): string
    {
        return Fmt::gbp($amount);
    }

    /** Change in percent vs the previous window, or null when the window has none ("All time"). */
    public static function delta(ReportingPeriod $period, float|int $current, float|int $previous): ?float
    {
        return $period->hasPrevious() ? Fmt::delta($current, $previous) : null;
    }

    /** 75 → "1m 15s", 42 → "42s". */
    public static function duration(float|int $seconds): string
    {
        $seconds = (int) round($seconds);

        return $seconds >= 60 ? intdiv($seconds, 60).'m '.str_pad((string) ($seconds % 60), 2, '0', STR_PAD_LEFT).'s' : $seconds.'s';
    }

    /**
     * Shares of a total that add up to exactly 100 (largest takes the rounding).
     *
     * @param  array<string, int|float>  $values
     * @return array<string, float>
     */
    public static function shares(array $values): array
    {
        return Fmt::shares($values);
    }

    /** "Synced 3 min ago" / "Not synced yet". */
    public static function syncedLabel(?CarbonImmutable $at, ?CarbonImmutable $now = null): string
    {
        if ($at === null) {
            return 'Not synced yet';
        }
        $minutes = (int) $at->diffInMinutes($now ?? CarbonImmutable::now('UTC'), true);

        return match (true) {
            $minutes < 1 => 'Synced just now',
            $minutes < 60 => "Synced {$minutes} min ago",
            $minutes < 1440 => 'Synced '.intdiv($minutes, 60).' h ago',
            default => 'Synced '.intdiv($minutes, 1440).' d ago',
        };
    }
}
