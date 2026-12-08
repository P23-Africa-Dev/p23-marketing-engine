"use client";

import { useState } from "react";
import Link from "next/link";
import { Calendar, CheckCircle2, Download, Mail } from "lucide-react";
import { useExecutiveDashboard } from "@/hooks/use-executive-dashboard";
import { useAuthStore } from "@/store/auth";
import type {
  DashboardTimeRange,
  RevenueTimeframe,
} from "@/lib/api/contracts/executive-dashboard";
import {
  RevenueBreakdownModal,
  RevenueForecastModal,
} from "@/components/dashboard/executive/revenue-modals";
import { RevenueHeroCard } from "@/components/dashboard/executive/widgets/revenue-hero-card";
import { CompactKpiStack } from "@/components/dashboard/executive/widgets/compact-kpi-stack";
import { RevenueFlowCard } from "@/components/dashboard/executive/widgets/revenue-flow-card";
import { SourceSplitDonutCard } from "@/components/dashboard/executive/widgets/source-split-donut-card";
import { RecentActivityStrip } from "@/components/dashboard/executive/widgets/recent-activity-strip";
import { ExecutiveRightRail } from "@/components/dashboard/executive/widgets/executive-right-rail";

const RANGE_OPTIONS: { value: DashboardTimeRange; label: string }[] = [
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "1y", label: "Last 12 months" },
];

