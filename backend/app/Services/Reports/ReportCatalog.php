<?php

namespace App\Services\Reports;

use App\Models\User;
use App\Services\Analytics\AnalyticsData;
use App\Services\Analytics\AnalyticsExport;
use App\Services\Analytics\SocialAnalyticsService;
use App\Services\Analytics\WebsiteAnalyticsService;
use App\Services\Campaigns\CampaignExport;
use App\Services\Campaigns\CampaignReportService;
use App\Services\Dashboard\ExecutiveDashboardExport;
use App\Services\Dashboard\ExecutiveDashboardService;
use App\Support\Reporting\MetricDefinitions;
use App\Support\Reporting\ReportingPeriod;

/**
 * The reports that can be generated, saved and scheduled. Each is an export
 * the app already has, so a report always matches the page it comes from.
 */
class ReportCatalog
{
    public function __construct(
        private readonly ExecutiveDashboardService $executive,
        private readonly ExecutiveDashboardExport $executiveExport,
        private readonly WebsiteAnalyticsService $website,
        private readonly SocialAnalyticsService $social,
        private readonly AnalyticsExport $analyticsExport,
        private readonly CampaignReportService $campaigns,
        private readonly CampaignExport $campaignExport,
    ) {}

    /** @return array<string, array{label: string, description: string, ranges: list<string>, options: array<string, list<string>>}> */
    public static function kinds(): array
    {
        return [
            'executive' => ['label' => 'Executive growth report', 'description' => 'Revenue, leads, pipeline, forecast and lead sources from the dashboard.',
                'ranges' => ReportingPeriod::RANGES, 'options' => []],
            'website' => ['label' => 'Website analytics', 'description' => 'Traffic, sources, pages, funnels and the leads the website produced.',
                'ranges' => AnalyticsData::RANGES, 'options' => []],
            'social' => ['label' => 'Social media analytics', 'description' => 'Followers, reach, engagement and the leads from each platform.',
                'ranges' => AnalyticsData::RANGES, 'options' => []],
            'campaigns' => ['label' => 'Campaign performance', 'description' => 'Sessions, leads, won deals, revenue, cost per lead and return for each campaign.',
                'ranges' => AnalyticsData::RANGES, 'options' => ['attribution' => CampaignReportService::ATTRIBUTIONS]],
        ];
    }

    /**
     * @param  array<string, mixed>  $options
     * @return array{filename: string, csv: string}
     */
    public function generate(string $kind, User $user, string $range, array $options = []): array
    {
        $date = now()->format('Y-m-d');

        return match ($kind) {
            'executive' => [
                'filename' => "p23-executive-growth-report-{$range}-{$date}.csv",
                'csv' => $this->executiveExport->csv($this->executive->build($user, $range, strtoupper($range)) + ['definitions' => MetricDefinitions::all()]),
            ],
            'website' => ['filename' => "p23-website-analytics-{$range}-{$date}.csv", 'csv' => $this->analyticsExport->csv($this->website->build($user, $range))],
            'social' => ['filename' => "p23-social-media-analytics-{$range}-{$date}.csv", 'csv' => $this->analyticsExport->csv($this->social->build($user, $range))],
            'campaigns' => [
                'filename' => "p23-campaigns-{$range}-{$date}.csv",
                'csv' => $this->campaignExport->csv($this->campaigns->build($user, $range, (string) ($options['attribution'] ?? 'last'))),
            ],
        };
    }
}
