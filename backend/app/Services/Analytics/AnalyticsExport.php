<?php

namespace App\Services\Analytics;

use App\Support\Reporting\Csv;
use App\Support\Reporting\Format;
use Carbon\CarbonImmutable;

/**
 * An /analytics view (website, social, or one platform) as an Excel-ready
 * CSV: every card of the page for the chosen period, then the definition of
 * each figure. UTF-8 with a byte-order mark, every cell quoted, and every
 * text cell guarded against spreadsheet formulas (campaign names and page
 * titles come from links and pages anyone can craft).
 */
class AnalyticsExport
{
    /** @param array<string, mixed> $data a service payload (with definitions and meta) */
    public function csv(array $data): string
    {
        $rows = [];
        $title = isset($data['platformName']) ? $data['platformName'].' Analytics' : ($data['channel'] === 'social' ? 'Social Media Analytics' : 'Website Analytics');
        $rows[] = ['P23 Africa · '.$title];
        $rows[] = ['Period', $data['meta']['period']['label']];
        $rows[] = ['Generated', CarbonImmutable::parse($data['meta']['generatedAt'])->format('j M Y H:i').' UTC'];
        $rows[] = ['Website data', $data['meta']['syncedLabel']];
        $rows[] = ['Currency', 'British pounds (£, other currencies converted)'];
        $rows[] = [];

        $rows[] = ['KEY FIGURES'];
        $rows[] = ['Metric', 'Value', 'Detail', 'Change vs previous period'];
        $h = $data['hero'];
        $rows[] = [$h['label'], $h['primaryFormatted'], Csv::text($h['secondaryBadge'].' · '.$h['subtext']), $this->delta($h['deltaPct'])];
        foreach (['bar1' => 'subtext', 'bar2Left' => 'subValue', 'bar2Right' => 'subValue'] as $key => $detail) {
            $c = $data[$key];
            $rows[] = [$c['label'], $c['valueFormatted'], Csv::text($c[$detail]), $this->delta($c['deltaPct'] ?? null)];
        }
        $rows[] = [];

        $chart = $data['barChart'];
        $rows[] = [strtoupper($chart['title'])];
        $rows[] = ['Item', $chart['primaryMetricLabel'], $chart['secondaryMetricLabel'], 'Detail'];
        foreach ($chart['items'] as $b) {
            $detail = $b['detailText'] ?? ($b['conversions'].' leads · '.$b['revenueFormatted'].' stated budget');
            $rows[] = [Csv::text($b['label']), (string) $b['primaryValue'], $this->pct($b['secondaryRate']), Csv::text($detail)];
        }
        $rows[] = [];

        $donut = $data['donut'];
        $rows[] = [strtoupper($donut['title'])];
        $rows[] = ['Segment', 'Count', 'Share', 'Detail'];
        foreach ($donut['segments'] as $s) {
            $rows[] = [Csv::text($s['name']), (string) $s['count'], $this->pct($s['percentage']), Csv::text($s['highlightMetric'] ?? '')];
        }
        $rows[] = ['Total', $donut['totalFormatted'], '', ''];
        $rows[] = [];

        $rows[] = [strtoupper($data['funnel']['title'])];
        $rows[] = ['Stage', 'Count', '% of first stage', 'Note'];
        foreach ($data['funnel']['stages'] as $st) {
            $rows[] = [$st['stage'], (string) $st['count'], $this->pct($st['percentage']), Csv::text($st['note'])];
        }
        $rows[] = [];

        if (isset($data['trackedAssets'])) {
            $rows[] = [strtoupper($data['trackedAssets']['title'])];
            $rows[] = ['Item', 'Target', 'Tag', 'Count', 'Secondary', 'Rate'];
            foreach ($data['trackedAssets']['items'] as $a) {
                $rows[] = [Csv::text($a['label']), Csv::text($a['target']), Csv::text($a['tag']), (string) $a['clicks'],
                    $a['secondaryCount'].' '.$a['secondaryLabel'], $a['ctrPct'] === null ? '—' : $this->pct($a['ctrPct']).' '.($a['rateLabel'] ?? '')];
            }
            $rows[] = [];
        }
        if (isset($data['topPosts'])) {
            $rows[] = [strtoupper($data['topPosts']['title'])];
            $rows[] = ['Link', 'Detail', 'Visits', 'Leads'];
            foreach ($data['topPosts']['items'] as $p) {
                $rows[] = [Csv::text($p['title']), Csv::text($p['meta']), $p['primaryMetric'], $p['secondaryMetric']];
            }
            $rows[] = [];
        }

        $table = $data['reportTable'] ?? $data['table'];
        $rows[] = [strtoupper($table['title'])];
        $rows[] = $table['columns'];
        foreach ($table['rows'] as $r) {
            $rows[] = isset($r['col3'])
                ? [Csv::text($r['title']), Csv::text($r['type']), $r['col3'], $r['col4'], $r['col5'], $r['col6'], $r['col7'], $r['col8'], $r['col9']]
                : [Csv::text($r['name']), Csv::text($r['group']), Csv::text($r['tag']), (string) $r['volume'], $r['metricA'], $r['metricB'],
                    ($data['meta']['ctaTracking'] ?? true) === false ? '—' : (string) $r['clicks'], (string) $r['leads'], $this->pct($r['ratePct']), $r['revenueFormatted']];
        }
        if ($table['rows'] === []) {
            $rows[] = ['No visits in this period'];
        }
        $rows[] = [];

        $rows[] = ['DEFINITIONS'];
        $rows[] = ['Figure', 'What it is', 'How it is counted', 'Note'];
        foreach ($data['definitions'] as $key => $d) {
            $rows[] = [$key, $d['what'], $d['how'], $d['note']];
        }

        return Csv::document($rows);
    }

    private function pct(float|int|null $value): string
    {
        return $value === null ? '—' : Format::percent((float) $value);
    }

    private function delta(float|int|null $value): string
    {
        return $value === null ? '—' : Format::signedPercent((float) $value);
    }
}
