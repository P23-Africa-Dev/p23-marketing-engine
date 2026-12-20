<?php

namespace App\Services\Campaigns;

use App\Support\Reporting\Csv;
use App\Support\Reporting\Format;
use Carbon\CarbonImmutable;

/** The Campaigns page as a CSV: totals, one row per campaign, untracked tags, definitions. */
class CampaignExport
{
    /** @param array<string, mixed> $data CampaignReportService::build() */
    public function csv(array $data): string
    {
        $t = $data['totals'];
        $money = fn (?float $v) => $v === null ? '—' : Format::gbp($v);
        $rows = [
            ['P23 Africa · Campaign performance'],
            ['Period', $data['meta']['period']['label']],
            ['Credit', $data['meta']['attribution'] === 'first' ? 'First touch' : 'Last touch'],
            ['Generated', CarbonImmutable::parse($data['meta']['generatedAt'])->format('j M Y H:i').' UTC'],
            ['Currency', 'British pounds (£, other currencies converted)'],
            [],
            ['TOTALS'],
            ['Campaigns', 'Sessions', 'Leads', 'Qualified', 'Won', 'Revenue', 'Spend', 'Cost per lead', 'Return on spend'],
            [$t['campaigns'], $t['sessions'], $t['leads'], $t['qualified'], $t['won'], $money($t['revenueGbp']), $money($t['spendGbp']),
                $money($t['costPerLeadGbp']), $t['roas'] === null ? '—' : $t['roas'].'×'],
            [],
            ['CAMPAIGNS'],
            ['Campaign', 'Tag (utm_campaign)', 'Status', 'Channel', 'Starts', 'Ends', 'Budget', 'Spend', 'Sessions', 'Leads', 'Qualified', 'Won',
                'Revenue', 'Conversion', 'Cost per lead', 'Return on spend'],
        ];
        foreach ($data['campaigns'] as $c) {
            $rows[] = [Csv::text($c['name']), Csv::text($c['utmCampaign']), $c['status'], (string) $c['channel'], (string) $c['startsOn'], (string) $c['endsOn'],
                $money($c['budgetGbp']), $money($c['spendGbp']), $c['sessions'], $c['leads'], $c['qualified'], $c['won'], $money($c['revenueGbp']),
                $c['conversionRate'] === null ? '—' : Format::percent($c['conversionRate']), $money($c['costPerLeadGbp']),
                $c['roas'] === null ? '—' : $c['roas'].'×'];
        }
        if ($data['untracked'] !== []) {
            $rows[] = [];
            $rows[] = ['TAGS IN TRAFFIC WITH NO CAMPAIGN'];
            $rows[] = ['Tag (utm_campaign)', 'Sessions', 'Leads'];
            foreach ($data['untracked'] as $u) {
                $rows[] = [Csv::text($u['utmCampaign']), $u['sessions'], $u['leads']];
            }
        }
        $rows[] = [];
        $rows[] = ['DEFINITIONS'];
        $rows[] = ['Figure', 'What it is', 'How it is counted', 'Note'];
        foreach ($data['definitions'] as $key => $d) {
            $rows[] = [$key, $d['what'], $d['how'], $d['note']];
        }

        return Csv::document($rows);
    }
}
