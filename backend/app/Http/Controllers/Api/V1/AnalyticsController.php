<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\Analytics\AnalyticsData;
use App\Services\Analytics\AnalyticsDetailsService;
use App\Services\Analytics\AnalyticsExport;
use App\Services\Analytics\SocialAnalyticsService;
use App\Services\Analytics\SocialPlatformAnalyticsService;
use App\Services\Analytics\TrafficSourceClassifier;
use App\Services\Analytics\WebsiteAnalyticsService;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * /analytics page: Website tab, Social media tab and each platform's page,
 * with a CSV export of each. ?range=7d|30d|90d|all. Envelope:
 * { success, message, errors, data }. Admins and supervisors only.
 */
class AnalyticsController extends Controller
{
    /** Response format version (bump when fields change; part of the cache key). */
    private const SHAPE = 'a2';

    public function __construct(
        private readonly WebsiteAnalyticsService $website,
        private readonly SocialAnalyticsService $social,
        private readonly SocialPlatformAnalyticsService $platform,
        private readonly AnalyticsExport $export,
    ) {}

    public function website(Request $request): JsonResponse
    {
        return $this->respond($request, 'website', fn (User $u, string $r) => $this->website->build($u, $r));
    }

    public function social(Request $request): JsonResponse
    {
        return $this->respond($request, 'social', fn (User $u, string $r) => $this->social->build($u, $r));
    }

    public function platform(Request $request, string $platform): JsonResponse
    {
        if ($error = $this->invalidPlatform($platform)) {
            return $error;
        }

        return $this->respond($request, 'platform:'.$platform, fn (User $u, string $r) => $this->platform->build($u, $platform, $r));
    }

    /**
     * One table row's details: ?kind=campaign|platform_landing|landing&key=…&range=…
     * (AnalyticsDetailsService). Not cached: it lists the leads behind the figures.
     */
    public function details(Request $request, AnalyticsDetailsService $details): JsonResponse
    {
        $range = strtolower((string) $request->query('range', '1y'));
        if (! in_array($range, AnalyticsData::RANGES, true)) {
            return $this->fail(['range' => ['Expected 7d, 30d, 90d, 1y or all']]);
        }
        $kind = (string) $request->query('kind', '');
        $key = (string) $request->query('key', '');
        if (! in_array($kind, AnalyticsDetailsService::KINDS, true) || $key === '' || mb_strlen($key) > 255) {
            return $this->fail(['kind' => ['Expected '.implode(', ', AnalyticsDetailsService::KINDS).' with a key']]);
        }

        $data = $details->build($request->user(), $kind, $key, $range);
        if ($data === null) {
            return $this->fail(['key' => ['Unknown platform, tag or page']], 404, 'Not found');
        }

        return response()->json(['success' => true, 'message' => '', 'errors' => null, 'data' => $data]);
    }

    public function exportWebsite(Request $request): JsonResponse|StreamedResponse
    {
        return $this->download($request, 'website', 'website', fn (User $u, string $r) => $this->website->build($u, $r));
    }

    public function exportSocial(Request $request): JsonResponse|StreamedResponse
    {
        return $this->download($request, 'social', 'social-media', fn (User $u, string $r) => $this->social->build($u, $r));
    }

    public function exportPlatform(Request $request, string $platform): JsonResponse|StreamedResponse
    {
        if ($error = $this->invalidPlatform($platform)) {
            return $error;
        }

        return $this->download($request, 'platform:'.$platform, $platform, fn (User $u, string $r) => $this->platform->build($u, $platform, $r));
    }

    private function respond(Request $request, string $view, \Closure $build): JsonResponse
    {
        $range = strtolower((string) $request->query('range', '1y'));
        if (! in_array($range, AnalyticsData::RANGES, true)) {
            return $this->fail(['range' => ['Expected 7d, 30d, 90d, 1y or all']]);
        }

        return response()->json(['success' => true, 'message' => '', 'errors' => null, 'data' => $this->cached($request, $view, $range, $build)]);
    }

    private function download(Request $request, string $view, string $slug, \Closure $build): JsonResponse|StreamedResponse
    {
        $range = strtolower((string) $request->query('range', '1y'));
        if (! in_array($range, AnalyticsData::RANGES, true)) {
            return $this->fail(['range' => ['Expected 7d, 30d, 90d, 1y or all']]);
        }
        $data = $this->cached($request, $view, $range, $build);
        $filename = 'p23-'.$slug.'-analytics-'.$range.'-'.CarbonImmutable::parse($data['meta']['generatedAt'])->format('Y-m-d').'.csv';

        return response()->streamDownload(function () use ($data) {
            echo $this->export->csv($data);
        }, $filename, ['Content-Type' => 'text/csv; charset=UTF-8', 'Cache-Control' => 'no-store']);
    }

    /** @return array<string, mixed> */
    private function cached(Request $request, string $view, string $range, \Closure $build): array
    {
        $user = $request->user();
        $seconds = (int) config('analytics.cache_seconds', 300);
        // ?fresh=1 (the page's "Refresh data") rebuilds now instead of serving the cached copy.
        if ($seconds <= 0 || $request->boolean('fresh')) {
            $data = $build($user, $range);
            if ($seconds > 0) {
                Cache::put($this->key($user, $view, $range), $data, $seconds);
            }

            return $data;
        }

        return Cache::remember($this->key($user, $view, $range), $seconds, fn () => $build($user, $range));
    }

    private function key(User $user, string $view, string $range): string
    {
        return sprintf('analytics:%s:%s:%d:%s:%s:v%d:r%d', self::SHAPE, $view, $user->id, $user->primaryRole(), $range,
            (int) Cache::get('analytics:version', 0), (int) Cache::get('reporting:version', 0));
    }

    private function invalidPlatform(string $platform): ?JsonResponse
    {
        return in_array($platform, TrafficSourceClassifier::platformKeys(), true)
            ? null
            : $this->fail(['platform' => ['Expected '.implode(', ', TrafficSourceClassifier::platformKeys())]], 404, 'Unknown platform');
    }

    /** @param array<string, list<string>> $errors */
    private function fail(array $errors, int $status = 422, string $message = 'Invalid period'): JsonResponse
    {
        return response()->json(['success' => false, 'message' => $message, 'errors' => $errors, 'data' => null], $status);
    }
}
