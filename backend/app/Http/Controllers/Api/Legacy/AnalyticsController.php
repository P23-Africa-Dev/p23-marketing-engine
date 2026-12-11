<?php

namespace App\Http\Controllers\Api\Legacy;

use App\Http\Controllers\Controller;
use App\Legacy\BridgeClient;
use App\Legacy\Sync\LegacySyncService;
use App\Models\Legacy\LegacyPageVisit;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Applications › Click reports and the African Expansion Guide report,
 * both computed from the mirrored page_visits table.
 */
class AnalyticsController extends Controller
{
    public const EXPANSION_VISIT_ROUTE = 'African_Expansion_Landing_Page';

    public const EXPANSION_DOWNLOAD_ROUTE = 'African_Expansion_Guide_Download';

    private const PERIODS = 'all,today,yesterday,7days,30days,this_month,last_month,custom';

    // ---- Click reports -----------------------------------------------------

    public function clicks(Request $request): JsonResponse
    {
        $this->validateClickFilters($request);

        $base = fn () => $this->period(LegacyPageVisit::query(), $request);
        $metrics = $base()->selectRaw('COUNT(*) as total_visits,
                SUM(CASE WHEN is_unique_visitor = 1 THEN 1 ELSE 0 END) as unique_visitors,
                COUNT(DISTINCT route_name) as total_pages,
                AVG(time_on_page) as avg_time_on_page')->first();

        $top = fn (string $column, int $limit, array $extra = []) => $base()
            ->whereNotNull($column)->where($column, '!=', '')
            ->select(array_merge([$column], $extra, [DB::raw('COUNT(*) as total')]))
            ->groupBy(array_merge([$column], $extra))->orderByDesc('total')->limit($limit)->get();

        $page = $this->clickFilters($base(), $request)
            ->orderByDesc('legacy_created_at')->orderByDesc('legacy_id')
            ->paginate(min(100, max(1, (int) $request->integer('per_page', 25))))->withQueryString();

        $since = now()->subDays(13)->startOfDay();
        $daily = LegacyPageVisit::query()->where('legacy_created_at', '>=', $since)
            ->selectRaw('DATE(legacy_created_at) as day, COUNT(*) as total, SUM(CASE WHEN is_unique_visitor = 1 THEN 1 ELSE 0 END) as unique_count')
            ->groupBy('day')->orderBy('day')->get()->keyBy('day');

        return response()->json(['data' => [
            'summary' => [
                'total_visits' => (int) ($metrics->total_visits ?? 0),
                'unique_visitors' => (int) ($metrics->unique_visitors ?? 0),
                'total_pages' => (int) ($metrics->total_pages ?? 0),
                'avg_time_on_page' => $metrics->avg_time_on_page !== null ? round((float) $metrics->avg_time_on_page, 1) : null,
            ],
            'devices' => $base()->select('device_type', DB::raw('COUNT(*) as total'))->groupBy('device_type')->pluck('total', 'device_type'),
            'top_pages' => $top('route_name', 20, ['page_title']),
            'top_countries' => $top('country', 20),
            'top_cities' => $top('city', 20, ['country'])->reject(fn ($r) => $r->city === 'Unknown')->values(),
            'browsers' => $top('browser', 8),
            'daily' => collect(range(13, 0))->map(function ($ago) use ($daily) {
                $day = now()->subDays($ago)->toDateString();

                return ['date' => $day, 'total' => (int) ($daily[$day]->total ?? 0), 'unique' => (int) ($daily[$day]->unique_count ?? 0)];
            })->values(),
            'filters' => [
                'countries' => LegacyPageVisit::query()->whereNotNull('country')->where('country', '!=', '')->distinct()->orderBy('country')->limit(200)->pluck('country'),
                'device_types' => LegacyPageVisit::query()->whereNotNull('device_type')->distinct()->orderBy('device_type')->pluck('device_type'),
                'page_routes' => LegacyPageVisit::query()->whereNotNull('route_name')->distinct()->orderBy('route_name')->limit(200)->pluck('route_name'),
                'browsers' => LegacyPageVisit::query()->whereNotNull('browser')->distinct()->orderBy('browser')->limit(50)->pluck('browser'),
            ],
            'visits' => [
                'data' => collect($page->items())->map(fn (LegacyPageVisit $v) => $this->visitArray($v))->all(),
                'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $page->total()],
            ],
        ]]);
    }

    public function exportClicks(Request $request): StreamedResponse
    {
        $this->validateClickFilters($request);
        $query = $this->clickFilters($this->period(LegacyPageVisit::query(), $request), $request)->orderByDesc('legacy_created_at');

        return $this->csv('page_visits_'.now()->format('Y-m-d_H-i-s').'.csv',
            ['ID', 'Page', 'Page Title', 'URL', 'Device Type', 'IP Address', 'Country', 'City', 'Browser', 'Platform', 'Referrer', 'Unique Visitor', 'Time on Page (seconds)', 'Visit Date'],
            $query,
            fn (LegacyPageVisit $v) => [
                $v->legacy_id, str_replace('_', ' ', (string) $v->route_name), $v->page_title, $v->page_url, ucfirst((string) $v->device_type),
                $v->ip_address, $v->country, $v->city, trim($v->browser.' '.$v->browser_version), trim($v->platform.' '.$v->platform_version),
                $v->referrer, $v->is_unique_visitor ? 'Yes' : 'No', $v->time_on_page, $v->legacy_created_at?->format('Y-m-d H:i:s'),
            ]);
    }

    /**
     * Runs analytics:backfill-countries on the old site, then pulls the
     * updated rows so the report reflects them straight away.
     */
    public function backfillCountries(Request $request): JsonResponse
    {
        $limit = (int) ($request->validate(['limit' => ['nullable', 'integer', 'min:1', 'max:500']])['limit'] ?? 50);

        $response = app(BridgeClient::class)->as($request->user())->post('clicks/backfill-countries', ['limit' => $limit]);

        try {
            app(LegacySyncService::class)->reconcile('page_visits');
        } catch (\Throwable $e) {
            report($e); // the next scheduled reconcile will catch up
        }

        return response()->json([
            'message' => 'Country data updated. '.((int) ($response['remaining'] ?? 0)).' visit(s) still without a country.',
            'data' => ['processed' => $response['processed'] ?? $limit, 'remaining' => $response['remaining'] ?? null],
        ]);
    }

    // ---- African Expansion guide -------------------------------------------

    public function expansion(Request $request): JsonResponse
    {
        $this->validatePeriod($request);
        $base = fn () => $this->period(LegacyPageVisit::query(), $request)->whereIn('route_name', [self::EXPANSION_VISIT_ROUTE, self::EXPANSION_DOWNLOAD_ROUTE]);

        $countriesFor = fn (string $route) => $base()->where('route_name', $route)->whereNotNull('country')->where('country', '!=', '')->distinct()->count('country');

        $visitCase = "SUM(CASE WHEN route_name = '".self::EXPANSION_VISIT_ROUTE."' THEN 1 ELSE 0 END)";
        $downloadCase = "SUM(CASE WHEN route_name = '".self::EXPANSION_DOWNLOAD_ROUTE."' THEN 1 ELSE 0 END)";

        $page = $base()->orderByDesc('legacy_created_at')->orderByDesc('legacy_id')
            ->paginate(min(100, max(1, (int) $request->integer('per_page', 25))))->withQueryString();

        return response()->json(['data' => [
            'summary' => [
                'visits' => $base()->where('route_name', self::EXPANSION_VISIT_ROUTE)->count(),
                'downloads' => $base()->where('route_name', self::EXPANSION_DOWNLOAD_ROUTE)->count(),
                'visit_countries' => $countriesFor(self::EXPANSION_VISIT_ROUTE),
                'download_countries' => $countriesFor(self::EXPANSION_DOWNLOAD_ROUTE),
            ],
            'countries' => $base()->selectRaw("country, {$visitCase} as visits, {$downloadCase} as downloads")
                ->groupBy('country')->orderByRaw("({$visitCase} + {$downloadCase}) DESC")->get()
                ->map(fn ($r) => ['country' => filled($r->country) ? $r->country : 'Unknown', 'visits' => (int) $r->visits, 'downloads' => (int) $r->downloads])
                ->values(),
            'activity' => [
                'data' => collect($page->items())->map(fn (LegacyPageVisit $v) => $this->visitArray($v) + [
                    'type' => $v->route_name === self::EXPANSION_DOWNLOAD_ROUTE ? 'download' : 'visit',
                ])->all(),
                'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $page->total()],
            ],
        ]]);
    }

    public function exportExpansion(Request $request): StreamedResponse
    {
        $this->validatePeriod($request);
        $query = $this->period(LegacyPageVisit::query(), $request)
            ->whereIn('route_name', [self::EXPANSION_VISIT_ROUTE, self::EXPANSION_DOWNLOAD_ROUTE])
            ->orderByDesc('legacy_created_at');

        return $this->csv('african_expansion_guide_'.now()->format('Y-m-d_H-i-s').'.csv',
            ['ID', 'Type', 'Page Title', 'Device', 'IP Address', 'Country', 'City', 'Browser', 'Date'],
            $query,
            fn (LegacyPageVisit $v) => [
                $v->legacy_id, $v->route_name === self::EXPANSION_DOWNLOAD_ROUTE ? 'Guide open' : 'Visit', $v->page_title,
                ucfirst((string) $v->device_type), $v->ip_address, $v->country, $v->city,
                trim($v->browser.' '.$v->browser_version), $v->legacy_created_at?->format('Y-m-d H:i:s'),
            ]);
    }

    // ---- helpers -----------------------------------------------------------

    private function validatePeriod(Request $request): void
    {
        $request->validate([
            'period' => ['nullable', 'in:'.self::PERIODS],
            'start_date' => ['nullable', 'required_if:period,custom', 'date'],
            'end_date' => ['nullable', 'required_if:period,custom', 'date', 'after_or_equal:start_date'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);
    }

    private function validateClickFilters(Request $request): void
    {
        $this->validatePeriod($request);
        $request->validate([
            'device_type' => ['nullable', 'string', 'max:32'],
            'country' => ['nullable', 'string', 'max:100'],
            'page_route' => ['nullable', 'string', 'max:255'],
            'browser' => ['nullable', 'string', 'max:64'],
            'search' => ['nullable', 'string', 'max:200'],
        ]);
    }

    /**
     * @param  Builder<LegacyPageVisit>  $q
     * @return Builder<LegacyPageVisit>
     */
    private function period(Builder $q, Request $request): Builder
    {
        match ($request->string('period', 'all')->toString()) {
            'today' => $q->where('legacy_created_at', '>=', now()->startOfDay()),
            'yesterday' => $q->whereBetween('legacy_created_at', [now()->subDay()->startOfDay(), now()->subDay()->endOfDay()]),
            '7days' => $q->where('legacy_created_at', '>=', now()->subDays(7)),
            '30days' => $q->where('legacy_created_at', '>=', now()->subDays(30)),
            'this_month' => $q->where('legacy_created_at', '>=', now()->startOfMonth()),
            'last_month' => $q->whereBetween('legacy_created_at', [now()->subMonthNoOverflow()->startOfMonth(), now()->subMonthNoOverflow()->endOfMonth()]),
            'custom' => $request->filled(['start_date', 'end_date'])
                ? $q->whereBetween('legacy_created_at', [Carbon::parse($request->string('start_date'))->startOfDay(), Carbon::parse($request->string('end_date'))->endOfDay()])
                : null,
            default => null,
        };

        return $q;
    }

    /**
     * @param  Builder<LegacyPageVisit>  $q
     * @return Builder<LegacyPageVisit>
     */
    private function clickFilters(Builder $q, Request $request): Builder
    {
        foreach (['device_type' => 'device_type', 'country' => 'country', 'page_route' => 'route_name', 'browser' => 'browser'] as $param => $column) {
            if ($request->filled($param) && $request->string($param)->toString() !== 'all') {
                $q->where($column, $request->string($param)->toString());
            }
        }

        if ($request->filled('search')) {
            $term = '%'.addcslashes($request->string('search')->trim()->toString(), '%_\\').'%';
            $q->where(fn (Builder $w) => $w->where('route_name', 'like', $term)->orWhere('page_title', 'like', $term)
                ->orWhere('country', 'like', $term)->orWhere('city', 'like', $term)->orWhere('ip_address', 'like', $term));
        }

        return $q;
    }

    /**
     * @return array<string, mixed>
     */
    private function visitArray(LegacyPageVisit $v): array
    {
        return [
            'id' => $v->legacy_id,
            'route_name' => $v->route_name,
            'page_title' => $v->page_title,
            'page_url' => $v->page_url,
            'device_type' => $v->device_type,
            'ip_address' => $v->ip_address,
            'browser' => trim($v->browser.' '.$v->browser_version) ?: null,
            'country' => $v->country,
            'city' => $v->city,
            'is_unique_visitor' => (bool) $v->is_unique_visitor,
            'created_at' => $v->legacy_created_at?->toIso8601String(),
        ];
    }

    /**
     * @param  list<string>  $header
     * @param  Builder<LegacyPageVisit>  $query
     */
    private function csv(string $filename, array $header, Builder $query, callable $row): StreamedResponse
    {
        return response()->streamDownload(function () use ($header, $query, $row) {
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF");
            fputcsv($out, $header);
            $query->chunk(1000, function ($visits) use ($out, $row) {
                foreach ($visits as $v) {
                    fputcsv($out, $row($v));
                }
            });
            fclose($out);
        }, $filename, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }
}
