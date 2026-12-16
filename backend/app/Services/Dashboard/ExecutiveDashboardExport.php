<?php

namespace App\Services\Dashboard;

use Carbon\CarbonImmutable;

/**
 * The Executive dashboard as an Excel-ready CSV: every section of the page
 * for the chosen period, then the definition of each figure. UTF-8 with a
 * byte-order mark (Excel shows £, ₦ and accents correctly), every cell quoted,
 * LF line ends, and text from user data guarded against spreadsheet formulas.
 */
class ExecutiveDashboardExport
{
    /** @param array<string, mixed> $data the ExecutiveDashboardService payload (with definitions) */
    public function csv(array $data): string
    {
        $rows = [];
        $generated = CarbonImmutable::parse($data['generatedAt']);
        $revLabels = ['7D' => 'Last 7 days', '30D' => 'Last 30 days', '90D' => 'Last 90 days', '1Y' => 'Last 12 months'];
        $k = $data['kpis'];

        $rows[] = ['P23 Africa · Executive Growth Report'];
        $rows[] = ['Period', $data['period']['label']];
        $rows[] = ['Revenue chart period', $revLabels[$data['revPeriod']] ?? $data['revPeriod']];
        $rows[] = ['Generated', $generated->format('j M Y H:i').' UTC'];
        $rows[] = ['Currency', 'British pounds (£, other currencies converted)'];
        $rows[] = [];

        $rows[] = ['KEY FIGURES'];
        $rows[] = ['Metric', 'Value', 'Change vs previous period'];
        $rows[] = ['Total Revenue', $k['totalRevenue']['formatted'], $this->pct($k['totalRevenue']['deltaPercent']).' ('.$k['totalRevenue']['deltaAmountFormatted'].')'];
        $rows[] = ['Qualified Leads', $k['qualifiedLeads']['formatted'], $this->pct($k['qualifiedLeads']['deltaPercent'])];
        $rows[] = ['Conversion Rate', $k['conversionRate']['formatted'], $this->pct($k['conversionRate']['deltaPercent'])];
        $rows[] = ['Active Opportunities', $k['activeOpps']['formatted'], $this->pct($k['activeOpps']['deltaPercent'])];
        $rows[] = ['Programmes', $k['programmes']['formatted'], $this->pct($k['programmes']['deltaPercent'])];
        $rows[] = [];

        $rows[] = ['REVENUE FLOW · '.strtoupper($revLabels[$data['revPeriod']] ?? $data['revPeriod'])];
        $rows[] = ['Dates', 'Revenue (GBP)', 'Change vs same dates in previous period'];
        foreach ($data['revenuePerformance']['barsByPeriod'][$data['revPeriod']] ?? [] as $bar) {
            $rows[] = [$bar['label'], $this->num($bar['value']), $bar['deltaLabel']];
        }
        $rows[] = ['Total', $this->num(array_sum(array_column($data['revenuePerformance']['barsByPeriod'][$data['revPeriod']] ?? [], 'value'))), $this->pct($data['revenuePerformance']['deltaPercent'])];
        $rows[] = [];

        $rows[] = ['BUSINESS ENGINES'];
        $rows[] = ['Engine', 'Share of revenue', 'Revenue (GBP)', 'Active deals', 'Trend vs previous period'];
        foreach ($data['businessEngines']['items'] as $e) {
            $rows[] = [$e['name'], $this->pct($e['percentage'], false), $this->num($e['revenueContributionGbp']), (string) $e['activeDeals'], $e['trend'] === 'up' ? 'Up or level' : 'Down'];
        }
        $rows[] = [];

        $rows[] = ['REVENUE BY REGION'];
        $rows[] = ['Region', 'Countries', 'Revenue (GBP)', 'Share', 'Growth vs a year earlier'];
        foreach ($data['breakdownModal']['regions'] as $r) {
            $rows[] = [$this->text($r['region']), $this->text($r['countries']), $this->num($r['revenueGbp']), $this->pct($r['sharePercent'], false), $this->pct($r['yoyGrowthPercent'])];
        }
        if ($data['breakdownModal']['regions'] === []) {
            $rows[] = ['No revenue in this period'];
        }
        $rows[] = [];

        $rows[] = ['LEAD SOURCES · '.$data['leadSources']['monthLabel']];
        $rows[] = ['Source', 'Leads', 'Share'];
        foreach ($data['leadSources']['segments'] as $s) {
            $rows[] = [$s['name'], (string) $s['count'], $this->pct($s['percentage'], false)];
        }
        $rows[] = ['Total', (string) $data['leadSources']['totalLeads'], $data['leadSources']['totalLeads'] > 0 ? '100%' : '0%'];
        $rows[] = [];

        $rows[] = ['CONVERSION FUNNEL'];
        $rows[] = ['Stage', 'Leads', '% of all leads'];
        foreach ($data['conversionFunnel']['stages'] as $st) {
            $rows[] = [$st['stage'], (string) $st['count'], $this->pct($st['percentage'], false)];
        }
        $rows[] = [];

        $rows[] = ['HOT LEADS · TOP '.count($data['hotLeads']['items']).' OF '.$data['hotLeads']['totalCount']];
        $rows[] = ['Lead', 'Score', 'Temperature', 'Why', 'CRM lead ID'];
        foreach ($data['hotLeads']['items'] as $h) {
            $rows[] = [$this->text($h['company']), (string) $h['matchScore'], $h['temperature'], $this->text($h['intentLabel']), (string) ($h['leadId'] ?? '')];
        }
        if ($data['hotLeads']['items'] === []) {
            $rows[] = ['No hot leads right now'];
        }
        $rows[] = [];

        $rows[] = ['RECENT ACTIVITY'];
        $rows[] = ['When (UTC)', 'Category', 'What happened', 'By'];
        foreach ($data['realtimeActivity']['items'] as $a) {
            $rows[] = [CarbonImmutable::parse($a['happenedAt'])->format('j M Y H:i'), $a['category'], $this->text($a['title']), $this->text($a['actor'])];
        }
        if ($data['realtimeActivity']['items'] === []) {
            $rows[] = ['No activity in this period'];
        }
        $rows[] = [];

        $f = $data['forecastModal'];
        $rows[] = ['REVENUE FORECAST · MODEL '.($f['model']['version'] ?? '')];
        $rows[] = ['Next 90 days (GBP)', $this->num($f['projectedNext90DaysGbp'])];
        $rows[] = ['Revenue growth, last 12 months vs the 12 before', $this->pct($f['growthRateAssumedPercent'])];
        $rows[] = ['Pipeline coverage', $f['pipelineCoverageRatio'].'x'];
        $rows[] = ['Month', 'Expected (GBP)', 'Low (GBP)', 'High (GBP)', 'Confidence'];
        foreach ($f['quarters'] as $q) {
            $rows[] = [$q['period'], $this->num($q['projectedGbp']), $this->num($q['lowerBoundGbp']), $this->num($q['upperBoundGbp']), $q['confidencePercent'].'%'];
        }
        $rows[] = [];

        $rows[] = ['DEFINITIONS'];
        $rows[] = ['Figure', 'What it shows', 'How it is counted', 'Note'];
        foreach ($data['definitions'] ?? [] as $key => $d) {
            $rows[] = [$key, $d['what'], $d['how'], $d['note']];
        }

        return "\u{FEFF}".implode('', array_map(fn (array $r) => $this->line($r), $rows));
    }

    /** @param list<string> $cells */
    private function line(array $cells): string
    {
        return implode(',', array_map(fn ($c) => '"'.str_replace('"', '""', (string) $c).'"', $cells))."\n";
    }

    /** User-supplied text: a leading = + - @ (or tab / CR) would run as a formula in Excel. */
    private function text(?string $value): string
    {
        $value = (string) $value;

        return $value !== '' && in_array($value[0], ['=', '+', '-', '@', "\t", "\r"], true) ? "'".$value : $value;
    }

    private function num(float|int $value): string
    {
        $value = round((float) $value, 2);

        return $value == floor($value) ? (string) (int) $value : number_format($value, 2, '.', '');
    }

    private function pct(float|int $value, bool $signed = true): string
    {
        $s = rtrim(rtrim(number_format((float) $value, 2, '.', ''), '0'), '.');

        return ($signed && $value > 0 ? '+' : '').$s.'%';
    }
}
