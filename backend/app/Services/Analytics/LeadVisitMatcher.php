<?php

namespace App\Services\Analytics;

use App\Models\Crm\CrmLead;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * Ties a website lead to the browsing session that brought it, and stores the
 * result on the lead as meta.web_visit, so analytics can say which page and
 * source produced each lead:
 *
 * 1. by the website's visit-session id on the form record (exact);
 * 2. else by its visitor id: that visitor's latest session started before the form was sent;
 * 3. else by IP address: the latest session from the same IP that started in
 *    the 24 hours before the form was sent (only contact and consultation
 *    forms and readiness assessments record the IP).
 *
 * A lead that matches nothing is stored as unmatched (source "unknown") and
 * reported as such — never guessed. Matching is re-tried for recent leads
 * because page visits are pulled a few minutes after forms are pushed.
 */
class LeadVisitMatcher
{
    /** Mirror table of each website resource that creates leads. */
    private const TABLES = [
        'contact_submissions' => 'legacy_contact_submissions',
        'quiz_submissions' => 'legacy_quiz_submissions',
        'quiz_drafts' => 'legacy_quiz_drafts',
        'contact_drafts' => 'legacy_contact_drafts',
        'consultation_applications' => 'legacy_consultation_applications',
        'brn_submissions' => 'legacy_brn_submissions',
        'seats' => 'legacy_seats',
        'ultimate_funding_downloads' => 'legacy_ultimate_funding_downloads',
    ];

    /**
     * @param  bool  $all  re-match every website lead (else only unmatched ones acquired in the last 14 days)
     * @return array{matched: int, unmatched: int}
     */
    public function run(bool $all = false): array
    {
        $counts = ['matched' => 0, 'unmatched' => 0];

        CrmLead::query()->withoutGlobalScopes()
            ->whereIn('capture_method', (array) config('analytics.website_capture_methods'))
            ->when(! $all, fn ($q) => $q
                ->where(fn ($q) => $q->whereNull('meta->web_visit')->orWhere('meta->web_visit->matched_by', 'none'))
                ->whereRaw('COALESCE(acquired_at, created_at) >= ?', [now()->subDays(14)->format('Y-m-d H:i:s')]))
            ->orderBy('id')
            ->chunkById(200, function ($leads) use (&$counts) {
                foreach ($leads as $lead) {
                    $visit = $this->match($lead);
                    $counts[$visit['matched_by'] !== 'none' ? 'matched' : 'unmatched']++;
                    $meta = (array) $lead->meta;
                    if (($meta['web_visit'] ?? null) == $visit) {
                        continue;
                    }
                    $meta['web_visit'] = $visit;
                    // Quietly, without touching updated_at (the CRM board sorts by it).
                    DB::table('crm_leads')->where('id', $lead->id)->update(['meta' => json_encode($meta, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
                }
            });

        Cache::increment('analytics:version');

        return $counts;
    }

    /**
     * @return array{source: string, platform: ?string, landing_route: ?string, referrer_host: ?string, utm_source: ?string, utm_medium: ?string, utm_campaign: ?string, utm_content: ?string, session_key: ?string, matched_by: string}
     */
    public function match(CrmLead $lead): array
    {
        $legacy = (array) (((array) $lead->meta)['legacy'] ?? []);
        $table = self::TABLES[$legacy['resource'] ?? ''] ?? null;
        $record = $table ? DB::table($table)->where('legacy_id', (int) ($legacy['id'] ?? 0))->first() : null;

        $session = null;
        $by = null;
        if ($record) {
            $sentAt = CarbonImmutable::parse($record->submitted_at ?? $record->legacy_created_at ?? $lead->created_at, 'UTC');
            $sessions = DB::table('web_sessions');

            if (! empty($record->visit_session_id)) {
                $session = (clone $sessions)->where('session_key', 's:'.$record->visit_session_id)->first();
                $by = $session ? 'session' : null;
            }
            if (! $session && ! empty($record->visitor_id)) {
                $session = (clone $sessions)->where('visitor_key', $record->visitor_id)
                    ->where('started_at', '<=', $sentAt->addMinutes(5)->format('Y-m-d H:i:s'))
                    ->orderByDesc('started_at')->first();
                $by = $session ? 'visitor' : null;
            }
            if (! $session && ! empty($record->ip_address)) {
                $session = (clone $sessions)->where('ip_address', $record->ip_address)
                    ->whereBetween('started_at', [
                        $sentAt->subHours((int) config('analytics.ip_match_hours', 24))->format('Y-m-d H:i:s'),
                        $sentAt->addMinutes(5)->format('Y-m-d H:i:s'),
                    ])
                    ->orderByDesc('started_at')->first();
                $by = $session ? 'ip_24h' : null;
            }
        }

        return [
            'source' => $session->source ?? 'unknown',
            'platform' => $session->platform ?? null,
            'landing_route' => $session->entry_route ?? null,
            'referrer_host' => $session->referrer_host ?? null,
            'utm_source' => $session->utm_source ?? null,
            'utm_medium' => $session->utm_medium ?? null,
            'utm_campaign' => $session->utm_campaign ?? null,
            'utm_content' => $session->utm_content ?? null,
            'session_key' => $session->session_key ?? null,
            'matched_by' => $by ?? 'none',
        ];
    }
}
