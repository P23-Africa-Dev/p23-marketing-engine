"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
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
  Activity,
  ArrowUpRight,
  Briefcase,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Globe,
  GraduationCap,
  LayoutGrid,
  Link2,
  MousePointerClick,
  Share2,
  Sparkles,
  TrendingUp,
  Users,
  Zap,
} from "lucide-react";
import type {
  AnalyticsChannel,
  AnalyticsDateRange,
  AnalyticsDetailRef,
  ChannelAnalyticsSnapshot,
} from "@/lib/api/contracts/channel-analytics";
import { AnalyticsDetailsDrawer } from "./analytics-details-drawer";
import { columnDefinitionKey } from "@/lib/analytics/column-definitions";
import type { SocialPlatformSlug } from "@/lib/api/contracts/social-platform-analytics";
import {
  downloadAnalyticsReport,
  useChannelAnalytics,
  useRefreshAnalytics,
} from "@/hooks/use-channel-analytics";
import { InfoHint } from "@/components/dashboard/executive/widgets/info-hint";
import { getPaginationPages } from "@/components/ui/prospect-pagination";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { MetricDefinitionsContext, type MetricKey } from "@/lib/dashboard/metric-definitions";
import { ChartSkeleton } from "./analytics-skeleton";
import { AnalyticsStatus, DeltaPill } from "./analytics-bits";
import { SocialPlatformView } from "./social-platform-view";
import { WebsiteSectionHeader } from "./platform-account-section";
import "./analytics.css";

type AnalyticsSection = "overview" | SocialPlatformSlug;

const DATE_RANGES = ["7d", "30d", "90d", "1y", "all"] as const satisfies readonly AnalyticsDateRange[];

const SUBNAV_SECTIONS: Array<{ key: AnalyticsSection; label: string }> = [
  { key: "overview", label: "Overview" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "x", label: "X (Twitter)" },
  { key: "instagram", label: "Instagram" },
  { key: "youtube", label: "YouTube" },
  { key: "tiktok", label: "TikTok" },
  { key: "facebook", label: "Facebook" },
];

/**
 * The platform tab a social table row ("sr-<platform>-<tag>") or bar
 * ("pl-<platform>") belongs to; null for platforms without their own tab
 * (Threads, WhatsApp, Pinterest, Reddit, other).
 */
export function platformTabForId(id: string): SocialPlatformSlug | null {
  const key = /^(?:sr|pl)-([a-z0-9]+)/.exec(id)?.[1];
  const section = SUBNAV_SECTIONS.find((s) => s.key !== "overview" && s.key === key);
  return section ? (section.key as SocialPlatformSlug) : null;
}

const REPORT_TABLE_PAGE_SIZES = [10, 25, 50] as const;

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

function GroupBrandIcon({ group }: { group: string }) {
  switch (group) {
    case "LinkedIn":
      return (
        <span
          aria-hidden="true"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#0A66C2] text-white shadow-xs"
        >
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current">
            <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
          </svg>
        </span>
      );
    case "X (Twitter)":
      return (
        <span
          aria-hidden="true"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#09090B] text-white shadow-xs"
        >
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current">
            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
          </svg>
        </span>
      );
    case "Instagram":
      return (
        <span
          aria-hidden="true"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-white shadow-xs"
          style={{
            background:
              "linear-gradient(135deg, #f09433 0%, #e6683c 25%, #dc2743 50%, #cc2366 75%, #bc1888 100%)",
          }}
        >
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current">
            <path d="M7.8 2h8.4C19.4 2 22 4.6 22 7.8v8.4a5.8 5.8 0 0 1-5.8 5.8H7.8C4.6 22 2 19.4 2 16.2V7.8A5.8 5.8 0 0 1 7.8 2m-.2 2A3.6 3.6 0 0 0 4 7.6v8.8C4 18.39 5.61 20 7.6 20h8.8a3.6 3.6 0 0 0 3.6-3.6V7.6C20 5.61 18.39 4 16.4 4H7.6m9.65 1.5a1.25 1.25 0 0 1 1.25 1.25A1.25 1.25 0 0 1 17.25 8 1.25 1.25 0 0 1 16 6.75a1.25 1.25 0 0 1 1.25-1.25M12 7a5 5 0 0 1 5 5 5 5 0 0 1-5 5 5 5 0 0 1-5-5 5 5 0 0 1 5-5m0 2a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3z" />
          </svg>
        </span>
      );
    case "YouTube":
      return (
        <span
          aria-hidden="true"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#FF0000] text-white shadow-xs"
        >
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current">
            <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
          </svg>
        </span>
      );
    case "TikTok":
      return (
        <span
          aria-hidden="true"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#09090B] text-white shadow-xs"
        >
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current">
            <path
              fill="#25F4EE"
              d="M16.6 5.82s.51.5 0 0A4.28 4.28 0 0 1 15.54 3h-3.09v12.4a2.59 2.59 0 0 1-2.59 2.5c-1.42 0-2.6-1.16-2.6-2.6 0-1.72 1.66-3.01 3.37-2.48V9.66c-3.45-.46-6.47 2.22-6.47 5.64 0 3.33 2.76 5.7 5.69 5.7 3.14 0 5.69-2.55 5.69-5.7V9.01a7.35 7.35 0 0 0 4.3 1.38V7.3s-1.88.09-3.24-1.48z"
            />
          </svg>
        </span>
      );
    case "Facebook":
      return (
        <span
          aria-hidden="true"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#1877F2] text-white shadow-xs"
        >
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current">
            <path d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.326-.043-1.557-.14-2.857-.14C11.928 2 10 3.657 10 6.7v2.8H7v4h3V22h4v-8.5z" />
          </svg>
        </span>
      );
    case "B2B Market Entry":
      return (
        <span
          aria-hidden="true"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#fff1ed] text-[#ea580c] border border-[#fed7aa]"
        >
          <Briefcase className="h-3.5 w-3.5" />
        </span>
      );
    case "Membership":
      return (
        <span
          aria-hidden="true"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#ecfdf5] text-[#0d9488] border border-[#a7f3d0]"
        >
          <Users className="h-3.5 w-3.5" />
        </span>
      );
    case "Paid Programmes":
      return (
        <span
          aria-hidden="true"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#f5f3ff] text-[#7c3aed] border border-[#ddd6fe]"
        >
          <GraduationCap className="h-3.5 w-3.5" />
        </span>
      );
    default:
      return (
        <span
          aria-hidden="true"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#f1f5f9] text-[#475569]"
        >
          <Globe className="h-3.5 w-3.5" />
        </span>
      );
  }
}

