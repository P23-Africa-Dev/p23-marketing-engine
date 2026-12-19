<?php

namespace App\Services\Analytics;

use App\Models\Crm\CrmLabel;
use App\Models\User;
use App\Services\Analytics\AnalyticsData as D;
use App\Support\Crm\LeadOrigin;
use App\Support\OrgContext;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * The "details" panel behind one row of an /analytics table: every figure
 * with its formula filled in, the leads that make up the stated budget, the
 * pages those visits landed on and the exact tags they carried.
 *
 * Uses the same selections as the tables, so the numbers always match the row:
 *  - campaign          {platform}:{tag|__untagged}  Social table (SocialAnalyticsService::campaigns)
 *  - platform_landing  {platform}:{route}           untagged rows of a platform page's table
 *  - landing           {route}                      Website landing-page table and bars
 */
class AnalyticsDetailsService
{
    public const KINDS = ['campaign', 'platform_landing', 'landing'];

    public const UNTAGGED = '__untagged';

    public function __construct(
        private readonly D $data,
        private readonly SocialAnalyticsService $social,
        private readonly WebsiteAnalyticsService $website,
    ) {}

    /**
     * @return array<string, mixed>|null null when the kind or key is not valid
     */
    public function build(User $user, string $kind, string $key, string $range): ?array
    {
        $period = $this->data->period($range);
        $all = $this->data->sessions($period->start, $period->end);
        $leadsInPeriod = $this->data->between($this->data->leads($user), $period->start, $period->end);

        $selection = match ($kind) {
            'campaign' => $this->campaign($all, $leadsInPeriod, $key),
            'platform_landing' => $this->platformLanding($all, $leadsInPeriod, $key),
            'landing' => $this->landing($all, $leadsInPeriod, $key, $period),
            default => null,
        };
        if ($selection === null) {
            return null;
        }

        /** @var Builder $sessions */
        $sessions = $selection['sessions'];
        /** @var Collection $leads */
        $leads = $selection['leads'];
        $t = $this->data->totals($sessions);

        return [
            'kind' => $kind,
            'key' => $key,
            'range' => $range,
            'title' => $selection['title'],
            'subtitle' => $selection['subtitle'],
            'period' => $period->description(),
            'figures' => $selection['figures']($t, $leads),
            'leads' => $this->leadRows($leads),
            'landingPages' => $this->landingPages($sessions, $t['sessions']),
            'tags' => $this->tags($sessions),
            'referrers' => $this->referrers($sessions),
            'actions' => $selection['actions'],
            'note' => $selection['note'],
        ];
    }

    // ---- selections ---------------------------------------------------------

    /** @return array<string, mixed>|null */
    private function campaign(Builder $all, Collection $leadsInPeriod, string $key): ?array
    {
        [$platform, $tag] = array_pad(explode(':', $key, 2), 2, null);
        if (! $this->isSocialPlatform($platform) || $tag === null || $tag === '') {
            return null;
        }
        $tag = $tag === self::UNTAGGED ? null : $tag;

        $sessions = SocialAnalyticsService::socialSessions($all, $platform)
            ->whereRaw("COALESCE(NULLIF(utm_campaign, ''), NULLIF(utm_source, '')) ".($tag === null ? 'IS NULL' : '= ?'), $tag === null ? [] : [$tag]);
        $visitLeads = $this->socialVisitLeads($leadsInPeriod);
        $leads = $this->social->campaignLeads($visitLeads, $platform, $tag)->values();
        $label = TrafficSourceClassifier::platformLabel($platform);

        return [
            'sessions' => $sessions,
            'leads' => $leads,
            'title' => $tag !== null ? "{$tag} · {$label}" : "{$label} · profile & untagged links",
            'subtitle' => $tag !== null
                ? "Visits from {$label} whose link was tagged \"{$tag}\" (its utm_campaign, or utm_source when there is no campaign)."
                : "Visits from {$label} without a campaign tag: usually the profile or bio link, or a shared post. Recognised by the page they came from.",
            'figures' => fn (array $t, Collection $l) => $this->socialFigures($t, $l, 'visits'),
            'actions' => $this->platformAction($platform),
            'note' => null,
        ];
    }