export function ExecutiveDashboardView() {
  const user = useAuthStore((s) => s.user);
  const [range, setRange] = useState<DashboardTimeRange>("30d");
  const [revPeriod, setRevPeriod] = useState<RevenueTimeframe>("30D");
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [forecastOpen, setForecastOpen] = useState(false);
  const [exportToast, setExportToast] = useState<string | null>(null);

  const { data, isLoading } = useExecutiveDashboard(range, revPeriod);

  const firstName = (() => {
    const raw = user?.name?.trim();
    if (!raw) return "EMMANUEL";
    return raw.split(/\s+/)[0].toUpperCase();
  })();

  function handleExportCsv() {
    if (!data) return;
    const filename = `p23-executive-growth-report-${range}.csv`;
    const rows = [
      ["Metric", "Value", "Delta"],
      ["Total Revenue", data.kpis.totalRevenue.formatted, `+${data.kpis.totalRevenue.deltaPercent}%`],
      ["Qualified Leads", data.kpis.qualifiedLeads.formatted, `+${data.kpis.qualifiedLeads.deltaPercent}%`],
      ["Conversion Rate", data.kpis.conversionRate.formatted, `+${data.kpis.conversionRate.deltaPercent}%`],
      ["Active Opportunities", data.kpis.activeOpps.formatted, `+${data.kpis.activeOpps.deltaPercent}%`],
      ["Programmes", data.kpis.programmes.formatted, `+${data.kpis.programmes.deltaPercent}%`],
    ];
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");

    try {
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      // jsdom / non-browser fallback
    }

    setExportToast(`Exported ${filename}`);
    setTimeout(() => setExportToast(null), 3500);
  }

  return (
    <div
      data-testid="executive-dashboard-workspace"
      className="se-workspace min-h-[calc(100vh-76px)] px-4 sm:px-6 lg:px-10 py-6 md:py-8"
    >
      <div className="mx-auto max-w-[1440px] flex flex-col gap-6">
        {/* Top Greeting & Action Bar */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p
              data-testid="dashboard-greeting-eyebrow"
              className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#2ae9c9]"
            >
              WELCOME BACK, {firstName}
            </p>
            <h1 className="mt-1 text-[28px] sm:text-[32px] font-bold tracking-tight text-white leading-tight">
              Dashboard
            </h1>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 w-full md:w-auto">
            {/* Time Range Select */}
            <div className="col-span-2 sm:col-span-1 inline-flex items-center justify-between sm:justify-start gap-2 rounded-full border border-[#294f5d] bg-[#022228] px-3.5 py-2 text-[12px] font-medium text-white shadow-sm">
              <div className="inline-flex items-center gap-2">
                <Calendar size={14} className="text-[#2ae9c9] shrink-0" />
                <select
                  aria-label="Dashboard timeframe"
                  value={range}
                  onChange={(e) => setRange(e.target.value as DashboardTimeRange)}
                  className="bg-transparent text-white outline-none cursor-pointer pr-1"
                >
                  {RANGE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value} className="bg-[#022228] text-white">
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <Link
              href="/email-automation?source=dashboard"
              data-testid="dashboard-view-email-automation-btn"
              className="se-control inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2 text-[12px] font-semibold whitespace-nowrap"
            >
              <Mail size={14} className="text-[#2ae9c9] shrink-0" />
              <span className="truncate">View Email Automation</span>
            </Link>

            <button
              type="button"
              data-testid="export-report-btn"
              onClick={handleExportCsv}
              className="se-primary inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2 text-[12px] font-bold cursor-pointer whitespace-nowrap"
            >
              <Download size={14} className="shrink-0" />
              <span>Export Report</span>
            </button>
          </div>
        </div>

        {/* Export Toast */}
        {exportToast && (
          <div
            data-testid="export-toast"
            className="inline-flex items-center gap-2 self-end rounded-full border border-[#2ae9c9]/40 bg-[#022228] px-4 py-2 text-[12px] font-semibold text-[#2ae9c9] shadow-lg"
          >
            <CheckCircle2 size={14} />
            <span>{exportToast}</span>
          </div>
        )}

        {/* Asymmetric 2-Column Bento Grid */}
        {isLoading && !data ? (
          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-5 animate-pulse">
            <div className="flex flex-col gap-5">
              <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-5">
                <div className="h-[240px] rounded-[26px] bg-white/10" />
                <div className="h-[240px] rounded-[26px] bg-white/10" />
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="h-[280px] rounded-[26px] bg-white/10" />
                <div className="h-[280px] rounded-[26px] bg-white/10" />
              </div>
              <div className="h-[210px] rounded-[26px] bg-white/10" />
            </div>
            <div className="h-[760px] rounded-[28px] bg-white/10" />
          </div>
        ) : data ? (
          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-5 items-start">
            {/* Left Main Bento Column (3 Rows) */}
            <div className="flex flex-col gap-5 min-w-0">
              {/* Row 1: Mint-Lime Hero Card + 2 Stacked KPI Cards */}
              <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-5">
                <RevenueHeroCard
                  revenue={data.kpis.totalRevenue}
                  onOpenBreakdown={() => setBreakdownOpen(true)}
                  onOpenForecast={() => setForecastOpen(true)}
                />
                <CompactKpiStack kpis={data.kpis} />
              </div>

              {/* Row 2: Revenue Flow Bars + Lead Source Split Donut */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <RevenueFlowCard
                  performance={data.revenuePerformance}
                  revPeriod={revPeriod}
                  onPeriodChange={setRevPeriod}
                  onOpenBreakdown={() => setBreakdownOpen(true)}
                />
                <SourceSplitDonutCard leadSources={data.leadSources} />
              </div>

              {/* Row 3: Conversion Funnel + Recent Activity Strip */}
              <RecentActivityStrip
                activity={data.realtimeActivity}
                funnel={data.conversionFunnel}
              />
            </div>

            {/* Right Sidebar Rail: Stacked 3 Business Engines + Hot Leads */}
            <ExecutiveRightRail
              engines={data.businessEngines}
              hotLeads={data.hotLeads}
            />
          </div>
        ) : null}
      </div>

      {/* Modals */}
      {data && (
        <>
          <RevenueBreakdownModal
            open={breakdownOpen}
            onClose={() => setBreakdownOpen(false)}
            totalRevenueFormatted={data.kpis.totalRevenue.formatted}
            regions={data.breakdownModal.regions}
            engines={data.businessEngines.items}
          />
          <RevenueForecastModal
            open={forecastOpen}
            onClose={() => setForecastOpen(false)}
            projectedNext90DaysUsd={data.forecastModal.projectedNext90DaysUsd}
            growthRateAssumedPercent={data.forecastModal.growthRateAssumedPercent}
            pipelineCoverageRatio={data.forecastModal.pipelineCoverageRatio}
            quarters={data.forecastModal.quarters}
          />
        </>
      )}
    </div>
  );
}
