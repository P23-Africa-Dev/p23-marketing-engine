"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowUpRight,
  Briefcase,
  CheckCircle2,
  ChevronRight,
  Download,
  GraduationCap,
  Mail,
  Plus,
  Sparkles,
  TrendingUp,
  Users,
} from "lucide-react";
import { useExecutiveDashboard } from "@/hooks/use-executive-dashboard";
import { useLeads } from "@/hooks/use-crm";
import { useAuthStore } from "@/store/auth";
import { getActiveCompanyContext } from "@/lib/company-context";
import { getStageMeta } from "@/lib/crm/stages";
import type {
  BusinessEngineItem,
  DashboardTimeRange,
  ExecutiveDashboardData,
  RealtimeActivityItem,
  RevenueTimeframe,
} from "@/lib/api/contracts/executive-dashboard";
import { RevenueFlowCard } from "@/components/dashboard/executive/widgets/revenue-flow-card";
import { RevenueBreakdownModal, RevenueForecastModal } from "@/components/dashboard/executive/revenue-modals";
import { Avatar } from "@/components/mobile/states";
import { useStoredUser } from "@/components/mobile/use-stored-user";
import { AddLeadSheet } from "@/components/mobile/screens/add-lead-sheet";
import { MobileNotificationButton } from "@/components/mobile/mobile-top-bar";

/* ── Shared web-dashboard styling ─────────────────────────────────────────── */
const CARD = "rounded-[20px] border border-[#477893]/20 bg-[#022228]/85 shadow-[0_6px_16px_-6px_rgba(0,0,0,0.55)] backdrop-blur-md";
const HERO_GRADIENT = "linear-gradient(135deg, #2ae9c9 0%, #6ef3b8 54%, #c4f88c 100%)";
const ENGINE_GRADIENTS: Record<BusinessEngineItem["iconType"], string> = {
  b2b: "linear-gradient(135deg, #f97316 0%, #fb7185 100%)",
  membership: "linear-gradient(135deg, #2ae9c9 0%, #6ef3b8 55%, #b8f78e 100%)",
  programmes: "linear-gradient(135deg, #8b5cf6 0%, #c974f4 55%, #6366f1 100%)",
};
const CATEGORY_STYLES: Record<RealtimeActivityItem["category"], { dot: string; pill: string }> = {
  Opportunity: { dot: "#c974f4", pill: "bg-[#c974f4]/20 text-[#e0aaff] border-[#c974f4]/30" },
  Deal: { dot: "#b8f78e", pill: "bg-[#b8f78e] text-[#022228] border-[#b8f78e]" },
  Lead: { dot: "#2ae9c9", pill: "bg-[#2ae9c9]/20 text-[#2ae9c9] border-[#2ae9c9]/30" },
  Programme: { dot: "#fbbf24", pill: "bg-amber-400/20 text-amber-200 border-amber-400/30" },
};