    /** @return array<string, mixed>|null */
    private function platformLanding(Builder $all, Collection $leadsInPeriod, string $key): ?array
    {
        [$platform, $route] = array_pad(explode(':', $key, 2), 2, null);
        if (! $this->isSocialPlatform($platform) || ! $this->isRoute($route)) {
            return null;
        }

        $sessions = SocialAnalyticsService::socialSessions($all, $platform)
            ->whereRaw("COALESCE(NULLIF(utm_campaign, ''), NULLIF(utm_source, '')) IS NULL")
            ->where('entry_route', $route);
        $leads = $this->socialVisitLeads($leadsInPeriod)->filter(fn ($l) => $l->social['platform'] === $platform
            && ! (($l->visit['utm_campaign'] ?? null) ?: ($l->visit['utm_source'] ?? null))
            && ($l->visit['landing_route'] ?? null) === $route)->values();
        $label = TrafficSourceClassifier::platformLabel($platform);
        $page = $this->data->pageTitle($route);

        return [
            'sessions' => $sessions,
            'leads' => $leads,
            'title' => "{$page} · from {$label}",
            'subtitle' => "Untagged visits from {$label} that arrived on {$page}.",
            'figures' => fn (array $t, Collection $l) => $this->socialFigures($t, $l, 'visits'),
            'actions' => $this->platformAction($platform),
            'note' => null,
        ];
    }

    /** @return array<string, mixed>|null */
    private function landing(Builder $all, Collection $leadsInPeriod, string $route, $period): ?array
    {
        if (! $this->isRoute($route)) {
            return null;
        }

        $sessions = (clone $all)->where('entry_route', $route);
        $webLeads = $leadsInPeriod->filter(fn ($l) => $this->data->isWebsiteLead($l));
        $unmatched = $webLeads->filter(fn ($l) => ($l->visit['matched_by'] ?? 'none') === 'none')->count();
        $leads = $webLeads->filter(fn ($l) => ($l->visit['matched_by'] ?? 'none') !== 'none'
            && ($l->visit['landing_route'] ?? null) === $route)->values();
        $page = $this->data->pageTitle($route);
        $avgTime = $this->website->avgTimeByRoute($period)[$route] ?? null;
        $cta = $this->website->ctaClicksByRoute($period)[$route] ?? null;

        return [
            'sessions' => $sessions,
            'leads' => $leads,
            'title' => $page,
            'subtitle' => "Sessions that started on {$page} (the first page people saw), from any source.",
            'figures' => function (array $t, Collection $l) use ($avgTime, $cta) {
                $bounceRate = D::rate($t['bounces'], $t['sessions']);

                return [
                    $this->figure('sessions', 'Sessions', D::num($t['sessions']), D::num($t['visitors']).' different visitors; bots left out.'),
                    $this->figure('avgTime', 'Avg. time', $avgTime !== null ? D::duration($avgTime) : '—', $avgTime !== null
                        ? 'Average time on this page, from page views where the website measured it.'
                        : 'No time was measured on this page in the period (it is measured when the visitor moves on to another page).'),
                    $this->figure('bounce', 'Bounce', D::pct($bounceRate), D::num($t['bounces']).' of '.D::num($t['sessions']).' sessions viewed only this page.'),
                    $this->figure('ctaClicks', 'CTA clicks', $cta !== null ? D::num($cta) : '—', $cta !== null
                        ? 'Tracked button clicks on this page.' : 'Button clicks are not tracked yet.'),
                    ...$this->leadFigures($t, $l, 'sessions'),
                ];
            },
            'actions' => [],
            'note' => $unmatched > 0
                ? D::num($unmatched).' website '.($unmatched === 1 ? 'lead' : 'leads').' in this period could not be matched to a visit, so '.($unmatched === 1 ? 'it is' : 'they are').' not counted on any page.'
                : null,
        ];
    }

