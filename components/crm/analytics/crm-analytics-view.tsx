"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { InfoHint } from "@/components/dashboard/executive/widgets/info-hint";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowDownRight,
  ArrowUpDown,
  ArrowUpRight,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  Flame,
  RotateCcw,
  Users,
} from "lucide-react";
import { useAuthStore } from "@/store/auth";
import { getActiveCompanyContext } from "@/lib/company-context";
import { useCrmAssignees } from "@/hooks/use-crm";
import { useCrmAnalyticsDashboard } from "@/hooks/use-crm-analytics";
import { useCrmPermissions } from "@/hooks/use-crm-permissions";
import { CRM_LEAD_STAGES } from "@/lib/crm/stages";
import { LEAD_SOURCE_GROUPS, LEAD_SOURCES } from "@/lib/crm/sources";
import type { CrmAnalyticsFilters, RepPerformanceRow } from "@/lib/api/contracts/crm-analytics";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { SearchableSelect } from "@/components/ui/searchable-select";

type PresetKey = "7d" | "30d" | "90d" | "custom";
type RepSortKey = keyof Pick<
  RepPerformanceRow,
  "rep_name" | "assigned_leads" | "completed_follow_ups" | "overdue_tasks" | "conversions" | "conversion_rate_pct" | "lost_leads"
>;

const PRESETS: Array<{ id: PresetKey; label: string }> = [
  { id: "7d", label: "7D" },
  { id: "30d", label: "30D" },
  { id: "90d", label: "90D" },
  { id: "custom", label: "Custom" },
];

const KPI_CARD_THEMES = [
  {
    style: {
      background: "linear-gradient(135deg, #2ae9c9 0%, #6ef3b8 54%, #c4f88c 100%)",
      boxShadow:
        "0 18px 38px -10px rgba(9, 35, 45, 0.32), 0 6px 16px -4px rgba(13, 148, 136, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.45)",
    },
    border: "border-white/35",
    label: "text-[#022228]/80",
    value: "text-[#022228]",
    up: "bg-[#022228] text-[#2ae9c9]",
    down: "bg-[#022228] text-rose-300",
  },
  {
    style: {
      background: "linear-gradient(145deg, #072027 0%, #09232d 58%, #103846 100%)",
      boxShadow: "0 14px 32px -10px rgba(9, 35, 45, 0.3), 0 4px 12px -2px rgba(9, 35, 45, 0.15)",
    },
    border: "border-[#477893]/35",
    label: "text-white/70",
    value: "text-white",
    up: "bg-emerald-500/20 text-emerald-300",
    down: "bg-rose-500/20 text-rose-300",
  },
  {
    style: {
      background: "linear-gradient(135deg, #f3e8ff 0%, #e4d4ff 55%, #d4bfff 100%)",
      boxShadow: "0 12px 28px -8px rgba(124, 58, 237, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.72)",
    },
    border: "border-[#7c3aed]/22",
    label: "text-[#493773]",
    value: "text-[#241b38]",
    up: "bg-[#241b38] text-[#e1f4b5]",
    down: "bg-rose-600/15 text-rose-700",
  },
  {
    style: {
      background: "linear-gradient(135deg, #fef8e1 0%, #fde79e 55%, #fcd56b 100%)",
      boxShadow: "0 12px 28px -8px rgba(217, 119, 6, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.72)",
    },
    border: "border-[#d97706]/25",
    label: "text-[#854d0e]",
    value: "text-[#462603]",
    up: "bg-[#462603] text-[#fde68a]",
    down: "bg-rose-600/15 text-rose-800",
  },
  {
    style: {
      background: "linear-gradient(135deg, #eef7ff 0%, #d5ebfe 55%, #b8defd 100%)",
      boxShadow: "0 12px 28px -8px rgba(2, 132, 199, 0.15), inset 0 1px 0 rgba(255, 255, 255, 0.72)",
    },
    border: "border-[#0284c7]/22",
    label: "text-[#0369a1]",
    value: "text-[#0b3352]",
    up: "bg-[#0b3352] text-[#bae6fd]",
    down: "bg-rose-600/15 text-rose-700",
  },
  {
    style: {
      background: "linear-gradient(135deg, #fdf2f8 0%, #fad4ea 55%, #f5b6dd 100%)",
      boxShadow: "0 12px 28px -8px rgba(192, 38, 211, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.72)",
    },
    border: "border-[#c026d3]/22",
    label: "text-[#86195a]",
    value: "text-[#501032]",
    up: "bg-[#501032] text-[#fbcfe8]",
    down: "bg-rose-700/15 text-rose-800",
  },
] as const;

