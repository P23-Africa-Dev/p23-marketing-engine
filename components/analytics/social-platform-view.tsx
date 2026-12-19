"use client";

import React, { useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
} from "recharts";
import {
  Calendar,
  Download,
  Globe,
  Link2,
  MousePointerClick,
  Share2,
  ShieldCheck,
  TrendingUp,
  Zap,
} from "lucide-react";
import type { AnalyticsDateRange, AnalyticsDetailRef } from "@/lib/api/contracts/channel-analytics";
import { columnDefinitionKey } from "@/lib/analytics/column-definitions";
import type {
  SocialPlatformAnalyticsSnapshot,
  SocialPlatformSlug,
} from "@/lib/api/contracts/social-platform-analytics";
import { downloadAnalyticsReport, useSocialPlatformAnalytics } from "@/hooks/use-channel-analytics";
import { InfoHint } from "@/components/dashboard/executive/widgets/info-hint";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { MetricDefinitionsContext } from "@/lib/dashboard/metric-definitions";
import { ChartSkeleton } from "./analytics-skeleton";
import { AnalyticsStatus, DeltaPill } from "./analytics-bits";
import { PlatformAccountCard, PlatformAccountDetails } from "./platform-account-section";

const FUNNEL_THEMES = [
  {
    accent: "#0d9488",
    bg: "linear-gradient(135deg, #ecfdf9 0%, #cffaf0 100%)",
    border: "rgba(13, 148, 136, 0.24)",
    pillBg: "rgba(13, 148, 136, 0.14)",
  },
  {
    accent: "#0284c7",
    bg: "linear-gradient(135deg, #f0f9ff 0%, #d8eefe 100%)",
    border: "rgba(2, 132, 199, 0.24)",
    pillBg: "rgba(2, 132, 199, 0.14)",
  },
  {
    accent: "#7c3aed",
    bg: "linear-gradient(135deg, #f5f3ff 0%, #e7dcff 100%)",
    border: "rgba(124, 58, 237, 0.24)",
    pillBg: "rgba(124, 58, 237, 0.14)",
  },
  {
    accent: "#db2777",
    bg: "linear-gradient(135deg, #fdf2f8 0%, #fce0ef 60%, #ffedd5 100%)",
    border: "rgba(219, 39, 119, 0.24)",
    pillBg: "rgba(219, 39, 119, 0.14)",
  },
  {
    accent: "#15803d",
    bg: "linear-gradient(135deg, #f0fdf4 0%, #d5f9df 60%, #e4fcc2 100%)",
    border: "rgba(21, 128, 61, 0.24)",
    pillBg: "rgba(21, 128, 61, 0.14)",
  },
];

type SocialPlatformViewProps = {
  platform: SocialPlatformSlug;
  dateRange: AnalyticsDateRange;
  mounted: boolean;
  onDateRangeChange: (next: AnalyticsDateRange) => void;
  onSwitchToWebsite: () => void;
  onToast: (msg: string) => void;
  /** Opens the details panel for a table row (the panel lives in AnalyticsView). */
  onShowDetails?: (detail: AnalyticsDetailRef) => void;
};