const RANGES: Array<{ value: DashboardTimeRange; label: string }> = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
  { value: "1y", label: "12 months" },
];

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function DeltaPill({ delta, small }: { delta: number; small?: boolean }) {
  const positive = delta >= 0;
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full font-bold tabular-nums ${small ? "px-1.5 py-0.5 text-[9.5px]" : "px-2.5 py-0.5 text-[11px]"} ${
        positive ? "bg-[#b8f78e] text-[#022228]" : "bg-[#f87171]/90 text-white"
      }`}
    >
      {positive ? `+${delta}%` : `${delta}%`}
    </span>
  );
}

function SectionHeader({ title, count, href, linkLabel = "See all" }: { title: string; count?: number; href?: string; linkLabel?: string }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2 px-0.5">
      <div className="flex items-baseline gap-1.5">
        <h2 className="text-[15px] font-semibold text-white">{title}</h2>
        {count != null ? <span className="text-[11px] font-bold tabular-nums text-white/45">{count}</span> : null}
      </div>
      {href ? (
        <Link href={href} className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-white/65">
          {linkLabel} <ChevronRight size={13} />
        </Link>
      ) : null}
    </div>
  );
}

/* ── Sections ─────────────────────────────────────────────────────────────── */

function RevenueHero({
  revenue,
  onBreakdown,
  onForecast,
}: {
  revenue: ExecutiveDashboardData["kpis"]["totalRevenue"];
  onBreakdown: () => void;
  onForecast: () => void;
}) {
  return (
    <div
      className="relative overflow-hidden rounded-[22px] p-4 text-[#022228] shadow-[0_14px_32px_-10px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.35)]"
      style={{ background: HERO_GRADIENT }}
    >
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-10 -right-8 h-32 w-32 rotate-12 rounded-[30px] bg-[#022228]/[0.07]" />
      <div className="relative flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold text-[#022228]/75">Total Revenue</p>
          <p className="mt-1 flex items-baseline gap-1">
            <span className="text-[30px] font-bold leading-none tracking-tight tabular-nums">{revenue.formatted}</span>
            <span className="text-[12px] font-bold text-[#022228]/60">{revenue.currency}</span>
          </p>
          <p className="mt-1.5 truncate text-[11px] font-medium text-[#022228]/70">
            {revenue.subtext.includes(revenue.deltaAmountFormatted) ? revenue.subtext : `${revenue.deltaAmountFormatted} ${revenue.subtext}`}
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#022228]/10 px-2 py-0.5 text-[11px] font-bold">
          <ArrowUpRight size={12} />+{revenue.deltaPercent}%
        </span>
      </div>
      <div className="relative mt-3.5 flex gap-2">
        <button type="button" onClick={onBreakdown} className="h-9 flex-1 rounded-full bg-[#022228] text-[12px] font-semibold text-white active:scale-[0.97]">
          View Breakdown
        </button>
        <button
          type="button"
          onClick={onForecast}
          className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-white/95 text-[12px] font-semibold text-[#022228] active:scale-[0.97]"
        >
          Forecast
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#022228]/10">
            <TrendingUp size={11} />
          </span>
        </button>
      </div>
    </div>
  );
}

function KpiGrid({ kpis }: { kpis: ExecutiveDashboardData["kpis"] }) {
  const tiles = [
    { label: "Qualified Leads", value: kpis.qualifiedLeads.formatted, delta: kpis.qualifiedLeads.deltaPercent, accent: "#2ae9c9" },
    { label: "Conversion Rate", value: kpis.conversionRate.formatted, delta: kpis.conversionRate.deltaPercent, accent: "#b8f78e" },
    { label: "Active Opps", value: kpis.activeOpps.formatted, delta: kpis.activeOpps.deltaPercent, accent: "#38bdf8" },
    { label: "Programmes", value: kpis.programmes.formatted, delta: kpis.programmes.deltaPercent, accent: "#c974f4" },
  ];
  return (
    <div className="grid grid-cols-2 gap-3">
      {tiles.map((t) => (
        <div key={t.label} className={`${CARD} relative overflow-hidden px-3 py-2.5`}>
          <span aria-hidden="true" className="absolute left-0 top-2.5 h-4 w-[3px] rounded-r-full opacity-80" style={{ backgroundColor: t.accent }} />
          <p className="truncate text-[11px] font-medium text-white/60">{t.label}</p>
          <div className="mt-1.5 flex items-baseline justify-between gap-1.5">
            <p className="truncate text-[19px] font-bold leading-none text-white tabular-nums">{t.value}</p>
            <DeltaPill delta={t.delta} small />
          </div>
        </div>
      ))}
    </div>
  );
}

function EngineIcon({ type }: { type: BusinessEngineItem["iconType"] }) {
  if (type === "b2b") return <Briefcase size={14} />;
  if (type === "membership") return <Users size={14} />;
  return <GraduationCap size={14} />;
}

function EnginesCarousel({ engines }: { engines: ExecutiveDashboardData["businessEngines"] }) {
  return (
    <section>
      <SectionHeader title="Business Engines" count={engines.totalCount} />
      <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1">
        {engines.items.map((item) => {
          const light = item.iconType === "membership";
          return (
            <div
              key={item.id}
              className={`w-[78%] shrink-0 snap-start rounded-[20px] p-4 shadow-[0_12px_26px_-10px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.3)] ${light ? "text-[#022228]" : "text-white"}`}
              style={{ background: ENGINE_GRADIENTS[item.iconType] }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex min-w-0 items-center gap-1.5 text-[13px] font-bold">
                  <EngineIcon type={item.iconType} />
                  <span className="truncate">{item.name}</span>
                </span>
                <span className="text-[13px] font-extrabold tabular-nums">{item.percentage}%</span>
              </div>
              <div className="mt-3 rounded-2xl border border-white/15 bg-[#022228]/35 px-3 py-2.5 text-white backdrop-blur-md">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[17px] font-bold tabular-nums">${item.revenueContributionUsd.toLocaleString()}</span>
                  <span className="text-[10px] font-semibold text-[#2ae9c9]">{item.activeDeals} active deals</span>
                </div>
                <p className="mt-0.5 line-clamp-1 text-[10px] text-white/75">{item.description}</p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function HotLeadsRow({ hotLeads }: { hotLeads: ExecutiveDashboardData["hotLeads"] }) {
  return (
    <section>
      <SectionHeader title="Hot Leads" count={hotLeads.totalCount} href="/crm/leads" linkLabel="Manage" />
      <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1">
        {hotLeads.items.map((lead) => (
          <Link
            key={lead.id}
            href={lead.leadId ? `/crm/leads/${lead.leadId}` : "/crm/leads"}
            className={`${CARD} flex w-[44%] shrink-0 snap-start flex-col gap-2 p-3`}
          >
            <div className="flex items-center justify-between">
              <span
                className="flex h-9 w-9 items-center justify-center rounded-full text-[11px] font-bold"
                style={{ backgroundColor: lead.avatarBg, color: lead.avatarText }}
              >
                {lead.initials}
              </span>
              <span className="text-[13px] font-bold tabular-nums text-[#2ae9c9]">{lead.matchScore}%</span>
            </div>
            <div className="min-w-0">
              <p className="truncate text-[12px] font-semibold text-white">{lead.company}</p>
              <p className="truncate text-[10px] text-white/50">{lead.intentLabel}</p>
            </div>
            <span className="w-fit rounded-full border border-white/10 bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold text-white/70">
              {lead.temperature}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

function LeadSourceCard({ leadSources }: { leadSources: ExecutiveDashboardData["leadSources"] }) {
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const arcs = leadSources.segments.reduce<Array<{ seg: (typeof leadSources.segments)[number]; dash: number; offset: number }>>(
    (acc, seg) => {
      const prev = acc[acc.length - 1];
      acc.push({ seg, dash: (seg.percentage / 100) * circumference, offset: prev ? prev.offset + prev.dash : 0 });
      return acc;
    },
    [],
  );
  return (
    <div className={`${CARD} p-4`}>
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-[15px] font-semibold text-white">Lead source split</h2>
          <p className="text-[11px] text-white/55">Acquisition channel share</p>
        </div>
        <span className="rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-0.5 text-[11px] font-semibold text-white/80">
          {leadSources.monthLabel}
        </span>
      </div>
      <div className="flex items-center gap-4">
        <div className="relative h-[112px] w-[112px] shrink-0">
          <svg viewBox="0 0 128 128" className="h-full w-full -rotate-90">
            <circle cx="64" cy="64" r={radius} fill="transparent" stroke="rgba(255,255,255,0.08)" strokeWidth="15" />
            {arcs.map(({ seg, dash, offset }) => (
              <circle
                key={seg.id}
                cx="64"
                cy="64"
                r={radius}
                fill="transparent"
                stroke={seg.color}
                strokeWidth="15"
                strokeDasharray={`${Math.max(2, dash - 2.5)} ${circumference}`}
                strokeDashoffset={-offset}
                strokeLinecap="round"
              />
            ))}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-[9px] font-medium text-white/55">Total</span>
            <span className="text-[16px] font-bold tabular-nums text-white">{leadSources.totalLeadsFormatted}</span>
          </div>
        </div>
        <ul className="min-w-0 flex-1 space-y-1.5">
          {leadSources.segments.map((seg) => (
            <li key={seg.id} className="flex items-center gap-2">
              <span className="h-3 w-1 shrink-0 rounded-full" style={{ backgroundColor: seg.color }} />
              <span className="min-w-0 flex-1 truncate text-[11px] text-white/70">{seg.name}</span>
              <span className="text-[12px] font-bold tabular-nums text-white">{seg.percentage}%</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function FunnelCard({ funnel }: { funnel: ExecutiveDashboardData["conversionFunnel"] }) {
  return (
    <div className={`${CARD} p-4`}>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[15px] font-semibold text-white">Conversion Funnel</h2>
        <span className="text-[11px] text-white/50">Stage progression</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {funnel.stages.map((st) => (
          <div key={st.id} className="rounded-xl border border-white/[0.06] bg-white/[0.04] px-3 py-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-white/70">{st.stage}</span>
              <span className="font-bold tabular-nums text-white">{st.percentage}%</span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full" style={{ width: `${Math.max(8, st.percentage)}%`, backgroundColor: st.color }} />
            </div>
            <p className="mt-1 text-[10px] tabular-nums text-white/50">{st.count.toLocaleString()} leads</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function ActivityCard({ activity }: { activity: ExecutiveDashboardData["realtimeActivity"] }) {
  return (
    <div className={`${CARD} p-4`}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-[15px] font-semibold text-white">Recent activity</h2>
          <span className="text-[11px] font-semibold tabular-nums text-white/45">{activity.items.length}</span>
          {activity.isLive ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#2ae9c9]/15 px-2 py-0.5 text-[10px] font-bold text-[#2ae9c9]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#2ae9c9]" />
              Live
            </span>
          ) : null}
        </div>
        <Link href="/crm/leads" className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-white/65">
          See all <ChevronRight size={13} />
        </Link>
      </div>
      <ul className="divide-y divide-white/[0.06]">
        {activity.items.map((item) => {
          const style = CATEGORY_STYLES[item.category];
          return (
            <li key={item.id} className="flex items-center gap-3 py-2.5">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: style.dot }} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] font-semibold text-white">{item.title}</p>
                <p className="truncate text-[10px] text-white/50">
                  {item.actor.includes(item.relativeTime)
                    ? item.actor.replace(/^by\s+/i, "")
                    : `${item.actor.replace(/^by\s+/i, "")} · ${item.relativeTime}`}
                </p>
              </div>
              <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-bold ${style.pill}`}>{item.category}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ── Screen ───────────────────────────────────────────────────────────────── */

