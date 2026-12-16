"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { useDashboardActivity } from "@/hooks/use-executive-dashboard";
import type { DashboardTimeRange, RealtimeActivityItem } from "@/lib/api/contracts/executive-dashboard";
import { MetricDefinitionsContext } from "@/lib/dashboard/metric-definitions";
import { ActivityRow, CategoryPill } from "./widgets/recent-activity-strip";
import { InfoHint } from "./widgets/info-hint";

const RANGE_OPTIONS: { value: DashboardTimeRange; label: string }[] = [
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "1y", label: "Last 12 months" },
];

const CATEGORIES: (RealtimeActivityItem["category"] | null)[] = [null, "Lead", "Opportunity", "Deal", "Programme"];

/**
 * Everything behind the dashboard's Recent Activity card ("See all"), in the
 * same card style: filter by period and category, 25 per page.
 */
export function ActivityFeedView() {
  const [range, setRange] = useState<DashboardTimeRange>("30d");
  // ?range= from the dashboard's "See all" (read after mount to keep hydration stable).
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("range") as DashboardTimeRange | null;
    if (fromUrl && RANGE_OPTIONS.some((o) => o.value === fromUrl)) setRange(fromUrl);
  }, []);
  const [category, setCategory] = useState<RealtimeActivityItem["category"] | null>(null);
  const [page, setPage] = useState(1);
  const { data, isLoading, error, refetch, isFetching } = useDashboardActivity(range, category, page);

  return (
    <div
      data-testid="dashboard-activity-page"
      className="se-workspace exec-dashboard-canvas relative min-h-[calc(100vh-76px)] overflow-x-clip px-4 sm:px-6 lg:px-10 pt-5 pb-12"
    >
      <div aria-hidden="true" className="exec-dashboard-hero-band pointer-events-none absolute inset-x-0 top-0 h-[200px] z-0" />

      <div className="relative z-10 mx-auto max-w-[1100px] flex flex-col gap-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <Link href="/dashboard" className="flex w-fit items-center gap-1.5 text-[12px] font-semibold text-[#2ae9c9] hover:underline">
              <ArrowLeft size={13} /> Executive dashboard
            </Link>
            <h1 className="mt-2 flex items-center gap-2 text-[28px] font-bold tracking-tight text-white">
              All activity
              <MetricDefinitionsContext.Provider value={data?.definition ? { activity: data.definition } : {}}>
                <InfoHint metric="activity" label="About activity" className="text-white" />
              </MetricDefinitionsContext.Provider>
            </h1>
            <p className="text-[13px] text-white/70">{data?.period.label ?? "Loading…"}</p>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.1] px-3.5 py-1.5 text-[12px] font-medium text-white">
            <Calendar size={13.5} className="text-[#2ae9c9]" />
            <select
              aria-label="Activity timeframe"
              value={range}
              onChange={(e) => {
                setRange(e.target.value as DashboardTimeRange);
                setPage(1);
              }}
              className="bg-transparent text-white outline-none cursor-pointer pr-1"
            >
              {RANGE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value} className="bg-[#09232d] text-white">
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="rounded-[22px] border border-[#294f5d]/35 bg-[#09232d] p-5 shadow-[var(--exec-dark-card-shadow)]">
          <div role="tablist" aria-label="Activity type" className="flex flex-wrap items-center gap-2 mb-4">
            {CATEGORIES.map((c) => {
              const selected = c === category;
              return (
                <button
                  key={c ?? "all"}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => {
                    setCategory(c);
                    setPage(1);
                  }}
                  className={`rounded-full px-3 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                    selected ? "bg-[#2ae9c9] text-[#09232d]" : "bg-white/[0.07] text-white/70 hover:text-white"
                  }`}
                >
                  {c ?? "All"}
                </button>
              );
            })}
            {data && (
              <span className="ml-auto text-[11px] font-semibold text-white/50 tabular-nums">
                {data.pagination.total.toLocaleString()} {data.pagination.total === 1 ? "event" : "events"}
              </span>
            )}
          </div>

          {error && (
            <div role="alert" className="mb-3 flex items-center gap-2 rounded-2xl border border-[#f87171]/40 px-4 py-2.5 text-[12px] text-white">
              <AlertCircle size={14} className="text-[#f87171]" />
              <span>{error.message}</span>
              <button type="button" onClick={() => refetch()} className="ml-auto text-[#2ae9c9] hover:underline cursor-pointer">
                {isFetching ? "Retrying…" : "Retry"}
              </button>
            </div>
          )}

          <div className="space-y-2" aria-busy={isFetching}>
            {isLoading && !data
              ? Array.from({ length: 6 }, (_, i) => <div key={i} className="h-[44px] rounded-2xl bg-white/[0.05] animate-pulse" />)
              : data?.items.map((item) => (
                  <ActivityRow key={item.id} href={item.href}>
                    <span className="text-[13px] font-semibold text-white truncate">{item.title}</span>
                    <CategoryPill category={item.category} />
                    <span className="text-[12px] text-white/60 truncate">by {item.actor}</span>
                    <span
                      className="text-[11px] text-white/45 sm:text-right tabular-nums"
                      title={item.happenedAt ? new Date(item.happenedAt).toLocaleString() : undefined}
                    >
                      {item.relativeTime}
                    </span>
                  </ActivityRow>
                ))}
            {data && data.items.length === 0 && (
              <p className="rounded-2xl bg-white/[0.04] border border-white/[0.05] px-4 py-6 text-center text-[13px] text-white/55">
                Nothing {category ? `in ${category}` : ""} happened in this period.
              </p>
            )}
          </div>

          {data && data.pagination.lastPage > 1 && (
            <div className="mt-4 flex items-center justify-end gap-2 text-[12px] text-white/70">
              <button
                type="button"
                aria-label="Previous page"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.07] disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft size={14} />
              </button>
              <span className="tabular-nums">
                Page {data.pagination.page} of {data.pagination.lastPage}
              </span>
              <button
                type="button"
                aria-label="Next page"
                onClick={() => setPage((p) => Math.min(data.pagination.lastPage, p + 1))}
                disabled={page >= data.pagination.lastPage}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.07] disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