const subscribeNoop = () => () => {};

export function CrmAnalyticsView() {
  const isHydrated = useSyncExternalStore(subscribeNoop, () => true, () => false);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const { apiCompanyId: companyId } = getActiveCompanyContext(user);
  const { canViewAllRepsAnalytics, currentUserId, currentUserName } = useCrmPermissions();

  const { data: assignees = [] } = useCrmAssignees(companyId ?? 1, "/admin");

  const preset = (searchParams.get("preset") as PresetKey) || "30d";
  const from = searchParams.get("from") ?? "";
  const to = searchParams.get("to") ?? "";
  const source = searchParams.get("source") ?? "all";
  const stage = searchParams.get("stage") ?? "all";
  const rawOwnerId = searchParams.get("ownerId") ?? "all";
  const effectiveOwnerId = canViewAllRepsAnalytics
    ? rawOwnerId
    : currentUserId != null
      ? String(currentUserId)
      : "all";

  const filters = useMemo<CrmAnalyticsFilters>(
    () => ({
      preset,
      from: preset === "custom" ? from || undefined : undefined,
      to: preset === "custom" ? to || undefined : undefined,
      source: source !== "all" ? source : undefined,
      stage: stage !== "all" ? stage : undefined,
      owner_id: effectiveOwnerId !== "all" ? effectiveOwnerId : undefined,
    }),
    [preset, from, to, source, stage, effectiveOwnerId],
  );

  const { data, isLoading: queryLoading, isError, refetch } = useCrmAnalyticsDashboard(filters);
  const isLoading = (!data && !isHydrated) || queryLoading;

  /** ⓘ beside a figure, with the backend's plain-English definition (CrmMetricDefinitions::analytics). */
  const hint = (key: string, label: string, className = "") => {
    const definition = data?.definitions?.[key];
    return definition ? <InfoHint id={key} definition={definition} label={`About ${label}`} className={className} /> : null;
  };

  /**
   * The CRM leads list showing exactly the leads behind a figure: the same days
   * (all pipelines) and the source / stage / rep filters chosen here, plus `patch`.
   */
  function leadsHref(patch: Record<string, string> = {}): string {
    const q = new URLSearchParams({ pipeline: "all" });
    if (data?.range) {
      q.set("from", data.range.from);
      q.set("to", data.range.to);
    }
    if (source !== "all") q.set("source", source);
    if (stage !== "all") q.set("stage", stage);
    if (effectiveOwnerId !== "all") q.set("ownerId", effectiveOwnerId);
    for (const [key, value] of Object.entries(patch)) q.set(key, value);
    return `/crm/leads?${q.toString()}`;
  }

  const [sortKey, setSortKey] = useState<RepSortKey>("conversions");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  function setParam(patch: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (!v || v === "all") next.delete(k);
      else next.set(k, v);
    }
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  function toggleSort(key: RepSortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  }

  const sortedReps = useMemo(() => {
    const list = [...(data?.rep_leaderboard ?? [])];
    list.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      const cmp =
        typeof av === "string" && typeof bv === "string"
          ? av.localeCompare(bv)
          : Number(av) - Number(bv);
      return sortDir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [data?.rep_leaderboard, sortKey, sortDir]);

  return (
    <div className="se-workspace min-h-screen p-4 md:p-6 lg:p-8">
      <div className="max-w-350 mx-auto flex flex-col gap-5">
        {/* Global Sticky Filter Bar */}
        <div className="sticky top-18 z-30 rounded-[20px] border border-[#294f5d]/60 bg-[#022228]/95 backdrop-blur-md px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-lg">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 rounded-full bg-white/5 p-1">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setParam({ preset: p.id })}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                    preset === p.id
                      ? "se-primary"
                      : "text-white/75 hover:text-white"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {preset === "custom" && (
              <div className="flex items-center gap-1.5 text-[11px] text-white">
                <Calendar size={13} className="text-[#2ae9c9]" />
                <input
                  type="date"
                  value={from}
                  onChange={(e) => setParam({ from: e.target.value })}
                  className="rounded-lg border border-[#294f5d] bg-[#041014] px-2 py-1 text-[11px] text-white"
                />
                <span className="opacity-60">to</span>
                <input
                  type="date"
                  value={to}
                  onChange={(e) => setParam({ to: e.target.value })}
                  className="rounded-lg border border-[#294f5d] bg-[#041014] px-2 py-1 text-[11px] text-white"
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[#070b16]">
            <SearchableSelect
              value={source}
              onChange={(val) => setParam({ source: val })}
              options={[
                { value: "all", label: "All Sources" },
                ...LEAD_SOURCE_GROUPS.map((g) => ({ value: g.key, label: g.label })),
                ...LEAD_SOURCES.map((s) => ({ value: s.key, label: s.label })),
              ]}
              className="rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-[12px] min-w-32"
            />
            <SearchableSelect
              value={stage}
              onChange={(val) => setParam({ stage: val })}
              options={[
                { value: "all", label: "All Stages" },
                ...CRM_LEAD_STAGES.map((s) => ({ value: s.id, label: s.label })),
              ]}
              className="rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-[12px] min-w-32"
            />
            {canViewAllRepsAnalytics ? (
              <SearchableSelect
                value={effectiveOwnerId}
                onChange={(val) => setParam({ ownerId: val })}
                options={[
                  { value: "all", label: "All Sales Reps" },
                  ...assignees.map((a) => ({ value: String(a.id), label: a.name })),
                ]}
                className="rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-[12px] min-w-36"
              />
            ) : (
              <span className="rounded-xl border border-[#294f5d] bg-[#123942] px-3 py-1.5 text-[12px] font-semibold text-white">
                Rep: {currentUserName}
              </span>
            )}
          </div>
        </div>

        {isError ? (
          <ErrorState
            variant="dark"
            title="Could not load CRM analytics"
            description="Check your connection and retry loading dashboard metrics."
            onRetry={() => void refetch()}
          />
        ) : (
          <>
            {/* Row 1 — 6 Core KPI Cards */}
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
              {(data?.kpis ?? Array.from({ length: 6 })).map((kpi, idx) => {
                const theme = KPI_CARD_THEMES[idx % KPI_CARD_THEMES.length];

                if (isLoading || !kpi) {
                  return (
                    <div
                      key={idx}
                      style={theme.style}
                      className={`rounded-[20px] border p-4 h-28 animate-pulse ${theme.border}`}
                    />
                  );
                }
                const isUp = kpi.delta_pct >= 0;
                // A card opens its leads when they are one stage (or all leads).
                const href = kpi.key === "total" ? leadsHref() : kpi.stage ? leadsHref({ stage: kpi.stage }) : null;
                const cardClass = `rounded-[20px] border p-4 flex flex-col justify-between ${theme.border} ${href ? "transition-transform hover:-translate-y-0.5 cursor-pointer" : ""}`;
                const body = (
                  <>
                    <span className={`inline-flex items-center gap-1 text-[11px] font-semibold ${theme.label}`}>
                      {kpi.label}
                      {hint(`crmAnalytics.kpi.${kpi.key}`, kpi.label)}
                    </span>
                    <div className="mt-2 flex items-end justify-between gap-2">
                      <span className={`text-[28px] font-bold leading-none tabular-nums ${theme.value}`}>
                        {kpi.count.toLocaleString()}
                      </span>
                      <span
                        className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          isUp ? theme.up : theme.down
                        }`}
                      >
                        {isUp ? <ArrowUpRight size={11} /> : <ArrowDownRight size={11} />}
                        {Math.abs(kpi.delta_pct)}%
                      </span>
                    </div>
                  </>
                );
                return href ? (
                  <Link key={kpi.key} href={href} data-testid={`crm-kpi-${kpi.key}`} aria-label={`Open the ${kpi.count} ${kpi.label.toLowerCase()} leads`} style={theme.style} className={cardClass}>
                    {body}
                  </Link>
                ) : (
                  <div key={kpi.key} data-testid={`crm-kpi-${kpi.key}`} style={theme.style} className={cardClass}>
                    {body}
                  </div>
                );
              })}
            </div>

            {/* Row 2 — Lead Conversion Funnel & Pipeline Distribution */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="se-surface bg-white rounded-[24px] p-5">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h2 className="inline-flex items-center gap-1.5 text-[15px] font-bold text-[#0B1215]">
                      Lead Conversion Funnel {hint("crmAnalytics.funnel", "the funnel")}
                    </h2>
                    <p className="text-[11px] text-gray-500">
                      Leads that reached each stage · click a bar to see them
                    </p>
                  </div>
                  <BarChart3 size={16} className="text-gray-400" />
                </div>

                {isLoading ? (
                  <div className="h-64 rounded-xl bg-gray-100 animate-pulse" />
                ) : (data?.funnel.length ?? 0) === 0 ? (
                  <EmptyState
                    icon={BarChart3}
                    title="No funnel data"
                    description="Adjust filters to view conversion progression."
                  />
                ) : (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={data?.funnel}
                        layout="vertical"
                        margin={{ top: 4, right: 24, left: 16, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false} />
                        <XAxis type="number" tick={{ fontSize: 11, fill: "#64748b" }} />
                        <YAxis
                          type="category"
                          dataKey="label"
                          width={92}
                          tick={{ fontSize: 11, fill: "#0B1215", fontWeight: 600 }}
                        />
                        <Tooltip
                          formatter={(value, _name, props) => [
                            `${value} leads (${props?.payload?.conversion_pct ?? 0}%)`,
                            "Count",
                          ]}
                        />
                        <Bar
                          dataKey="count"
                          radius={[0, 10, 10, 0]}
                          barSize={22}
                          onClick={(bar) => {
                            const stageSlug = (bar as { payload?: { stage?: string } }).payload?.stage;
                            if (stageSlug) router.push(leadsHref({ reached: stageSlug }));
                          }}
                        >
                          {data?.funnel.map((entry) => (
                            <Cell key={entry.stage} fill={entry.color} className="cursor-pointer" />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              <div className="se-surface bg-white rounded-[24px] p-5">
                <div className="mb-4">
                  <h2 className="inline-flex items-center gap-1.5 text-[15px] font-bold text-[#0B1215]">
                    Pipeline Distribution {hint("crmAnalytics.distribution", "pipeline distribution")}
                  </h2>
                  <p className="text-[11px] text-gray-500">
                    The period&apos;s leads by their current stage · click a stage to see them
                  </p>
                </div>

                {isLoading ? (
                  <div className="h-64 rounded-xl bg-gray-100 animate-pulse" />
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-[1fr_160px] items-center gap-4 h-64">
                    <div className="h-full w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={data?.pipeline_distribution}
                            dataKey="count"
                            nameKey="label"
                            innerRadius={56}
                            outerRadius={88}
                            paddingAngle={3}
                          >
                            {data?.pipeline_distribution.map((entry) => (
                              <Cell
                                key={entry.stage}
                                fill={entry.color}
                                className="cursor-pointer"
                                onClick={() => router.push(leadsHref({ stage: entry.stage }))}
                              />
                            ))}
                          </Pie>
                          <Tooltip />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="space-y-2">
                      {data?.pipeline_distribution.map((item) => (
                        <Link
                          key={item.stage}
                          href={leadsHref({ stage: item.stage })}
                          data-testid={`crm-stage-${item.stage}`}
                          className="flex items-center justify-between rounded-lg px-1.5 py-0.5 text-[12px] hover:bg-gray-50"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: item.color }}
                            />
                            <span className="truncate text-gray-600">{item.label}</span>
                          </div>
                          <span className="font-bold text-[#0B1215]">{item.count}</span>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Row 3 — Lead Source Breakdown & Automation ROI */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="se-surface bg-white rounded-[24px] p-5">
                <div className="mb-4">
                  <h2 className="inline-flex items-center gap-1.5 text-[15px] font-bold text-[#0B1215]">
                    Lead Source Breakdown {hint("crmAnalytics.sources", "lead sources")}
                  </h2>
                  <p className="text-[11px] text-gray-500">
                    Lead volume vs. conversions per source · click a bar to see the leads
                  </p>
                </div>

                {isLoading ? (
                  <div className="h-64 rounded-xl bg-gray-100 animate-pulse" />
                ) : (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={data?.source_breakdown}
                        margin={{ top: 8, right: 16, left: 0, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                        <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#475569" }} />
                        <YAxis tick={{ fontSize: 11, fill: "#64748b" }} />
                        <Tooltip />
                        <Bar
                          dataKey="volume"
                          name="Total Volume"
                          fill="#022228"
                          radius={[8, 8, 0, 0]}
                          className="cursor-pointer"
                          onClick={(bar) => {
                            const key = (bar as { payload?: { source?: string } }).payload?.source;
                            if (key) router.push(leadsHref({ source: key }));
                          }}
                        />
                        <Bar dataKey="converted" name="Converted" fill="#2ae9c9" radius={[8, 8, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              <div className="se-surface bg-white rounded-[24px] p-5 flex flex-col justify-between">
                <div className="mb-4">
                  <h2 className="text-[15px] font-bold text-[#0B1215]">
                    Automation &amp; Follow-Up Impact
                  </h2>
                  <p className="text-[11px] text-gray-500">
                    Operational velocity driven by reminders, hot alerts, and recovery
                  </p>
                </div>

                {isLoading || !data ? (
                  <div className="h-64 rounded-xl bg-gray-100 animate-pulse" />
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div className="rounded-2xl border border-gray-100 bg-gray-50 p-3.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-500">Reminders Generated {hint("crmAnalytics.automation.reminders", "reminders generated")}</span>
                      <p className="mt-1 text-[22px] font-bold text-[#0B1215]">
                        {data.automation_roi.reminders_generated}
                      </p>
                      <p className="text-[10px] text-gray-400">
                        {data.automation_roi.reminders_completed} done · {data.automation_roi.reminders_overdue} overdue
                      </p>
                    </div>
                    <div className="rounded-2xl border border-emerald-100 bg-emerald-50/50 p-3.5">
                      <span className="text-[11px] font-semibold text-emerald-800 flex items-center gap-1">
                        <CheckCircle2 size={12} /> Completion Rate {hint("crmAnalytics.automation.completion", "completion rate")}
                      </span>
                      <p className="mt-1 text-[22px] font-bold text-emerald-700">
                        {data.automation_roi.completion_rate_pct}%
                      </p>
                      <p className="text-[10px] text-emerald-700/70">
                        {data.automation_roi.reminders_pending} pending
                      </p>
                    </div>
                    <div className="rounded-2xl border border-orange-100 bg-orange-50/50 p-3.5">
                      <span className="text-[11px] font-semibold text-orange-800 flex items-center gap-1">
                        <Flame size={12} /> Hot Leads {hint("crmAnalytics.automation.hot", "hot leads")}
                      </span>
                      <p className="mt-1 text-[22px] font-bold text-orange-700">
                        {data.automation_roi.hot_leads_identified}
                      </p>
                      <p className="text-[10px] text-orange-700/70">High-intent flagged</p>
                    </div>
                    <div className="rounded-2xl border border-amber-100 bg-amber-50/50 p-3.5">
                      <span className="text-[11px] font-semibold text-amber-800 flex items-center gap-1">
                        <Clock size={12} /> Inactive Alerts {hint("crmAnalytics.automation.inactive", "inactive alerts")}
                      </span>
                      <p className="mt-1 text-[22px] font-bold text-amber-700">
                        {data.automation_roi.inactive_alerts_triggered}
                      </p>
                      <p className="text-[10px] text-amber-700/70">Open leads gone quiet</p>
                    </div>
                    <div className="exec-dark-card-shadow col-span-2 rounded-2xl border border-[#2ae9c9]/40 bg-[#022228] p-3.5 text-white">
                      <span className="text-[11px] font-semibold text-[#2ae9c9] flex items-center gap-1">
                        <RotateCcw size={12} /> Lost Leads Recovered {hint("crmAnalytics.automation.recovered", "lost leads recovered")}
                      </span>
                      <p className="mt-1 text-[22px] font-bold">
                        {data.automation_roi.lost_leads_recovered}
                      </p>
                      <p className="text-[10px] text-white/70">
                        Re-engaged through the 30–60 day recovery queue
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Row 4 — Sales Representative Performance Table */}
            <div className="se-surface bg-white rounded-[24px] p-5 overflow-hidden">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-[15px] font-bold text-[#0B1215]">
                    Sales Representative Performance {hint("crmAnalytics.reps", "rep performance")}
                  </h2>
                  <p className="text-[11px] text-gray-500">
                    Click a column header to sort · click a rep to see their leads
                  </p>
                </div>
                <Users size={16} className="text-gray-400" />
              </div>

              {isLoading ? (
                <div className="space-y-2">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-12 rounded-xl bg-gray-100 animate-pulse" />
                  ))}
                </div>
              ) : sortedReps.length === 0 ? (
                <EmptyState
                  icon={Users}
                  title="No rep metrics available"
                  description="Assign leads to team members to track rep performance."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-gray-100 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                        {(
                          [
                            ["rep_name", "Rep Name"],
                            ["assigned_leads", "Assigned Leads"],
                            ["completed_follow_ups", "Completed Follow-Ups"],
                            ["overdue_tasks", "Overdue Tasks"],
                            ["conversions", "Conversions (# / %)"],
                            ["lost_leads", "Lost Leads"],
                          ] as Array<[RepSortKey, string]>
                        ).map(([key, label]) => (
                          <th key={key} className="py-3 px-3">
                            <button
                              type="button"
                              onClick={() => toggleSort(key)}
                              className="inline-flex items-center gap-1 hover:text-[#0B1215] cursor-pointer"
                            >
                              {label}
                              <ArrowUpDown size={11} />
                            </button>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 text-[13px]">
                      {sortedReps.map((rep) => (
                        <tr
                          key={rep.rep_id}
                          data-testid={`crm-rep-${rep.rep_id}`}
                          role="link"
                          tabIndex={0}
                          aria-label={`Open ${rep.rep_name}'s leads`}
                          onClick={() => router.push(leadsHref({ ownerId: String(rep.rep_id) }))}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") router.push(leadsHref({ ownerId: String(rep.rep_id) }));
                          }}
                          className="hover:bg-gray-50/70 cursor-pointer"
                        >
                          <td className="py-3 px-3 font-semibold text-[#0B1215]">{rep.rep_name}</td>
                          <td className="py-3 px-3 text-gray-600">{rep.assigned_leads}</td>
                          <td className="py-3 px-3 text-emerald-700 font-medium">
                            {rep.completed_follow_ups}
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                rep.overdue_tasks > 0
                                  ? "bg-red-50 text-red-600"
                                  : "bg-gray-100 text-gray-500"
                              }`}
                            >
                              {rep.overdue_tasks}
                            </span>
                          </td>
                          <td className="py-3 px-3 font-semibold text-[#0B1215]">
                            {rep.conversions}{" "}
                            <span className="text-[11px] font-medium text-emerald-600">
                              ({rep.conversion_rate_pct}%)
                            </span>
                          </td>
                          <td className="py-3 px-3 text-gray-500">{rep.lost_leads}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