export function MobileHome() {
  const user = useStoredUser();
  const storeUser = useAuthStore((s) => s.user);
  const { apiCompanyId } = getActiveCompanyContext(storeUser);
  const [range, setRange] = useState<DashboardTimeRange>("30d");
  const [revPeriod, setRevPeriod] = useState<RevenueTimeframe>("30D");
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [forecastOpen, setForecastOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [exportToast, setExportToast] = useState<string | null>(null);

  const { data, isLoading } = useExecutiveDashboard(range, revPeriod);
  const { data: recent, isLoading: recentLoading } = useLeads(
    { company_id: apiCompanyId ?? undefined, per_page: 5, page: 1 },
    "/admin",
  );

  const firstName = user?.name?.trim().split(/\s+/)[0] ?? "";
  const roleLabel = user?.access_role ?? "";

  function handleExportCsv() {
    if (!data) return;
    const filename = `p23-executive-growth-report-${range}.csv`;
    const rows = [
      ["Metric", "Value", "Delta"],
      ["Total Revenue", data.kpis.totalRevenue.formatted, `${data.kpis.totalRevenue.deltaPercent}%`],
      ["Qualified Leads", data.kpis.qualifiedLeads.formatted, `${data.kpis.qualifiedLeads.deltaPercent}%`],
      ["Conversion Rate", data.kpis.conversionRate.formatted, `${data.kpis.conversionRate.deltaPercent}%`],
      ["Active Opportunities", data.kpis.activeOpps.formatted, `${data.kpis.activeOpps.deltaPercent}%`],
      ["Programmes", data.kpis.programmes.formatted, `${data.kpis.programmes.deltaPercent}%`],
    ];
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
    try {
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
    setExportToast(`Exported ${filename}`);
    window.setTimeout(() => setExportToast(null), 3500);
  }

  return (
    <>
      <div className="flex flex-col gap-4 px-4 pt-[calc(1rem+env(safe-area-inset-top))]">
        {/* Heading + integrated notification bell */}
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] font-bold uppercase tracking-[0.16em] text-[#2ae9c9]">
              {/* Time-based text only after mount (server time zone differs from the phone's). */}
              {user ? `${greeting()}${firstName ? `, ${firstName}` : ""}` : "Welcome back"}
            </p>
            <div className="mt-0.5 flex items-center gap-2">
              <h1 className="truncate text-[26px] font-bold leading-tight tracking-tight text-white">Dashboard</h1>
              {roleLabel ? (
                <span className="shrink-0 rounded-full border border-[#2ae9c9]/35 bg-[#2ae9c9]/12 px-2 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider text-[#2ae9c9]">
                  {roleLabel}
                </span>
              ) : null}
            </div>
          </div>
          <MobileNotificationButton />
        </div>

        {/* Range — balanced full-width segmented control */}
        <div
          className="grid w-full grid-cols-4 gap-1 rounded-full border border-[#294f5d]/70 bg-[#022228]/90 p-1"
          role="tablist"
          aria-label="Dashboard timeframe"
        >
          {RANGES.map((r) => {
            const selected = range === r.value;
            return (
              <button
                key={r.value}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setRange(r.value)}
                className={`flex items-center justify-center whitespace-nowrap rounded-full px-1.5 py-2 text-[11px] font-bold transition-colors ${
                  selected
                    ? "bg-[#2ae9c9] text-[#022228] shadow-[0_4px_12px_-4px_rgba(42,233,201,0.55)]"
                    : "text-white/65 hover:text-white/85"
                }`}
              >
                {r.label}
              </button>
            );
          })}
        </div>

        {/* Actions — two equal tiles */}
        <div className="grid grid-cols-2 gap-3">
          <Link href="/email-automation?source=dashboard" className={`${CARD} flex h-[60px] items-center gap-2 px-2.5 active:scale-[0.98]`}>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#2ae9c9]/15 text-[#2ae9c9]">
              <Mail size={16} />
            </span>
            <span className="min-w-0">
              <span className="block text-[12px] font-bold leading-tight text-white">Email Automation</span>
              <span className="block truncate text-[10px] text-white/50">Sequences &amp; stats</span>
            </span>
          </Link>
          <button type="button" onClick={handleExportCsv} className={`${CARD} flex h-[60px] items-center gap-2 px-2.5 text-left active:scale-[0.98]`}>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#c974f4]/20 text-[#e0aaff]">
              <Download size={16} />
            </span>
            <span className="min-w-0">
              <span className="block text-[12px] font-bold leading-tight text-white">Export Report</span>
              <span className="block truncate text-[10px] text-white/50">Download CSV</span>
            </span>
          </button>
        </div>

        {exportToast ? (
          <div className="inline-flex items-center gap-2 self-center rounded-full border border-[#2ae9c9]/40 bg-[#022228] px-4 py-2 text-[12px] font-semibold text-[#2ae9c9] shadow-lg">
            <CheckCircle2 size={14} />
            <span className="truncate">{exportToast}</span>
          </div>
        ) : null}

        {isLoading && !data ? (
          <div className="flex animate-pulse flex-col gap-4">
            <div className="h-[150px] rounded-[22px] bg-white/10" />
            <div className="grid grid-cols-2 gap-2.5">
              <div className="h-[92px] rounded-[22px] bg-white/10" />
              <div className="h-[92px] rounded-[22px] bg-white/10" />
            </div>
          </div>
        ) : data ? (
          <>
            <RevenueHero
              revenue={data.kpis.totalRevenue}
              onBreakdown={() => setBreakdownOpen(true)}
              onForecast={() => setForecastOpen(true)}
            />

            <KpiGrid kpis={data.kpis} />

            {/* Quick actions */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setAddOpen(true)}
                className="flex h-11 items-center justify-center gap-2 rounded-2xl bg-[#2ae9c9] text-[13px] font-bold text-[#022228] shadow-[0_6px_16px_-6px_rgba(0,0,0,0.45)] transition-colors hover:bg-[#4ff0d4] active:scale-[0.98]"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#022228]/15">
                  <Plus size={13} strokeWidth={2.5} />
                </span>
                Add Lead
              </button>
              <Link
                href="/smart-leads"
                className="flex h-11 items-center justify-center gap-2 rounded-2xl border border-[#2ae9c9]/35 bg-[#0c2a32] text-[13px] font-bold text-white shadow-[0_6px_16px_-6px_rgba(0,0,0,0.45)] transition-colors hover:border-[#2ae9c9]/60 active:scale-[0.98]"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#2ae9c9]/15 text-[#2ae9c9]">
                  <Sparkles size={12} />
                </span>
                Smart Leads
              </Link>
            </div>

            <EnginesCarousel engines={data.businessEngines} />
            <HotLeadsRow hotLeads={data.hotLeads} />

            <RevenueFlowCard
              performance={data.revenuePerformance}
              revPeriod={revPeriod}
              onPeriodChange={setRevPeriod}
              onOpenBreakdown={() => setBreakdownOpen(true)}
            />

            <LeadSourceCard leadSources={data.leadSources} />
            <FunnelCard funnel={data.conversionFunnel} />
            <ActivityCard activity={data.realtimeActivity} />

            {/* Recent CRM leads (live data) */}
            <div className={`${CARD} p-4`}>
              <SectionHeader title="Recent leads" href="/crm/leads" />
              {recentLoading ? (
                <div className="h-20 animate-pulse rounded-2xl bg-white/[0.04]" />
              ) : recent?.leads.length ? (
                <ul className="divide-y divide-white/[0.06]">
                  {recent.leads.map((lead) => {
                    const stage = getStageMeta(lead.status);
                    return (
                      <li key={lead.id}>
                        <Link href={`/crm/leads/${lead.id}`} className="flex items-center gap-2.5 py-2.5">
                          <Avatar name={lead.name} size={32} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[12px] font-semibold text-white">{lead.name}</p>
                            <p className="truncate text-[10px] text-white/50">{lead.company_name || lead.email || "—"}</p>
                          </div>
                          <span
                            className="shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold"
                            style={{ backgroundColor: `${stage.color}26`, color: stage.color, borderColor: `${stage.color}4d` }}
                          >
                            {stage.shortLabel}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="rounded-2xl bg-white/[0.04] px-4 py-4 text-center text-[12px] text-white/55">
                  No leads yet.{" "}
                  <button type="button" onClick={() => setAddOpen(true)} className="font-semibold text-[#2ae9c9]">
                    Add your first lead
                  </button>
                </p>
              )}
            </div>
          </>
        ) : null}
      </div>

      {/* Web revenue modals, above the bottom nav. */}
      {data ? (
        <div className="p23-m-modal-host relative z-[100]">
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
        </div>
      ) : null}

      <AddLeadSheet open={addOpen} onClose={() => setAddOpen(false)} />
    </>
  );
}
