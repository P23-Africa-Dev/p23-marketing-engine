<?php

namespace App\Services\Dashboard;

use App\Models\User;
use App\Services\Analytics\AnalyticsData as D;
use App\Services\Analytics\SocialAccountSection;
use App\Services\Analytics\SocialAccountStats;
use App\Services\Analytics\SocialAnalyticsService;
use App\Support\Reporting\ReportingPeriod;

/**
 * The executive dashboard's social card: followers, views and engagement
 * from P23's tracked, connected accounts, and the leads social brought.
 * Figures a platform hasn't shared show "—", never an estimate.
 */
class ExecutiveSocialCard
{
    public function __construct(
        private readonly SocialAccountStats $stats,
        private readonly SocialAccountSection $section,
        private readonly SocialAnalyticsService $social,
        private readonly D $data,
    ) {}

    /** @return array<string, mixed> */
    public function build(User $user, ReportingPeriod $period): array
    {
        $platforms = array_keys((array) config('analytics.platforms'));
        $t = $this->stats->totals($platforms, $period->start, $period->end);
        $statuses = collect($this->section->statuses($period))->keyBy('platform');

        $rows = collect($platforms)->map(function (string $p) use ($period, $statuses) {
            $pt = $this->stats->totals($p, $period->start, $period->end);

            return [
                'platform' => $p,
                'platformName' => (string) config("analytics.platforms.{$p}.label", $p),
                'state' => $statuses[$p]['state'] ?? 'not_connected',
                'followersFormatted' => $pt['followers'] === null ? '—' : D::num($pt['followers']),
                'gainFormatted' => $pt['followerGain'] === null ? null : self::signed($pt['followerGain']),
            ];
        })->values()->all();

        $leads = $this->social->socialLeads($this->data->between($this->data->leads($user), $period->start, $period->end));
        $prevLeads = $this->social->socialLeads($this->data->between($this->data->leads($user), $period->previousStart, $period->previousEnd));
        $connected = collect($rows)->whereIn('state', ['connected', 'no_activity'])->count();
        $rate = $t['views'] && $t['engagements'] !== null ? D::rate($t['engagements'], $t['views']) : null;

        return [
            'connectedPlatforms' => $connected,
            'followers' => [
                'formatted' => $t['followers'] === null ? '—' : D::num($t['followers']),
                'gainFormatted' => $t['followerGain'] === null ? null : self::signed($t['followerGain']),
            ],
            'views' => ['formatted' => $t['views'] === null ? '—' : D::num($t['views'])],
            'engagementRate' => ['formatted' => $rate === null ? '—' : D::pct($rate)],
            'leads' => [
                'value' => $leads->count(),
                'formatted' => D::num($leads->count()),
                'pipelineFormatted' => D::gbp($this->data->pipeline($leads)),
                'deltaPercent' => D::delta($period, $leads->count(), $prevLeads->count()),
            ],
            'platforms' => $rows,
            'note' => $connected === 0
                ? 'No social account is connected yet: account figures show "—". Leads from social are counted from website visits and lead sources.'
                : null,
            'href' => '/analytics',
        ];
    }

    private static function signed(float $n): string
    {
        return ($n > 0 ? '+' : ($n < 0 ? '−' : '')).D::num(abs($n));
    }
}
