"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, Calendar, CheckCircle2, Download, Mail } from "lucide-react";
import { downloadExecutiveReport, useExecutiveDashboard } from "@/hooks/use-executive-dashboard";
import { MetricDefinitionsContext } from "@/lib/dashboard/metric-definitions";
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
  const [exporting, setExporting] = useState(false);

  const { data, isLoading, error, refetch, isFetching } = useExecutiveDashboard(range, revPeriod);

  const firstName = (() => {
    const raw = user?.name?.trim();
    if (!raw) return "there";
    const first = raw.split(/\s+/)[0];
    return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
  })();

  async function handleExportCsv() {
    if (exporting) return;
    setExporting(true);
    try {
      const filename = await downloadExecutiveReport(range, revPeriod);
      setExportToast(`Exported ${filename}`);
    } catch (err) {
      setExportToast(err instanceof Error ? err.message : "Couldn't export the report.");
    } finally {
      setExporting(false);
      setTimeout(() => setExportToast(null), 3500);
    }
  }

  return (
    <div
      data-testid="executive-dashboard-workspace"
      className="se-workspace exec-dashboard-canvas relative min-h-[calc(100vh-76px)] overflow-x-clip px-4 sm:px-6 lg:px-10 pt-5 pb-12"
    >
      {/* Top dark hero band matching wireframe split canvas (#09232d top / #f8f8f8 bottom) */}
      <div
        aria-hidden="true"
        className="exec-dashboard-hero-band pointer-events-none absolute inset-x-0 top-0 h-[280px] sm:h-[268px] xl:h-[252px] z-0"
      />

      <div className="relative z-10 mx-auto max-w-[1360px] flex flex-col gap-5">
        {/* Top-right 3 action pills bar (sits in the dark band above the right white rail) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-2.5">
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-end gap-2.5 w-full sm:w-auto">
            {/* Pill 1: Time Range Select */}
            <div className="col-span-2 sm:col-span-1 inline-flex items-center justify-between sm:justify-start gap-2 rounded-full border border-white/15 bg-white/[0.1] backdrop-blur-sm px-3.5 py-1.5 text-[12px] font-medium text-white shadow-sm hover:border-[#2ae9c9]/50 transition-colors">
              <div className="inline-flex items-center gap-2">
                <Calendar size={13.5} className="text-[#2ae9c9] shrink-0" />
                <select
                  aria-label="Dashboard timeframe"
                  value={range}
                  onChange={(e) => setRange(e.target.value as DashboardTimeRange)}
                  className="bg-transparent text-white outline-none cursor-pointer pr-1"
                >
                  {RANGE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value} className="bg-[#09232d] text-white">
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Pill 2: View Email Automation */}
            <Link
              href="/email-automation?source=dashboard"
              data-testid="dashboard-view-email-automation-btn"
              className="inline-flex items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[0.1] backdrop-blur-sm px-3.5 py-1.5 text-[12px] font-semibold text-white hover:bg-white/[0.16] hover:border-[#2ae9c9]/50 transition-colors whitespace-nowrap"
            >
              <Mail size={13.5} className="text-[#2ae9c9] shrink-0" />
              <span className="truncate">View Email Automation</span>
            </Link>

            {/* Pill 3: Export Report */}
            <button
              type="button"
              data-testid="export-report-btn"
              onClick={handleExportCsv}
              disabled={exporting}
              aria-busy={exporting}
              className="se-primary inline-flex items-center justify-center gap-2 px-4 py-1.5 text-[12px] font-bold cursor-pointer whitespace-nowrap"
            >
              <Download size={13.5} className="shrink-0" />
              <span>Export Report</span>
            </button>
          </div>
        </div>

        {/* Export Toast */}
        {exportToast && (
          <div
            data-testid="export-toast"
            className="inline-flex items-center gap-2 self-end rounded-full border border-[#2ae9c9]/40 bg-[#09232d] px-4 py-2 text-[12px] font-semibold text-[#2ae9c9] shadow-lg"
          >
            <CheckCircle2 size={14} />
            <span>{exportToast}</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            data-testid="dashboard-load-error"
            className="inline-flex items-center gap-2 self-end rounded-full border border-[#f87171]/40 bg-[#09232d] px-4 py-2 text-[12px] font-semibold text-white"
          >
            <AlertCircle size={14} className="text-[#f87171]" />
            <span>{data ? "Couldn't refresh. Showing the last loaded figures." : error.message}</span>
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              className="ml-1 text-[#2ae9c9] underline-offset-2 hover:underline cursor-pointer"
            >
              {isFetching ? "Retrying…" : "Retry"}
            </button>
          </div>
        )}

        {/* Primary 3-Column Wireframe Bento Grid */}
        {isLoading && !data ? (
          <div className="grid grid-cols-1 xl:grid-cols-[minmax(285px,0.78fr)_minmax(0,1.22fr)_minmax(345px,1fr)] gap-5 animate-pulse">
            <div className="flex flex-col gap-5">
              <div className="h-[168px] rounded-[22px] bg-white/10" />
              <div className="h-[460px] rounded-[22px] bg-[#09232d]/15" />
            </div>
            <div className="flex flex-col gap-4">
              <div className="h-[232px] rounded-[22px] bg-[#2ae9c9]/25" />
              <div className="h-[68px] rounded-[14px] bg-[#09232d]/15" />
              <div className="h-[56px] rounded-[14px] bg-[#09232d]/15" />
              <div className="h-[268px] rounded-[22px] bg-[#09232d]/15" />
            </div>
            <div className="h-[648px] rounded-[22px] bg-white/90 shadow-md" />
          </div>
        ) : data ? (
          <MetricDefinitionsContext.Provider value={data.definitions ?? {}}>
            <div className="grid grid-cols-1 xl:grid-cols-[minmax(285px,0.78fr)_minmax(0,1.22fr)_minmax(345px,1fr)] gap-5 items-stretch">
              {/* Column 1 (Left): Greeting in dark hero band + Tall Revenue Flow Card on light canvas */}
              <div className="flex flex-col gap-5 min-w-0">
                <div className="flex flex-col justify-center px-1 pt-2 pb-4 xl:min-h-[178px] xl:pt-4 xl:pb-6">
                  <p
                    data-testid="dashboard-greeting-eyebrow"
                    className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#2ae9c9] mb-1.5"
                  >
                    WELCOME BACK, {firstName.toUpperCase()}
                  </p>
                  <h1 className="text-[32px] sm:text-[36px] font-bold tracking-tight text-white leading-[1.12]">
                    Hi, {firstName}!
                  </h1>
                  <p className="mt-2 text-[15px] sm:text-[16px] font-normal text-white/80 leading-snug max-w-[260px]">
                    What can we help you with today?
                  </p>
                </div>

                <div className="flex-1 flex flex-col">
                  <RevenueFlowCard
                    performance={data.revenuePerformance}
                    revPeriod={revPeriod}
                    onPeriodChange={setRevPeriod}
                    onOpenBreakdown={() => setBreakdownOpen(true)}
                  />
                </div>
              </div>

              {/* Column 2 (Middle): Total Revenue Hero (overlapping band) + 2 Compact KPI Bars + Lead Source Split */}
              <div className="flex flex-col gap-4 min-w-0">
                <RevenueHeroCard
                  revenue={data.kpis.totalRevenue}
                  onOpenBreakdown={() => setBreakdownOpen(true)}
                  onOpenForecast={() => setForecastOpen(true)}
                />

                <CompactKpiStack kpis={data.kpis} />

                <div className="flex-1 flex flex-col">
                  <SourceSplitDonutCard leadSources={data.leadSources} />
                </div>
              </div>

              {/* Column 3 (Right): Tall White Rail (overlapping band) — Business Engines Deck + Hot Leads */}
              {/* On wide screens the rail fills the row height set by the other two
                  columns (absolute), so a long Hot Leads list scrolls inside it
                  instead of stretching the whole dashboard. */}
              <div data-testid="right-rail-slot" className="relative flex flex-col min-w-0 xl:min-h-[640px]">
                <ExecutiveRightRail
                  engines={data.businessEngines}
                  hotLeads={data.hotLeads}
                />
              </div>
            </div>

            {/* Secondary Below-the-Fold Row: Conversion Funnel + Recent Activity */}
            <RecentActivityStrip
              activity={data.realtimeActivity}
              funnel={data.conversionFunnel}
              range={data.range}
            />
          </MetricDefinitionsContext.Provider>
        ) : null}
      </div>

      {/* Modals */}
      {data && (
        <MetricDefinitionsContext.Provider value={data.definitions ?? {}}>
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
            projectedNext90DaysGbp={data.forecastModal.projectedNext90DaysGbp}
            growthRateAssumedPercent={data.forecastModal.growthRateAssumedPercent}
            pipelineCoverageRatio={data.forecastModal.pipelineCoverageRatio}
            quarters={data.forecastModal.quarters}
          />
        </MetricDefinitionsContext.Provider>
      )}
    </div>
  );
}