    // ---- figures ------------------------------------------------------------

    /** @return list<array<string, string>> */
    private function socialFigures(array $t, Collection $leads, string $unit): array
    {
        $avg = $t['measured'] > 0 ? $t['seconds'] / $t['measured'] : null;
        $minPages = (int) config('analytics.engaged_min_pages', 2);
        $minSeconds = (int) config('analytics.engaged_min_seconds', 30);

        return [
            $this->figure('visits', 'Visits', D::num($t['sessions']), D::num($t['visitors']).' different visitors; bots left out.'),
            $this->figure('engaged', 'Engaged', D::num($t['engaged']),
                D::num($t['engaged']).' of '.D::num($t['sessions'])." {$unit} viewed {$minPages}+ pages or stayed {$minSeconds}+ seconds on a page (".D::pct(D::rate($t['engaged'], $t['sessions'])).').'),
            $this->figure('avgTime', 'Avg. time', $avg !== null ? D::duration($avg) : '—', $avg !== null
                ? D::num((int) $t['seconds']).' seconds over '.D::num($t['measured']).' page views where time was measured.'
                : 'No time measured: time is only recorded when a visitor moves on to another page, and these visitors did not.'),
            $this->figure('highIntent', 'High-intent', D::num($t['highIntent']),
                D::num($t['highIntent']).' of '.D::num($t['sessions'])." {$unit} viewed at least one high-intent page (services, market entry, contact, membership, playbooks). A one-page visit straight to such a page counts here but not as engaged."),
            ...$this->leadFigures($t, $leads, $unit),
        ];
    }

    /** @return list<array<string, string>> */
    private function leadFigures(array $t, Collection $leads, string $unit): array
    {
        $count = $leads->count();
        $open = $leads->reject(fn ($l) => $l->lost);
        $withBudget = $open->filter(fn ($l) => $l->budget_gbp > 0)->count();
        $lost = $count - $open->count();
        $budget = $this->data->pipeline($leads);

        return [
            $this->figure('leads', 'Leads', D::num($count), $count === 0
                ? "No CRM lead was matched to these {$unit}."
                : D::num($count).' CRM '.($count === 1 ? 'lead' : 'leads').' whose form was matched to one of these '.$unit.' (listed below).'),
            $this->figure('cvr', 'CVR', D::pct(D::rate($count, $t['sessions'])), D::num($count).' '.($count === 1 ? 'lead' : 'leads').' ÷ '.D::num($t['sessions']).' '.$unit.'.'),
            $this->figure('budget', 'Stated budget', D::gbp($budget), $count === 0 ? 'No leads, so no stated budget.'
                : 'The budgets leads typed into the website form, added up in pounds'
                    .($open->isEmpty() ? '' : ': '.D::num($withBudget).' of '.D::num($open->count()).' open '.($open->count() === 1 ? 'lead' : 'leads').' gave one')
                    .($lost > 0 ? ($open->isEmpty() ? ': ' : '; ').D::num($lost).' lost '.($lost === 1 ? 'lead is' : 'leads are').' left out, whatever they stated' : '').'. Not money received.'),
        ];
    }

    /** @return array<string, string> */
    private function figure(string $key, string $label, string $value, string $formula): array
    {
        return ['key' => $key, 'label' => $label, 'value' => $value, 'formula' => $formula];
    }

    // ---- lists --------------------------------------------------------------