export function AnalyticsView() {
  const [mounted, setMounted] = useState(false);
  const [activeSection, setActiveSection] = useState<AnalyticsSection>("overview");
  const [channel, setChannel] = useState<AnalyticsChannel>("website");
  const [dateRange, setDateRange] = useState<AnalyticsDateRange>("1y");
  const [barMetricMode, setBarMetricMode] = useState<"primary" | "rate">(
    "primary"
  );
  const [groupFilter, setGroupFilter] = useState<string>("All Engines");
  const [tablePage, setTablePage] = useState(1);
  const [tablePageSize, setTablePageSize] = useState<number>(10);
  const [hoveredDonutId, setHoveredDonutId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  /** The table row / bar whose details panel is open. */
  const [detail, setDetail] = useState<AnalyticsDetailRef | null>(null);

  // Restore the channel, platform tab and range from the address, so a reload
  // (or a shared link) opens the same view: /analytics?channel=social&tab=linkedin&range=30d
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const c = q.get("channel");
    const t = q.get("tab");
    const r = q.get("range");
    if (c === "social") {
      setChannel("social");
      setGroupFilter("All Platforms");
      const section = SUBNAV_SECTIONS.find((s) => s.key === t);
      if (section) setActiveSection(section.key);
    }
    if (r && (DATE_RANGES as readonly string[]).includes(r)) setDateRange(r as AnalyticsDateRange);
    setMounted(true);
  }, []);

  // Keep the address in step with what is on screen (replace, so Back still leaves the page).
  useEffect(() => {
    if (!mounted) return;
    const url = new URL(window.location.href);
    for (const key of ["channel", "tab", "range"]) url.searchParams.delete(key);
    url.searchParams.set("channel", channel);
    if (channel === "social" && activeSection !== "overview") url.searchParams.set("tab", activeSection);
    url.searchParams.set("range", dateRange);
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);
  }, [mounted, channel, activeSection, dateRange]);

  const showingPlatform = channel === "social" && activeSection !== "overview";
  const query = useChannelAnalytics(channel, dateRange, !showingPlatform);
  const { refresh, refreshing } = useRefreshAnalytics();
  const snapshot: ChannelAnalyticsSnapshot | undefined =
    query.data && query.data.channel === channel ? query.data : undefined;
  // Hint keys per card: the same card describes a different figure on each tab.
  const hint = (website: MetricKey, social: MetricKey): MetricKey =>
    channel === "website" ? website : social;

  function openPlatform(tab: SocialPlatformSlug) {
    setDetail(null);
    setActiveSection(tab);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /**
   * Where a chart bar leads: a Social bar opens that platform's own tab; a
   * Website bar (a landing page) opens its details panel. Null = nowhere specific.
   */
  function drillDownFor(id: string, barDetail?: AnalyticsDetailRef | null): (() => void) | null {
    if (channel === "social") {
      const tab = platformTabForId(id);
      return tab ? () => openPlatform(tab) : null;
    }
    return barDetail ? () => setDetail(barDetail) : null;
  }

  // Reset group filter, active social sub-section & donut hover cleanly when switching channels
  function handleSwitchChannel(next: AnalyticsChannel) {
    setChannel(next);
    if (next === "website") {
      setActiveSection("overview");
    }
    setBarMetricMode("primary");
    setHoveredDonutId(null);
    setGroupFilter(next === "website" ? "All Engines" : "All Platforms");
    setTablePage(1);
  }

  const filteredRows = useMemo(() => {
    if (!snapshot) return [];
    const allLabel = snapshot.reportTable.filterAllLabel;
    return snapshot.reportTable.rows.filter(
      (row) => groupFilter === allLabel || row.group === groupFilter
    );
  }, [snapshot, groupFilter]);

  const totalTablePages = Math.max(1, Math.ceil(filteredRows.length / tablePageSize));
  const safeTablePage = Math.min(tablePage, totalTablePages);
  const paginatedRows = useMemo(() => {
    const start = (safeTablePage - 1) * tablePageSize;
    return filteredRows.slice(start, start + tablePageSize);
  }, [filteredRows, safeTablePage, tablePageSize]);
  const tableRangeStart = filteredRows.length === 0 ? 0 : (safeTablePage - 1) * tablePageSize + 1;
  const tableRangeEnd = Math.min(safeTablePage * tablePageSize, filteredRows.length);
  const tablePageNumbers = getPaginationPages(safeTablePage, totalTablePages);

  function showToast(msg: string) {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3400);
  }

  async function handleRefresh() {
    try {
      const data = await refresh<ChannelAnalyticsSnapshot>(channel, dateRange);
      showToast(`Refreshed · ${data.meta.syncedLabel.toLowerCase()}`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Couldn't refresh analytics.");
    }
  }

  async function handleExportReport() {
    if (exporting) return;
    setExporting(true);
    try {
      const filename = await downloadAnalyticsReport(channel, dateRange);
      showToast(`Exported ${filename}`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Couldn't export the report.");
    } finally {
      setExporting(false);
    }
  }

  // SVG Donut math for fluid @container donut
  const donutRadius = 50;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const donutSegmentsWithOffsets = (snapshot?.donut.segments ?? []).reduce<
    Array<{
      segment: ChannelAnalyticsSnapshot["donut"]["segments"][number];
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

  const activeDonutSegment = hoveredDonutId
    ? snapshot?.donut.segments.find((s) => s.id === hoveredDonutId) ?? null
    : null;

  return (
    <MetricDefinitionsContext.Provider value={snapshot?.definitions ?? {}}>
    <div
      className="flex flex-col min-h-[calc(100vh-76px)]"
      data-testid="analytics-workspace"
    >
      {/* Legacy-style Sub-Navigation Dock: Only shown when on Social media channel */}
      {channel === "social" && (
        <nav aria-label="Social media platforms" className="an-subnav" data-testid="analytics-social-subnav">
          <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-10">
            {/* Mobile Section Select */}
            <div className="an-subnav-select-wrap">
              <LayoutGrid size={15} className="text-[#2ae9c9] shrink-0" aria-hidden />
              <SearchableSelect
                aria-label="Social media platform"
                variant="enterprise"
                className="an-subnav-select flex-1 min-w-0"
                value={activeSection}
                onChange={(val) => setActiveSection(val as AnalyticsSection)}
                options={SUBNAV_SECTIONS.map((sec) => ({
                  value: sec.key,
                  label: sec.label,
                }))}
              />
            </div>

            {/* Desktop Pill Dock */}
            <div className="an-subnav-dock" role="tablist" aria-label="Social media platform views">
              {SUBNAV_SECTIONS.map((sec) => {
                const isSelected = activeSection === sec.key;
                return (
                  <button
                    key={sec.key}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    data-testid={`analytics-subnav-${sec.key}`}
                    onClick={() => setActiveSection(sec.key)}
                    className="an-subnav-btn"
                  >
                    {sec.key === "overview" ? (
                      <LayoutGrid size={14} strokeWidth={isSelected ? 2.2 : 1.75} className="shrink-0" />
                    ) : (
                      <GroupBrandIcon group={sec.label} />
                    )}
                    <span>{sec.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </nav>
      )}

      <div className="se-workspace exec-dashboard-canvas relative flex-1 overflow-x-clip px-4 sm:px-6 lg:px-10 pt-5 pb-12">
        {/* Top dark hero band matching Executive Dashboard split canvas (#09232d top / #f8f8f8 bottom) */}
        <div
          aria-hidden="true"
          className="exec-dashboard-hero-band pointer-events-none absolute inset-x-0 top-0 h-[296px] sm:h-[276px] xl:h-[258px] z-0"
        />

        <div
          className="an-page relative z-10 mx-auto max-w-[1360px] flex flex-col gap-5"
          data-testid="analytics-view"
        >
          {/* Toast Notification */}
          {toastMessage && (
            <div
              role="status"
              data-testid="analytics-toast"
              className="fixed bottom-6 right-6 z-[80] flex items-center gap-2.5 px-4 py-3 rounded-full shadow-2xl text-xs font-semibold bg-[#09232d] text-white border border-[#2ae9c9]/40"
            >
              <CheckCircle2 className="w-4 h-4 text-[#2ae9c9] shrink-0" />
              <span>{toastMessage}</span>
            </div>
          )}

          <AnalyticsDetailsDrawer
            detail={detail}
            range={dateRange}
            onClose={() => setDetail(null)}
            onOpenPlatform={(platform) => (platform === activeSection ? setDetail(null) : openPlatform(platform))}
          />

          {channel === "social" && activeSection !== "overview" ? (
            <SocialPlatformView
              platform={activeSection}
              dateRange={dateRange}
              mounted={mounted}
              onDateRangeChange={setDateRange}
              onSwitchToWebsite={() => handleSwitchChannel("website")}
              onToast={showToast}
              onShowDetails={setDetail}
            />
          ) : (
            <>

        {/* Action Pills Bar (in dark hero band); on the split Social tab it also labels the website figures */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-2.5">
          {channel === "social" && snapshot?.meta.layout === "split" && (
            <div className="sm:mr-auto">
              <WebsiteSectionHeader />
            </div>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2.5 w-full sm:w-auto">
            {/* Pill 1: Channel Anchor Buttons (Website | Social media) */}
            <div
              role="tablist"
              aria-label="Analytics channel"
              className="an-toggle-group inline-flex items-center rounded-full border border-white/15 bg-white/[0.08] backdrop-blur-sm p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={channel === "website"}
                className={`an-toggle-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[12px] font-semibold transition-all cursor-pointer ${
                  channel === "website"
                    ? "is-active bg-[#2ae9c9] text-[#09232d] shadow-xs"
                    : "text-white/75 hover:text-white"
                }`}
                onClick={() => handleSwitchChannel("website")}
                data-testid="toggle-website-channel"
              >
                <Globe className="w-3.5 h-3.5 shrink-0" />
                <span>Website</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={channel === "social"}
                className={`an-toggle-btn inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[12px] font-semibold transition-all cursor-pointer ${
                  channel === "social"
                    ? "is-active bg-[#2ae9c9] text-[#09232d] shadow-xs"
                    : "text-white/75 hover:text-white"
                }`}
                onClick={() => handleSwitchChannel("social")}
                data-testid="toggle-social-channel"
              >
                <Share2 className="w-3.5 h-3.5 shrink-0" />
                <span>Social media</span>
              </button>
            </div>

            {/* Pill 2: Date Range Select */}
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.1] backdrop-blur-sm px-3.5 py-1.5 text-[12px] font-medium text-white hover:border-[#2ae9c9]/50 transition-colors">
              <Calendar className="w-3.5 h-3.5 text-[#2ae9c9] shrink-0" />
              <SearchableSelect
                aria-label="Date range selector"
                variant="enterprise"
                className="bg-transparent text-white outline-none cursor-pointer pr-1"
                value={dateRange}
                onChange={(val) => {
                  setDateRange(val as AnalyticsDateRange);
                  setTablePage(1);
                }}
                options={[
                  { value: "7d", label: "Last 7 Days" },
                  { value: "30d", label: "Last 30 Days" },
                  { value: "90d", label: "Last 90 Days" },
                  { value: "1y", label: "Last 12 Months" },
                  { value: "all", label: "All Time" },
                ]}
              />
            </div>

            {/* Pill 3: Export Report */}
            <button
              type="button"
              onClick={handleExportReport}
              disabled={exporting || !snapshot}
              data-testid="export-analytics-report-btn"
              className="se-primary inline-flex items-center justify-center gap-2 px-4 py-1.5 text-[12px] font-bold cursor-pointer whitespace-nowrap disabled:opacity-60 disabled:cursor-wait"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>{exporting ? "Exporting…" : "Export Report"}</span>
            </button>
          </div>
        </div>

        {!snapshot ? (
          <AnalyticsStatus
            error={query.isError ? query.error.message : null}
            onRetry={() => void query.refetch()}
          />
        ) : (
          <>

        {/* Primary 3-Column Bento Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(300px,0.84fr)_minmax(0,1.22fr)_minmax(345px,0.98fr)] gap-5 items-start">
          {/* Column 1 (Left): Channel Heading in dark band + Tall Bar Chart on light canvas */}
          <div className="flex flex-col gap-5 min-w-0">
            <div className="flex flex-col justify-center px-1 pt-1 pb-3 xl:min-h-[184px] xl:pt-3 xl:pb-6">
              <p
                data-testid="analytics-eyebrow"
                className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#2ae9c9] mb-1.5"
              >
                {snapshot.eyebrow}
              </p>
              <h1 className="text-[26px] sm:text-[30px] font-bold tracking-tight text-white leading-[1.14]">
                {snapshot.title}
              </h1>
              <p className="mt-2 text-[13.5px] font-normal text-white/75 leading-relaxed">
                {snapshot.subtitle}
              </p>
            </div>

            {/* Dark Bar Chart Card (hugs chart content cleanly without dead bottom space) */}
            <div
              className="rounded-[22px] border border-[#294f5d]/35 bg-[#09232d] p-5 flex flex-col gap-4 shadow-[var(--exec-dark-card-shadow)]"
              data-testid="chart-channel-performance"
            >
              <div className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="inline-flex items-center gap-1.5 text-[16px] font-semibold text-white leading-tight">
                      {snapshot.barChart.title}
                      <InfoHint metric={hint("website.landingPages", "social.platforms")} label={`About ${snapshot.barChart.title}`} />
                    </h3>
                    <p className="text-[11.5px] text-white/55 mt-0.5">
                      Comparing{" "}
                      {barMetricMode === "primary"
                        ? snapshot.barChart.primaryMetricLabel
                        : snapshot.barChart.secondaryMetricLabel}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      document
                        .querySelector('[data-testid="channel-analytics-report-table"]')
                        ?.scrollIntoView({ behavior: "smooth", block: "start" })
                    }
                    aria-label="Inspect channel breakdown"
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#09232d] hover:bg-[#2ae9c9] transition-colors cursor-pointer shrink-0"
                  >
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                </div>

                {/* In-card Volume vs Efficiency Metric Toggle */}
                <div className="inline-flex w-fit items-center rounded-full bg-white/[0.07] border border-white/10 p-0.5">
                  <button
                    type="button"
                    data-testid="bar-mode-primary"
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
                    data-testid="bar-mode-rate"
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
                                  Stated budget:{" "}
                                  <strong>{row.revenueFormatted}</strong> (
                                  {row.conversions.toLocaleString("en-US")}{" "}
                                  {row.conversions === 1 ? "lead" : "leads"})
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
                        onClick={(bar) => {
                          // Use the bar's own datum: Recharts' index skips bars it did not draw (zero values).
                          const datum = bar as { id?: string; payload?: { id?: string } };
                          const id = datum.payload?.id ?? datum.id;
                          const item = snapshot.barChart.items.find((b) => b.id === id);
                          if (item) drillDownFor(item.id, item.detail)?.();
                        }}
                      >
                        {snapshot.barChart.items.map((entry) => (
                          <Cell
                            key={entry.id}
                            fill={entry.color}
                            className={drillDownFor(entry.id, entry.detail) ? "cursor-pointer" : undefined}
                          />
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

          {/* Column 2 (Middle): Mint Hero Card + 2 Dark KPI Bars + Container-Responsive Donut */}
          <div className="flex flex-col gap-4 min-w-0">
            {/* Hero KPI Card (overlapping dark/light boundary) */}
            <div
              data-testid="kpi-channel-hero"
              className="exec-hero-card-shadow relative overflow-hidden rounded-[22px] p-6 flex flex-col justify-between min-h-[228px] text-[#022228]"
              style={{
                background:
                  "linear-gradient(135deg, #2ae9c9 0%, #6ef3b8 54%, #c4f88c 100%)",
              }}
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-10 -bottom-10 h-44 w-44 rounded-[36px] rotate-12 bg-[#022228]/[0.07]"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-6 top-6 h-24 w-24 rounded-full bg-white/25 blur-2xl"
              />

              <div className="relative z-10">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold tracking-tight text-[#022228]/80">
                    {channel === "website" ? (
                      <Globe className="w-4 h-4 text-[#022228]" />
                    ) : (
                      <Share2 className="w-4 h-4 text-[#022228]" />
                    )}
                    {snapshot.hero.label}
                    <InfoHint metric={hint("website.hero", "social.hero")} label={`About ${snapshot.hero.label}`} />
                  </span>
                  <DeltaPill delta={snapshot.hero.deltaPct} tone="hero" />
                </div>

                <div className="mt-2.5 flex flex-wrap items-baseline gap-2">
                  <strong className="text-[36px] sm:text-[40px] font-bold tracking-tight leading-none tabular-nums">
                    {snapshot.hero.primaryFormatted}
                  </strong>
                  <span className="text-[14px] font-bold text-[#022228]/70 tabular-nums">
                    ({snapshot.hero.secondaryBadge})
                  </span>
                </div>

                <p className="mt-2 text-[12px] font-medium text-[#022228]/75">
                  {snapshot.hero.subtext}
                </p>
              </div>

              <div className="relative z-10 mt-5 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleRefresh}
                  disabled={refreshing}
                  data-testid="analytics-refresh-btn"
                  className="inline-flex items-center gap-2 rounded-full bg-[#022228] px-4 py-2.5 text-[12px] font-semibold text-white shadow-sm hover:bg-[#07343d] transition-colors cursor-pointer disabled:cursor-wait disabled:opacity-80"
                >
                  <Activity className={`w-3.5 h-3.5 text-[#2ae9c9] ${refreshing ? "animate-pulse" : ""}`} />
                  <span>{refreshing ? "Refreshing…" : snapshot.hero.simulateLabel}</span>
                </button>
                <Link
                  href={snapshot.hero.secondaryCtaHref}
                  data-testid="analytics-secondary-cta-btn"
                  className="inline-flex items-center gap-2 rounded-full bg-white/95 px-4 py-2.5 text-[12px] font-semibold text-[#022228] shadow-sm hover:bg-white transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#0f766e]" />
                  <span>{snapshot.hero.secondaryCtaLabel}</span>
                </Link>
              </div>
            </div>

            {/* 2 Stacked Horizontal Dark KPI Bars */}
            <div className="flex flex-col gap-2.5">
              {/* Bar 1: Attributed Pipeline */}
              <div
                data-testid="kpi-channel-pipeline"
                className="rounded-[14px] border border-[#294f5d]/40 bg-[#09232d] px-5 py-3.5 flex items-center justify-between gap-4 shadow-[var(--exec-dark-card-shadow)] hover:border-[#2ae9c9]/40 transition-colors"
              >
                <div className="min-w-0 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-white/65">
                    <Zap className="w-3.5 h-3.5 text-[#b8f78e] shrink-0" />
                    {snapshot.bar1.label}
                    <InfoHint metric={hint("website.pipeline", "social.pipeline")} label={`About ${snapshot.bar1.label}`} />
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

              {/* Bar 2: Efficiency + Engagement Split */}
              <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-white/10 rounded-[14px] border border-[#294f5d]/40 bg-[#09232d] shadow-[var(--exec-dark-card-shadow)] overflow-hidden">
                <div
                  data-testid="kpi-channel-efficiency"
                  className="px-4 py-3 flex items-center justify-between gap-2 hover:bg-white/[0.03] transition-colors"
                >
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white/65">
                      <TrendingUp className="w-3.5 h-3.5 text-[#b8f78e] shrink-0" />
                      {snapshot.bar2Left.label}
                      <InfoHint metric={hint("website.cvr", "social.engagementRate")} label={`About ${snapshot.bar2Left.label}`} />
                    </span>
                    <div className="mt-1 flex items-baseline gap-1.5">
                      <strong className="text-[19px] font-bold text-white leading-none tabular-nums">
                        {snapshot.bar2Left.valueFormatted}
                      </strong>
                      <span className="text-[11px] font-medium text-white/55 tabular-nums truncate">
                        ({snapshot.bar2Left.subValue})
                      </span>
                    </div>
                  </div>
                  <DeltaPill delta={snapshot.bar2Left.deltaPct} />
                </div>

                <div
                  data-testid="kpi-channel-engagement"
                  className="px-4 py-3 flex items-center justify-between gap-2 hover:bg-white/[0.03] transition-colors"
                >
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white/65">
                      <MousePointerClick className="w-3.5 h-3.5 text-[#2ae9c9] shrink-0" />
                      {snapshot.bar2Right.label}
                      <InfoHint metric={hint("website.engaged", "social.engagedVisits")} label={`About ${snapshot.bar2Right.label}`} />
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
            </div>

            {/* Container-Responsive Donut Breakdown Card (matches SourceSplitDonutCard) */}
            <div
              className="@container rounded-[22px] border border-[#294f5d]/35 bg-[#09232d] p-5 sm:p-6 flex flex-col justify-between shadow-[var(--exec-dark-card-shadow)]"
              data-testid="chart-channel-mix"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="inline-flex items-center gap-1.5 text-[16px] sm:text-[17px] font-semibold text-white leading-tight">
                    {snapshot.donut.title}
                    <InfoHint metric={hint("website.sources", "social.mix")} label={`About ${snapshot.donut.title}`} />
                  </h3>
                  <p className="text-[12px] text-white/55 mt-0.5">
                    {snapshot.donut.subtitle}
                  </p>
                </div>
                <span className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-[11px] font-semibold text-white/80 shrink-0 uppercase">
                  {dateRange}
                </span>
              </div>

              <div className="mt-5 flex-1 grid grid-cols-1 @[400px]:grid-cols-[minmax(160px,42%)_1fr] items-center gap-5 @[480px]:gap-7">
                {/* Fluid SVG Donut */}
                <div className="relative mx-auto w-[clamp(160px,38cqi,224px)] aspect-square shrink-0">
                  <svg viewBox="0 0 128 128" className="h-full w-full -rotate-90">
                    <circle
                      cx="64"
                      cy="64"
                      r={donutRadius}
                      fill="transparent"
                      stroke="rgba(255,255,255,0.08)"
                      strokeWidth="15"
                    />
                    {donutSegmentsWithOffsets.map(
                      ({ segment, dashLength, offset }) => {
                        const isDimmed =
                          hoveredDonutId !== null &&
                          hoveredDonutId !== segment.id;
                        return (
                          <circle
                            key={segment.id}
                            cx="64"
                            cy="64"
                            r={donutRadius}
                            fill="transparent"
                            stroke={segment.color}
                            strokeWidth={
                              hoveredDonutId === segment.id ? "17" : "15"
                            }
                            strokeDasharray={`${Math.max(
                              2,
                              dashLength - 2.5
                            )} ${donutCircumference}`}
                            strokeDashoffset={-offset}
                            strokeLinecap="round"
                            onMouseEnter={() => setHoveredDonutId(segment.id)}
                            onMouseLeave={() => setHoveredDonutId(null)}
                            className="cursor-pointer transition-all duration-200"
                            style={{ opacity: isDimmed ? 0.35 : 1 }}
                          />
                        );
                      }
                    )}
                  </svg>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-3">
                    <span className="text-[clamp(10px,2.2cqi,12px)] font-medium text-white/60 truncate max-w-full">
                      {activeDonutSegment
                        ? activeDonutSegment.name
                        : snapshot.donut.centerLabel}
                    </span>
                    <span className="mt-0.5 text-[clamp(22px,5cqi,28px)] font-bold text-white tabular-nums leading-none">
                      {activeDonutSegment
                        ? `${activeDonutSegment.percentage}%`
                        : snapshot.donut.totalFormatted}
                    </span>
                    {activeDonutSegment && (
                      <span className="mt-1 text-[10.5px] font-semibold text-[#2ae9c9] tabular-nums">
                        {activeDonutSegment.highlightMetric}
                      </span>
                    )}
                  </div>
                </div>

                {/* Full-Width Channel / Format Rows */}
                <div className="flex flex-col justify-center gap-2.5 w-full min-w-0">
                  {snapshot.donut.segments.map((seg) => {
                    const isActive = hoveredDonutId === seg.id;
                    return (
                      <div
                        key={seg.id}
                        onMouseEnter={() => setHoveredDonutId(seg.id)}
                        onMouseLeave={() => setHoveredDonutId(null)}
                        className={`rounded-xl px-3 py-2 border transition-all cursor-default ${
                          isActive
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
                            <span className="text-[11px] text-[#2ae9c9]/80 hidden @[460px]:inline">
                              {seg.highlightMetric}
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
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Column 3 (Right): Crisp White Rail (overlapping dark/light band) */}
          <aside className="rounded-[22px] border border-[#09232d]/[0.08] bg-white p-5 flex flex-col gap-6 text-[#09232d] shadow-[var(--exec-light-card-shadow)]">
            {/* Top: 5-Stage Channel Conversion Funnel */}
            <div data-testid="channel-conversion-funnel">
              <div className="flex items-center justify-between gap-2 mb-3.5">
                <div>
                  <h3 className="inline-flex items-center gap-1.5 text-[15px] font-bold text-[#09232d]">
                    {snapshot.funnel.title}
                    <InfoHint metric={hint("website.funnel", "social.funnel")} label={`About ${snapshot.funnel.title}`} />
                  </h3>
                  <p className="text-[11px] text-[#475569] mt-0.5">
                    {snapshot.funnel.subtitle}
                  </p>
                </div>
                <span
                  data-testid="analytics-synced-pill"
                  title={snapshot.meta.lastSyncedAt ? `Website data last pulled ${new Date(snapshot.meta.lastSyncedAt).toLocaleString("en-GB")}` : undefined}
                  className="rounded-full bg-[#09232d] px-2.5 py-0.5 text-[10px] font-bold text-[#2ae9c9] shrink-0 whitespace-nowrap"
                >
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
                        <span className="text-[#334155] truncate">
                          {stage.note}
                        </span>
                        <span className="font-bold text-[#09232d] tabular-nums shrink-0">
                          {stage.count.toLocaleString("en-US")}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bottom: Tracked CTAs / Social Campaigns */}
            <div
              data-testid="analytics-tracked-assets-card"
              className="flex flex-col flex-1"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="inline-flex items-center gap-1.5 text-[15px] font-bold text-[#09232d]">
                    {snapshot.trackedAssets.title}
                    <InfoHint metric={hint("website.ctas", "social.campaigns")} label={`About ${snapshot.trackedAssets.title}`} />
                  </h3>
                  <p className="text-[11px] text-[#475569]">
                    {snapshot.trackedAssets.subtitle}
                  </p>
                </div>
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#09232d]/[0.07] text-[#0f766e] shrink-0">
                  <Link2 className="w-3.5 h-3.5" />
                </span>
              </div>

              <div className="space-y-2 overflow-y-auto pr-0.5">
                {snapshot.trackedAssets.items.length === 0 && (
                  <p className="rounded-2xl bg-[#f4f7f8] px-3.5 py-3 text-[11.5px] text-[#64748b]">
                    Nothing recorded in this period.
                  </p>
                )}
                {snapshot.trackedAssets.items.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-2xl bg-[#f4f7f8] border border-[#09232d]/[0.07] px-3.5 py-2.5 hover:bg-[#e8f1f3] hover:border-[#0d9488]/35 transition-all flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Link2 className="w-3.5 h-3.5 text-[#0f766e] shrink-0" />
                        <span className="text-[12px] font-semibold text-[#09232d] truncate">
                          {item.label}
                        </span>
                      </div>
                      <p className="text-[10.5px] text-[#64748b] truncate mt-0.5">
                        {item.target}
                      </p>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <span className="block text-[12px] font-bold text-[#09232d]">
                        {item.clicks.toLocaleString("en-US")} {item.primaryLabel}
                      </span>
                      <span className="block text-[10px] font-semibold text-[#0f766e]">
                        {item.secondaryCount.toLocaleString("en-US")}{" "}
                        {item.secondaryLabel}
                        {item.ctrPct !== null && ` · ${item.ctrPct}% ${item.rateLabel}`}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>

        {/* Full-Width Below-the-Fold Elevated White Card: Granular Channel Report Table */}
        <div
          className="rounded-[22px] border border-[#09232d]/[0.08] bg-white p-5 sm:p-6 text-[#09232d] shadow-[var(--exec-light-card-shadow)]"
          data-testid="channel-analytics-report-table"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="inline-flex items-center gap-1.5 text-[16px] sm:text-[17px] font-bold text-[#09232d]">
                {snapshot.reportTable.title}
                <InfoHint metric={hint("website.table", "social.table")} label={`About ${snapshot.reportTable.title}`} />
              </h3>
              <p className="text-[12px] text-[#475569] mt-0.5">
                {snapshot.reportTable.subtitle}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <SearchableSelect
                aria-label={snapshot.reportTable.filterLabel}
                value={groupFilter}
                onChange={(val) => {
                  setGroupFilter(val);
                  setTablePage(1);
                }}
                options={snapshot.reportTable.filterOptions.map((opt) => ({
                  value: opt,
                  label: opt,
                }))}
                className="rounded-full border border-[#09232d]/15 bg-[#f8fafb] px-4 py-2 text-[12px] font-semibold text-[#09232d] outline-none cursor-pointer hover:border-[#0d9488]/50 focus:border-[#0d9488] transition-colors"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#09232d]/10 text-[10.5px] font-bold uppercase tracking-wider text-[#64748b]">
                  {snapshot.reportTable.columns.map((col, idx) => {
                    const defKey = columnDefinitionKey(channel, col);
                    const def = defKey ? snapshot.definitions[defKey] : undefined;
                    return (
                      <th
                        key={col}
                        className={`py-3 px-3 ${idx >= 3 ? "text-right" : ""}`}
                      >
                        <span className={`inline-flex items-center gap-1 ${idx >= 3 ? "justify-end" : ""}`}>
                          {col}
                          {def && <InfoHint id={defKey ?? col} definition={def} label={`About ${col.toLowerCase()}`} />}
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#09232d]/[0.06]">
                {filteredRows.length === 0 && (
                  <tr>
                    <td colSpan={snapshot.reportTable.columns.length} className="py-6 px-3 text-center text-[12px] text-[#64748b]">
                      No visits in this period{groupFilter !== snapshot.reportTable.filterAllLabel ? ` for ${groupFilter}` : ""}.
                    </td>
                  </tr>
                )}
                {paginatedRows.map((row) => {
                  const rowDetail = row.detail ?? null;
                  const open = rowDetail ? () => setDetail(rowDetail) : null;
                  return (
                  <tr
                    key={row.id}
                    data-testid={`report-row-${row.id}`}
                    onClick={open ?? undefined}
                    onKeyDown={open ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } } : undefined}
                    tabIndex={open ? 0 : undefined}
                    role={open ? "button" : undefined}
                    aria-label={open ? `Show details for ${row.name}${channel === "social" ? ` (${row.group})` : ""}` : undefined}
                    className={`transition-colors ${open ? "hover:bg-[#f4f7f8] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#0d9488]" : ""}`}
                  >
                    <td className="py-3.5 px-3 text-[#09232d]">
                      <span className="block font-bold">{row.name}</span>
                      {row.nameDetail && <span className="block text-[11px] font-medium text-[#64748b]">{row.nameDetail}</span>}
                    </td>
                    <td className="py-3.5 px-3 text-[#09232d] font-medium">
                      <div className="inline-flex items-center gap-2.5">
                        <GroupBrandIcon group={row.group} />
                        <span>{row.group}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-3">
                      <span className="inline-flex items-center rounded-full bg-[#09232d]/[0.06] px-2.5 py-0.5 text-[11px] font-semibold text-[#09232d]">
                        {row.tag}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 text-right font-semibold text-[#09232d] tabular-nums">
                      {row.volume.toLocaleString("en-US")}
                    </td>
                    <td className="py-3.5 px-3 text-right text-[#0f766e] font-semibold tabular-nums">
                      {row.metricA}
                    </td>
                    <td className="py-3.5 px-3 text-right font-semibold text-[#475569] tabular-nums">
                      {row.metricB}
                    </td>
                    <td className="py-3.5 px-3 text-right font-semibold text-[#0d9488] tabular-nums">
                      {channel === "website" && snapshot.meta.ctaTracking === false ? "—" : row.clicks.toLocaleString("en-US")}
                    </td>
                    {snapshot.reportTable.columns.length >= 10 && (
                      <td className="py-3.5 px-3 text-right font-semibold text-[#09232d] tabular-nums">
                        {row.leads.toLocaleString("en-US")}
                      </td>
                    )}
                    <td className="py-3.5 px-3 text-right font-semibold text-[#6d28d9] tabular-nums">
                      {row.ratePct}%
                    </td>
                    <td className="py-3.5 px-3 text-right font-bold text-[#15803d] tabular-nums">
                      {row.revenueFormatted}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="mt-3 text-[11.5px] text-[#64748b]">
            Click a row to see how its figures are worked out and the leads behind them.
            {(snapshot.meta.unmatchedLeads ?? 0) > 0 && (
              <span data-testid="unmatched-leads-note">
                {" "}{snapshot.meta.unmatchedLeads!.toLocaleString("en-US")} website{" "}
                {snapshot.meta.unmatchedLeads === 1 ? "lead" : "leads"} in this period could not be matched to a visit and{" "}
                {snapshot.meta.unmatchedLeads === 1 ? "is" : "are"} not counted on any row.
              </span>
            )}
          </p>

          {filteredRows.length > 0 && (
            <div
              className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 mt-2 border-t border-[#09232d]/[0.08] text-xs text-[#64748b]"
              data-testid="channel-analytics-table-pagination"
            >
              <div className="flex items-center gap-3">
                <span className="tabular-nums">
                  Showing{" "}
                  <strong className="font-semibold text-[#09232d]">
                    {tableRangeStart.toLocaleString("en-US")}–{tableRangeEnd.toLocaleString("en-US")}
                  </strong>{" "}
                  of{" "}
                  <strong className="font-semibold text-[#09232d]">
                    {filteredRows.length.toLocaleString("en-US")}
                  </strong>
                </span>

                <SearchableSelect
                  aria-label="Rows per page"
                  value={String(tablePageSize)}
                  onChange={(val) => {
                    setTablePageSize(Number(val));
                    setTablePage(1);
                  }}
                  options={REPORT_TABLE_PAGE_SIZES.map((size) => ({
                    value: String(size),
                    label: `${size} / page`,
                  }))}
                  className="rounded-full border border-[#09232d]/15 bg-[#f8fafb] px-3 py-1 text-[11px] font-semibold text-[#09232d] outline-none cursor-pointer hover:border-[#0d9488]/50 focus:border-[#0d9488] transition-colors"
                />
              </div>

              {totalTablePages > 1 && (
                <nav
                  aria-label="Report table pagination"
                  className="flex items-center gap-1"
                >
                  <button
                    type="button"
                    aria-label="Previous page"
                    disabled={safeTablePage <= 1}
                    onClick={() => setTablePage((p) => Math.max(1, p - 1))}
                    className="w-7 h-7 rounded-full flex items-center justify-center text-[#64748b] hover:bg-[#f4f7f8] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>

                  {tablePageNumbers.map((pageNum, index) =>
                    typeof pageNum === "number" ? (
                      <button
                        key={pageNum}
                        type="button"
                        aria-label={`Page ${pageNum}`}
                        aria-current={safeTablePage === pageNum ? "page" : undefined}
                        onClick={() => setTablePage(pageNum)}
                        className={`min-w-7 h-7 px-2 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                          safeTablePage === pageNum
                            ? "bg-[#09232d] text-white"
                            : "text-[#475569] hover:bg-[#f4f7f8]"
                        }`}
                      >
                        {pageNum}
                      </button>
                    ) : (
                      <span
                        key={`ellipsis-${index}`}
                        aria-hidden="true"
                        className="px-1 text-[#94a3b8]"
                      >
                        …
                      </span>
                    )
                  )}

                  <button
                    type="button"
                    aria-label="Next page"
                    disabled={safeTablePage >= totalTablePages}
                    onClick={() => setTablePage((p) => Math.min(totalTablePages, p + 1))}
                    className="w-7 h-7 rounded-full flex items-center justify-center text-[#64748b] hover:bg-[#f4f7f8] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </nav>
              )}
            </div>
          )}
        </div>
          </>
        )}
            </>
          )}
        </div>
      </div>
    </div>
    </MetricDefinitionsContext.Provider>
  );
}