export function SocialPlatformView({
  platform,
  dateRange,
  mounted,
  onDateRangeChange,
  onSwitchToWebsite,
  onToast,
  onShowDetails,
}: SocialPlatformViewProps) {
  const [barMetricMode, setBarMetricMode] = useState<"primary" | "rate">("primary");
  const [hoveredDonutId, setHoveredDonutId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const query = useSocialPlatformAnalytics(platform, dateRange);
  const snapshot: SocialPlatformAnalyticsSnapshot | undefined =
    query.data && query.data.platform === platform ? query.data : undefined;

  async function handleExportCsv() {
    if (exporting) return;
    setExporting(true);
    try {
      onToast(`Exported ${await downloadAnalyticsReport("social", dateRange, platform)}`);
    } catch (e) {
      onToast(e instanceof Error ? e.message : "Couldn't export the report.");
    } finally {
      setExporting(false);
    }
  }

  const donutRadius = 50;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const donutSegments = (snapshot?.donut.segments ?? []).reduce<
    Array<{
      segment: SocialPlatformAnalyticsSnapshot["donut"]["segments"][number];
      dashLength: number;
      offset: number;
    }>
  >((acc, seg) => {
    const prevOffset =
      acc.length > 0
        ? acc[acc.length - 1].offset + acc[acc.length - 1].dashLength
        : 0;
    const dashLength = (seg.percentage / 100) * donutCircumference;
    acc.push({ segment: seg, dashLength, offset: prevOffset });
    return acc;
  }, []);

  const split = snapshot?.meta.layout === "split" && snapshot.account !== undefined;

  const activeDonut = hoveredDonutId
    ? snapshot?.donut.segments.find((s) => s.id === hoveredDonutId) ?? null
    : null;

  return (
    <MetricDefinitionsContext.Provider value={snapshot?.definitions ?? {}}>
    <div
      className="flex flex-col gap-5"
      data-testid={`platform-analytics-${platform}`}
    >
      {/* Top-Right Controls Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <span
          data-testid="platform-api-source"
          className="inline-flex w-fit items-center gap-1.5 rounded-full border border-[#2ae9c9]/25 bg-white/[0.06] px-3 py-1 text-[11px] font-semibold text-[#2ae9c9]"
        >
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          {snapshot ? <span>{snapshot.apiSource}</span> : <span className="h-3 w-32 rounded bg-white/15 motion-safe:animate-pulse" />}
        </span>

        <div className="flex flex-wrap items-center justify-end gap-2.5">
          {/* Keep Website | Social media toggle accessible from individual platform views */}
          <div
            role="tablist"
            aria-label="Analytics channel"
            className="an-toggle-group inline-flex items-center rounded-full border border-white/15 bg-white/[0.08] backdrop-blur-sm p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={false}
              onClick={onSwitchToWebsite}
              data-testid="toggle-website-channel"
              className="an-toggle-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[12px] font-semibold text-white/75 hover:text-white transition-all cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span>Website</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={true}
              data-testid="toggle-social-channel"
              className="an-toggle-btn is-active inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[12px] font-semibold bg-[#2ae9c9] text-[#09232d] shadow-xs transition-all cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5 shrink-0" />
              <span>Social media</span>
            </button>
          </div>

          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.1] backdrop-blur-sm px-3.5 py-1.5 text-[12px] font-medium text-white hover:border-[#2ae9c9]/50 transition-colors">
            <Calendar className="w-3.5 h-3.5 text-[#2ae9c9] shrink-0" />
            <SearchableSelect
              aria-label="Date range selector"
              variant="enterprise"
              className="bg-transparent text-white outline-none cursor-pointer pr-1"
              value={dateRange}
              onChange={(val) =>
                onDateRangeChange(val as AnalyticsDateRange)
              }
              options={[
                { value: "7d", label: "Last 7 Days" },
                { value: "30d", label: "Last 30 Days" },
                { value: "90d", label: "Last 90 Days" },
                { value: "1y", label: "Last 12 Months" },
                { value: "all", label: "All Time" },
              ]}
            />
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting || !snapshot}
            data-testid="export-platform-report-btn"
            className="se-primary inline-flex items-center justify-center gap-2 px-4 py-1.5 text-[12px] font-bold cursor-pointer whitespace-nowrap disabled:opacity-60 disabled:cursor-wait"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>{exporting ? "Exporting…" : `Export ${snapshot?.platformName ?? ""} CSV`}</span>
          </button>
        </div>
      </div>

      {!snapshot ? (
        <AnalyticsStatus platform
          error={query.isError ? query.error.message : null}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <>

      {/* Primary 3-Column Bento Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(300px,0.84fr)_minmax(0,1.22fr)_minmax(345px,0.98fr)] gap-5 items-start">
        {/* Column 1: Heading + Format Performance Bar Chart */}
        <div className="flex flex-col gap-5 min-w-0">
          <div className="flex flex-col justify-center px-1 pt-1 pb-3 xl:min-h-[178px] xl:pt-2 xl:pb-6">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#2ae9c9] mb-1.5">
              {snapshot.eyebrow}
            </p>
            <h1 className="text-[26px] sm:text-[30px] font-bold tracking-tight text-white leading-[1.14]">
              {snapshot.title}
            </h1>
            <p className="mt-2 text-[13.5px] font-normal text-white/75 leading-relaxed">
              {snapshot.subtitle}
            </p>
          </div>

          <div className="rounded-[22px] border border-[#294f5d]/35 bg-[#09232d] p-5 flex flex-col gap-4 shadow-[var(--exec-dark-card-shadow)]">
            <div className="flex flex-col gap-3">
              <div>
                <h3 className="inline-flex items-center gap-1.5 text-[16px] font-semibold text-white leading-tight">
                  {snapshot.barChart.title}
                  <InfoHint metric="platform.chart" label={`About ${snapshot.barChart.title}`} />
                </h3>
                <p className="text-[11.5px] text-white/55 mt-0.5">
                  Comparing{" "}
                  {barMetricMode === "primary"
                    ? snapshot.barChart.primaryMetricLabel
                    : snapshot.barChart.secondaryMetricLabel}
                </p>
              </div>

              <div className="inline-flex w-fit items-center rounded-full bg-white/[0.07] border border-white/10 p-0.5">
                <button
                  type="button"
                  onClick={() => setBarMetricMode("primary")}
                  className={`rounded-full px-2.5 py-1 text-[10.5px] font-bold transition-colors cursor-pointer ${
                    barMetricMode === "primary"
                      ? "bg-[#2ae9c9] text-[#09232d]"
                      : "text-white/65 hover:text-white"
                  }`}
                >
                  {snapshot.barChart.primaryMetricLabel}
                </button>
                <button
                  type="button"
                  onClick={() => setBarMetricMode("rate")}
                  className={`rounded-full px-2.5 py-1 text-[10.5px] font-bold transition-colors cursor-pointer ${
                    barMetricMode === "rate"
                      ? "bg-[#2ae9c9] text-[#09232d]"
                      : "text-white/65 hover:text-white"
                  }`}
                >
                  {snapshot.barChart.secondaryMetricLabel}
                </button>
              </div>
            </div>

            <div className="h-[305px] w-full">
              {mounted ? (
                <ResponsiveContainer width="100%" height={305}>
                  <BarChart
                    data={snapshot.barChart.items}
                    margin={{ top: 10, right: 8, left: -14, bottom: 32 }}
                  >
                    <XAxis
                      dataKey="label"
                        tickFormatter={(v: string) => (v.length > 16 ? `${v.slice(0, 15)}…` : v)}
                      stroke="rgba(255,255,255,0.52)"
                      fontSize={10.5}
                      tickLine={false}
                      axisLine={{ stroke: "rgba(255,255,255,0.12)" }}
                      interval={0}
                      angle={-18}
                      textAnchor="end"
                    />
                    <YAxis
                      stroke="rgba(255,255,255,0.52)"
                      fontSize={10.5}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(val: number) =>
                        barMetricMode === "rate"
                          ? `${val}%`
                          : val >= 1000
                          ? `${(val / 1000).toFixed(0)}k`
                          : String(val)
                      }
                    />
                    <Tooltip
                      cursor={{ fill: "rgba(42, 233, 201, 0.08)" }}
                      content={({ active, payload }) => {
                        if (active && payload && payload.length) {
                          const row = payload[0].payload;
                          return (
                            <div className="rounded-xl p-3 shadow-2xl text-white text-xs bg-[#04141a] border border-[#2ae9c9]/35">
                              <p className="font-semibold text-white mb-1">
                                {row.label}
                              </p>
                              <p className="text-[#2ae9c9] tabular-nums">
                                {snapshot.barChart.primaryMetricLabel}:{" "}
                                <strong>
                                  {row.primaryValue.toLocaleString("en-US")}
                                </strong>{" "}
                                · <strong>{row.secondaryLabel}</strong>
                              </p>
                              <p className="text-white/70 mt-0.5 tabular-nums">
                                {row.detailText}
                              </p>
                            </div>
                          );
                        }
                        return null;
                      }}
                    />
                    <Bar
                      dataKey={
                        barMetricMode === "primary"
                          ? "primaryValue"
                          : "secondaryRate"
                      }
                      radius={[10, 10, 4, 4]}
                    >
                      {snapshot.barChart.items.map((entry) => (
                        <Cell key={entry.id} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <ChartSkeleton />
              )}
            </div>
          </div>
        </div>

        {/* Column 2: Mint Hero Card + 2 Stacked Dark KPI Bars + Fluid Donut */}
        <div className="flex flex-col gap-4 min-w-0">
          <div
            data-testid="platform-hero-kpi"
            className="exec-hero-card-shadow relative overflow-hidden rounded-[22px] p-6 flex flex-col justify-between min-h-[212px] text-[#022228]"
            style={{
              background:
                "linear-gradient(135deg, #2ae9c9 0%, #6ef3b8 54%, #c4f88c 100%)",
            }}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-10 -bottom-10 h-44 w-44 rounded-[36px] rotate-12 bg-[#022228]/[0.07]"
            />
            <div className="relative z-10">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold tracking-tight text-[#022228]/80">
                  {snapshot.hero.label}
                  <InfoHint metric="platform.hero" label={`About ${snapshot.hero.label}`} />
                </span>
                <DeltaPill delta={snapshot.hero.deltaPct} tone="hero" />
              </div>

              <div className="mt-3 flex flex-wrap items-baseline gap-2">
                <strong className="text-[36px] sm:text-[40px] font-bold tracking-tight leading-none tabular-nums">
                  {snapshot.hero.primaryFormatted}
                </strong>
                <span className="text-[14px] font-bold text-[#022228]/70 tabular-nums">
                  ({snapshot.hero.secondaryBadge})
                </span>
              </div>

              <p className="mt-2.5 text-[12px] font-medium text-[#022228]/80">
                {snapshot.hero.subtext}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            <div className="rounded-[14px] border border-[#294f5d]/40 bg-[#09232d] px-5 py-3.5 flex items-center justify-between gap-4 shadow-[var(--exec-dark-card-shadow)]">
              <div className="min-w-0 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-white/65">
                  <Zap className="w-3.5 h-3.5 text-[#b8f78e] shrink-0" />
                  {snapshot.bar1.label}
                  <InfoHint metric="platform.leads" label={`About ${snapshot.bar1.label}`} />
                </span>
                <strong className="text-[22px] font-bold text-white leading-none tabular-nums">
                  {snapshot.bar1.valueFormatted}
                </strong>
                <span className="text-[11px] text-white/45 truncate">
                  {snapshot.bar1.subtext}
                </span>
              </div>
              <DeltaPill delta={snapshot.bar1.deltaPct} />
            </div>

            {/* Split layout: the account card takes this slot (the classic layout's account figures). */}
            {split && snapshot.account && <PlatformAccountCard section={snapshot.account} />}
            {!split && (
            <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-white/10 rounded-[14px] border border-[#294f5d]/40 bg-[#09232d] shadow-[var(--exec-dark-card-shadow)] overflow-hidden">
              <div className="px-4 py-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white/65">
                    <TrendingUp className="w-3.5 h-3.5 text-[#b8f78e] shrink-0" />
                    {snapshot.bar2Left.label}
                    <InfoHint metric="platform.engagement" label={`About ${snapshot.bar2Left.label}`} />
                  </span>
                  <div className="mt-1 flex items-baseline gap-1.5">
                    <strong className="text-[19px] font-bold text-white leading-none tabular-nums">
                      {snapshot.bar2Left.valueFormatted}
                    </strong>
                    <span className="text-[11px] font-medium text-white/55 tabular-nums truncate">
                      {snapshot.bar2Left.subValue}
                    </span>
                  </div>
                </div>
                <DeltaPill delta={snapshot.bar2Left.deltaPct} />
              </div>

              <div className="px-4 py-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white/65">
                    <MousePointerClick className="w-3.5 h-3.5 text-[#2ae9c9] shrink-0" />
                    {snapshot.bar2Right.label}
                    <InfoHint metric="platform.followers" label={`About ${snapshot.bar2Right.label}`} />
                  </span>
                  <div className="mt-1 flex flex-wrap items-baseline gap-1.5">
                    <strong className="text-[19px] font-bold text-white leading-none tabular-nums">
                      {snapshot.bar2Right.valueFormatted}
                    </strong>
                    <span className="text-[11px] font-medium text-[#2ae9c9] tabular-nums truncate">
                      {snapshot.bar2Right.subValue}
                    </span>
                  </div>
                </div>
              </div>
            </div>
            )}
          </div>

          {/* Container-Responsive Donut */}
          <div className="@container rounded-[22px] border border-[#294f5d]/35 bg-[#09232d] p-5 sm:p-6 flex flex-col justify-between shadow-[var(--exec-dark-card-shadow)]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="inline-flex items-center gap-1.5 text-[16px] sm:text-[17px] font-semibold text-white leading-tight">
                  {snapshot.donut.title}
                  <InfoHint metric="platform.mix" label={`About ${snapshot.donut.title}`} />
                </h3>
                <p className="text-[12px] text-white/55 mt-0.5">
                  {snapshot.donut.subtitle}
                </p>
              </div>
              <span className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-[11px] font-semibold text-white/80 shrink-0 uppercase">
                {dateRange}
              </span>
            </div>

            <div className="mt-5 grid grid-cols-1 @[400px]:grid-cols-[minmax(160px,42%)_1fr] items-center gap-5 @[480px]:gap-7">
              <div className="relative mx-auto w-[clamp(160px,38cqi,220px)] aspect-square shrink-0">
                <svg viewBox="0 0 128 128" className="h-full w-full -rotate-90">
                  <circle
                    cx="64"
                    cy="64"
                    r={donutRadius}
                    fill="transparent"
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth="15"
                  />
                  {donutSegments.map(({ segment, dashLength, offset }) => {
                    const isDimmed =
                      hoveredDonutId !== null && hoveredDonutId !== segment.id;
                    return (
                      <circle
                        key={segment.id}
                        cx="64"
                        cy="64"
                        r={donutRadius}
                        fill="transparent"
                        stroke={segment.color}
                        strokeWidth={hoveredDonutId === segment.id ? "17" : "15"}
                        strokeDasharray={`${Math.max(2, dashLength - 2.5)} ${donutCircumference}`}
                        strokeDashoffset={-offset}
                        strokeLinecap="round"
                        onMouseEnter={() => setHoveredDonutId(segment.id)}
                        onMouseLeave={() => setHoveredDonutId(null)}
                        className="cursor-pointer transition-all duration-200"
                        style={{ opacity: isDimmed ? 0.35 : 1 }}
                      />
                    );
                  })}
                </svg>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-3">
                  <span className="text-[clamp(10px,2.2cqi,12px)] font-medium text-white/60 truncate max-w-full">
                    {activeDonut ? activeDonut.name : snapshot.donut.centerLabel}
                  </span>
                  <span className="mt-0.5 text-[clamp(22px,5cqi,28px)] font-bold text-white tabular-nums leading-none">
                    {activeDonut
                      ? `${activeDonut.percentage}%`
                      : snapshot.donut.totalFormatted}
                  </span>
                  {activeDonut && (
                    <span className="mt-1 text-[10.5px] font-semibold text-[#2ae9c9] tabular-nums">
                      {activeDonut.count.toLocaleString("en-US")}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-col justify-center gap-2.5 w-full min-w-0">
                {snapshot.donut.segments.map((seg) => (
                  <div
                    key={seg.id}
                    onMouseEnter={() => setHoveredDonutId(seg.id)}
                    onMouseLeave={() => setHoveredDonutId(null)}
                    className={`rounded-xl px-3 py-2 border transition-all cursor-default ${
                      hoveredDonutId === seg.id
                        ? "bg-white/[0.09] border-white/20"
                        : "bg-white/[0.035] border-white/[0.05] hover:bg-white/[0.06]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-3 w-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: seg.color }}
                        />
                        <span className="text-[clamp(12px,2.4cqi,13.5px)] font-medium text-white/85 truncate">
                          {seg.name}
                        </span>
                      </div>
                      <div className="flex items-baseline gap-2 shrink-0 tabular-nums">
                        <span className="text-[11px] text-white/50 hidden @[460px]:inline">
                          {seg.count.toLocaleString("en-US")}
                        </span>
                        <span className="text-[clamp(13px,2.7cqi,14.5px)] font-bold text-white">
                          {seg.percentage}%
                        </span>
                      </div>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(4, seg.percentage)}%`,
                          backgroundColor: seg.color,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Column 3: Crisp White Rail (Pastel Funnel + Top Posts) */}
        <aside className="rounded-[22px] border border-[#09232d]/[0.08] bg-white p-5 flex flex-col gap-6 text-[#09232d] shadow-[var(--exec-light-card-shadow)]">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3.5">
              <div>
                <h3 className="inline-flex items-center gap-1.5 text-[15px] font-bold text-[#09232d]">
                  {snapshot.funnel.title}
                  <InfoHint metric="platform.funnel" label={`About ${snapshot.funnel.title}`} />
                </h3>
                <p className="text-[11px] text-[#475569] mt-0.5">
                  {snapshot.funnel.subtitle}
                </p>
              </div>
              <span className="rounded-full bg-[#09232d] px-2.5 py-0.5 text-[10px] font-bold text-[#2ae9c9] shrink-0 whitespace-nowrap">
                {snapshot.meta.syncedLabel}
              </span>
            </div>

            <div className="space-y-2.5">
              {snapshot.funnel.stages.map((stage, idx) => {
                const theme = FUNNEL_THEMES[idx % FUNNEL_THEMES.length];
                return (
                  <div
                    key={stage.id}
                    className="rounded-2xl border px-3.5 py-2.5 transition-transform duration-150 hover:-translate-y-0.5"
                    style={{
                      background: theme.bg,
                      borderColor: theme.border,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-bold text-[#09232d] truncate">
                        {stage.stage}
                      </span>
                      <span
                        className="rounded-full px-2 py-0.5 text-[10.5px] font-bold tabular-nums shrink-0"
                        style={{
                          backgroundColor: theme.pillBg,
                          color: theme.accent,
                        }}
                      >
                        {stage.percentage}%
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full rounded-full bg-white/70 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${Math.max(4, Math.min(100, stage.percentage))}%`,
                          backgroundColor: theme.accent,
                        }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[10.5px]">
                      <span className="text-[#334155] truncate">{stage.note}</span>
                      <span className="font-bold text-[#09232d] tabular-nums shrink-0">
                        {stage.count.toLocaleString("en-US")}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="inline-flex items-center gap-1.5 text-[15px] font-bold text-[#09232d]">
                  {snapshot.topPosts.title}
                  <InfoHint metric="platform.posts" label={`About ${snapshot.topPosts.title}`} />
                </h3>
                <p className="text-[11px] text-[#475569]">
                  {snapshot.topPosts.subtitle}
                </p>
              </div>
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#09232d]/[0.07] text-[#0f766e] shrink-0">
                <Link2 className="w-3.5 h-3.5" />
              </span>
            </div>

            <div className="space-y-2">
              {snapshot.topPosts.items.length === 0 && (
                <p className="rounded-2xl bg-[#f4f7f8] px-3.5 py-3 text-[11.5px] text-[#64748b]">
                  No visits from {snapshot.platformName} in this period.
                </p>
              )}
              {snapshot.topPosts.items.map((post) => (
                <div
                  key={post.id}
                  className="rounded-2xl bg-[#f4f7f8] border border-[#09232d]/[0.07] px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-[12px] font-semibold text-[#09232d] truncate">
                      {post.url ? (
                        <a href={post.url} target="_blank" rel="noreferrer" className="hover:underline">
                          {post.title}
                        </a>
                      ) : (
                        post.title
                      )}
                    </p>
                    <p className="text-[10.5px] text-[#64748b] truncate mt-0.5">
                      {post.meta}
                    </p>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <span className="block text-[12px] font-bold text-[#09232d]">
                      {post.primaryMetric}
                    </span>
                    <span className="block text-[10px] font-semibold text-[#0f766e]">
                      {post.secondaryMetric}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>

      {/* Bottom Elevated White Post-Level Telemetry Table */}
      <div
        className="rounded-[22px] border border-[#09232d]/[0.08] bg-white p-5 sm:p-6 text-[#09232d] shadow-[var(--exec-light-card-shadow)]"
        data-testid="platform-telemetry-table"
      >
        <div className="mb-4">
          <h3 className="inline-flex items-center gap-1.5 text-[16px] sm:text-[17px] font-bold text-[#09232d]">
            {snapshot.table.title}
            <InfoHint metric="platform.table" label={`About ${snapshot.table.title}`} />
          </h3>
          <p className="text-[12px] text-[#475569] mt-0.5">
            {snapshot.table.subtitle}
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#09232d]/10 text-[10.5px] font-bold uppercase tracking-wider text-[#64748b]">
                {snapshot.table.columns.map((col, idx) => {
                  const defKey = columnDefinitionKey("platform", col);
                  const def = defKey ? snapshot.definitions[defKey] : undefined;
                  return (
                    <th
                      key={col}
                      className={`py-3 px-3 ${idx >= 2 ? "text-right" : ""}`}
                    >
                      <span className={`inline-flex items-center gap-1 ${idx >= 2 ? "justify-end" : ""}`}>
                        {col}
                        {def && <InfoHint id={defKey ?? col} definition={def} label={`About ${col.toLowerCase()}`} />}
                      </span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#09232d]/[0.06]">
              {snapshot.table.rows.length === 0 && (
                <tr>
                  <td colSpan={snapshot.table.columns.length} className="py-6 px-3 text-center text-[12px] text-[#64748b]">
                    No visits from {snapshot.platformName} in this period.
                  </td>
                </tr>
              )}
              {snapshot.table.rows.map((row) => {
                const rowDetail = row.detail ?? null;
                const open = rowDetail && onShowDetails ? () => onShowDetails(rowDetail) : null;
                return (
                <tr
                  key={row.id}
                  data-testid={`platform-row-${row.id}`}
                  onClick={open ?? undefined}
                  onKeyDown={open ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } } : undefined}
                  tabIndex={open ? 0 : undefined}
                  role={open ? "button" : undefined}
                  aria-label={open ? `Show details for ${row.title}` : undefined}
                  className={`transition-colors ${open ? "hover:bg-[#f4f7f8] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#0d9488]" : ""}`}
                >
                  <td className="py-3.5 px-3 font-bold text-[#09232d]">
                    {row.title}
                  </td>
                  <td className="py-3.5 px-3">
                    <span className="inline-flex items-center rounded-full bg-[#09232d]/[0.06] px-2.5 py-0.5 text-[11px] font-semibold text-[#09232d]">
                      {row.type}
                    </span>
                  </td>
                  <td className="py-3.5 px-3 text-right font-semibold text-[#09232d] tabular-nums">
                    {row.col3}
                  </td>
                  <td className="py-3.5 px-3 text-right font-semibold text-[#0f766e] tabular-nums">
                    {row.col4}
                  </td>
                  <td className="py-3.5 px-3 text-right font-semibold text-[#475569] tabular-nums">
                    {row.col5}
                  </td>
                  <td className="py-3.5 px-3 text-right font-semibold text-[#475569] tabular-nums">
                    {row.col6}
                  </td>
                  <td className="py-3.5 px-3 text-right font-semibold text-[#0d9488] tabular-nums">
                    {row.col7}
                  </td>
                  <td className="py-3.5 px-3 text-right font-semibold text-[#6d28d9] tabular-nums">
                    {row.col8}
                  </td>
                  <td className="py-3.5 px-3 text-right font-bold text-[#15803d] tabular-nums">
                    {row.col9}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {onShowDetails && snapshot.table.rows.length > 0 && (
          <p className="mt-3 text-[11.5px] text-[#64748b]">Click a row to see how its figures are worked out and the leads behind them.</p>
        )}
      </div>

      {split && snapshot.account && <PlatformAccountDetails section={snapshot.account} />}
        </>
      )}
    </div>
    </MetricDefinitionsContext.Provider>
  );
}