    /** @return list<array<string, mixed>> */
    private function leadRows(Collection $leads): array
    {
        if ($leads->isEmpty()) {
            return [];
        }

        $records = DB::table('crm_leads')->whereIn('id', $leads->pluck('id'))
            ->get(['id', 'name', 'company_name', 'email', 'origin', 'source', 'capture_method'])->keyBy('id');
        $stages = CrmLabel::query()->where('organization_id', OrgContext::require()->id)->pluck('name', 'slug');
        // LeadVisitMatcher's matched_by values.
        $matchedBy = ['session' => 'Same website session', 'visitor' => 'Same visitor', 'ip_24h' => 'Same IP address within '.(int) config('analytics.ip_match_hours', 24).' hours before the form'];

        return $leads->sortByDesc(fn ($l) => $l->budget_gbp)->values()->map(function ($l) use ($records, $stages, $matchedBy) {
            $r = $records[$l->id] ?? null;
            $origin = $r?->origin ?: LeadOrigin::resolve($r?->source, $r?->capture_method);

            return [
                'id' => (int) $l->id,
                'name' => $r?->name ?: ($r?->email ?: 'Lead #'.$l->id),
                'company' => $r?->company_name,
                'origin' => LeadOrigin::label($origin),
                'budgetGbp' => round((float) $l->budget_gbp, 2),
                'budgetFormatted' => $l->budget_gbp > 0 ? D::gbp((float) $l->budget_gbp) : '—',
                'stage' => $stages[$l->status] ?? $l->status,
                'lost' => (bool) $l->lost,
                'matchedBy' => $matchedBy[$l->visit['matched_by'] ?? ''] ?? null,
                'arrivedAt' => $l->acquired_at->toIso8601String(),
                'href' => '/crm/leads?leadId='.$l->id,
            ];
        })->all();
    }

    /** @return list<array<string, mixed>> */
    private function landingPages(Builder $sessions, int $total): array
    {
        return (clone $sessions)->whereNotNull('entry_route')->selectRaw('entry_route, COUNT(*) AS c')
            ->groupBy('entry_route')->orderByDesc('c')->limit(5)->get()
            ->map(fn ($r) => [
                'route' => $r->entry_route,
                'title' => $this->data->pageTitle($r->entry_route),
                'visits' => (int) $r->c,
                'share' => D::rate((int) $r->c, $total),
            ])->all();
    }

    /** @return list<array<string, mixed>> */
    private function tags(Builder $sessions): array
    {
        return (clone $sessions)->where(fn ($q) => $q->whereNotNull('utm_source')->orWhereNotNull('utm_campaign')->orWhereNotNull('utm_medium'))
            ->selectRaw('utm_source, utm_medium, utm_campaign, COUNT(*) AS c')
            ->groupBy('utm_source', 'utm_medium', 'utm_campaign')->orderByDesc('c')->limit(5)->get()
            ->map(fn ($r) => [
                'utmSource' => $r->utm_source, 'utmMedium' => $r->utm_medium, 'utmCampaign' => $r->utm_campaign, 'visits' => (int) $r->c,
            ])->all();
    }

    /** @return list<array<string, mixed>> */
    private function referrers(Builder $sessions): array
    {
        return (clone $sessions)->whereNotNull('referrer_host')->selectRaw('referrer_host, COUNT(*) AS c')
            ->groupBy('referrer_host')->orderByDesc('c')->limit(3)->get()
            ->map(fn ($r) => ['host' => $r->referrer_host, 'visits' => (int) $r->c])->all();
    }

    // ---- helpers ------------------------------------------------------------

    private function socialVisitLeads(Collection $leadsInPeriod): Collection
    {
        return $this->social->socialLeads($leadsInPeriod)->filter(fn ($l) => $l->social['via'] === 'visit')->values();
    }

    /** @return list<array<string, string>> */
    private function platformAction(string $platform): array
    {
        return in_array($platform, TrafficSourceClassifier::platformKeys(), true)
            ? [['type' => 'platform', 'platform' => $platform, 'label' => 'Open '.TrafficSourceClassifier::platformLabel($platform).' page']]
            : [];
    }

    private function isSocialPlatform(?string $platform): bool
    {
        return $platform !== null && (config("analytics.platforms.{$platform}") !== null || config("analytics.other_social.{$platform}") !== null);
    }

    private function isRoute(?string $route): bool
    {
        return $route !== null && preg_match('/^[A-Za-z0-9_\-.]{1,190}$/', $route) === 1;
    }
}
