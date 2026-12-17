<?php

namespace App\Services\Analytics;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Turns the mirrored page visits (legacy_page_visits) into web_sessions.
 *
 * - Bots are left out: the website's own is_bot flag, or the same user-agent
 *   rules it uses (config analytics.bot_pattern; a browser starts "Mozilla/").
 * - Visitor: the website's first-party visitor id when it sent one, else a
 *   hash of IP address + user agent.
 * - Session: the website's visit-session id when it sent one, else the same
 *   visitor's visits with no gap longer than 30 minutes.
 * - The session's source is decided by its first page (landing URL and
 *   referrer) through TrafficSourceClassifier.
 *
 * Rebuilding is idempotent: rebuild($from) deletes the sessions that could
 * include visits from $from on and builds them again.
 */
class WebSessionBuilder
{
    public function __construct(private readonly TrafficSourceClassifier $classifier) {}

    /** Rebuild every session that could contain a visit at or after $from (null = everything). */
    public function rebuild(?CarbonImmutable $from = null): int
    {
        $gap = (int) config('analytics.session_gap_minutes', 30);

        return (int) Cache::lock('analytics:web-sessions', 600)->block(600, function () use ($from, $gap) {
            $start = null;
            if ($from !== null) {
                // Move the start back until every session that reaches it starts at or after it,
                // so the sessions deleted below are rebuilt whole from their first visit.
                $start = $from->subMinutes($gap);
                for ($i = 0; $i < 100; $i++) {
                    $earliest = DB::table('web_sessions')->where('ended_at', '>=', $start->format('Y-m-d H:i:s'))->min('started_at');
                    if ($earliest === null || ! CarbonImmutable::parse($earliest, 'UTC')->lt($start)) {
                        break;
                    }
                    $start = CarbonImmutable::parse($earliest, 'UTC');
                }
            }

            DB::table('web_sessions')->when($start, fn ($q) => $q->where('ended_at', '>=', $start->format('Y-m-d H:i:s')))->delete();

            $written = $this->build($start, $gap);
            Cache::increment('analytics:version');

            return $written;
        });
    }

    private function build(?CarbonImmutable $start, int $gap): int
    {
        $highIntent = array_flip((array) config('analytics.high_intent_routes'));
        $minPages = (int) config('analytics.engaged_min_pages', 2);
        $minSeconds = (int) config('analytics.engaged_min_seconds', 30);

        /** @var array<string, array<string, mixed>> $open sessions by grouping key */
        $open = [];
        $buffer = [];
        $written = 0;

        $flush = function (array $session) use (&$buffer, &$written, $highIntent, $minPages, $minSeconds) {
            $routes = array_keys($session['routes']);
            $buffer[] = [
                'session_key' => $session['key'],
                'visitor_key' => $session['visitor'],
                'started_at' => $session['first']->format('Y-m-d H:i:s'),
                'ended_at' => $session['last']->format('Y-m-d H:i:s'),
                'entry_visit_id' => $session['entry']->legacy_id,
                'entry_route' => $session['entry']->route_name,
                'entry_title' => Str::limit((string) $session['entry']->page_title, 250, ''),
                'entry_url' => $session['entry']->page_url,
                'entry_referrer' => $session['entry']->referrer,
            ] + $session['class'] + [
                'page_views' => $session['views'],
                'routes' => json_encode($routes),
                'measured_seconds' => $session['seconds'],
                'measured_views' => $session['measured'],
                'engaged' => $session['views'] >= $minPages || $session['seconds'] >= $minSeconds,
                'high_intent' => array_intersect_key($session['routes'], $highIntent) !== [],
                'device' => $session['entry']->device_type,
                'country' => $session['entry']->country,
                'ip_address' => $session['entry']->ip_address,
                'created_at' => now()->format('Y-m-d H:i:s'),
                'updated_at' => now()->format('Y-m-d H:i:s'),
            ];
            if (count($buffer) >= 500) {
                DB::table('web_sessions')->upsert($buffer, ['session_key']);
                $written += count($buffer);
                $buffer = [];
            }
        };

        $query = DB::table('legacy_page_visits')
            ->whereNull('deleted_at')
            ->whereNotNull('legacy_created_at')
            ->when($start, fn ($q) => $q->where('legacy_created_at', '>=', $start->format('Y-m-d H:i:s')))
            ->orderBy('legacy_created_at')->orderBy('legacy_id')
            ->select(['legacy_id', 'route_name', 'page_title', 'page_url', 'referrer', 'device_type', 'ip_address', 'user_agent',
                'country', 'time_on_page', 'is_bot', 'visitor_id', 'visit_session_id', 'legacy_created_at']);

        $lastSweep = null;
        foreach ($query->lazy(2000) as $visit) {
            if ($this->isBot($visit)) {
                continue;
            }
            $at = CarbonImmutable::parse($visit->legacy_created_at, 'UTC');

            // Close sessions idle for longer than the gap (keeps memory small).
            if ($lastSweep === null || $at->diffInMinutes($lastSweep, true) >= 5) {
                foreach ($open as $k => $s) {
                    if ($s['last']->addMinutes($gap)->lt($at) && ! $s['byId']) {
                        $flush($s);
                        unset($open[$k]);
                    }
                }
                $lastSweep = $at;
            }

            $visitor = $visit->visitor_id ?: 'h:'.substr(sha1(($visit->ip_address ?? '').'|'.($visit->user_agent ?? '')), 0, 32);
            $byId = (bool) $visit->visit_session_id;
            $group = $byId ? 's:'.$visit->visit_session_id : 'v:'.$visitor;

            if (isset($open[$group]) && ! $byId && $open[$group]['last']->addMinutes($gap)->lt($at)) {
                $flush($open[$group]);
                unset($open[$group]);
            }

            if (! isset($open[$group])) {
                $open[$group] = [
                    'key' => $byId ? $group : 'v:'.substr(sha1($visitor), 0, 32).':'.$at->getTimestamp(),
                    'visitor' => $visitor,
                    'byId' => $byId,
                    'first' => $at,
                    'last' => $at,
                    'entry' => $visit,
                    'class' => $this->classifier->classify($visit->page_url, $visit->referrer),
                    'views' => 0,
                    'routes' => [],
                    'seconds' => 0,
                    'measured' => 0,
                ];
            }

            $s = &$open[$group];
            $s['last'] = $at;
            $s['views']++;
            if ($visit->route_name) {
                $s['routes'][$visit->route_name] = true;
            }
            if ((int) $visit->time_on_page > 0) {
                $s['seconds'] += (int) $visit->time_on_page;
                $s['measured']++;
            }
            unset($s);
        }

        foreach ($open as $s) {
            $flush($s);
        }
        if ($buffer !== []) {
            DB::table('web_sessions')->upsert($buffer, ['session_key']);
            $written += count($buffer);
        }

        return $written;
    }

    /** @param object{is_bot: mixed, user_agent: ?string} $visit */
    public function isBot(object $visit): bool
    {
        if ((bool) $visit->is_bot) {
            return true;
        }

        return self::isBotUserAgent($visit->user_agent);
    }

    public static function isBotUserAgent(?string $userAgent): bool
    {
        $userAgent = trim((string) $userAgent);

        return $userAgent === ''
            || ! str_starts_with($userAgent, 'Mozilla/')
            || (bool) preg_match((string) config('analytics.bot_pattern'), $userAgent)
            || collect((array) config('analytics.extra_bot_keywords'))->contains(fn ($word) => $word !== '' && str_contains(strtolower($userAgent), strtolower((string) $word)));
    }
}
