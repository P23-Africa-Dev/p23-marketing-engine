"use client";

import Link from "next/link";
import { AlertCircle, ArrowLeft, Flame } from "lucide-react";
import { useExecutiveDashboard } from "@/hooks/use-executive-dashboard";
import { MetricDefinitionsContext } from "@/lib/dashboard/metric-definitions";
import { InfoHint } from "./widgets/info-hint";

const TEMPERATURE_TONE: Record<string, string> = {
  Hot: "bg-orange-500/15 text-orange-300",
  Warm: "bg-amber-400/15 text-amber-200",
  Moderate: "bg-sky-400/15 text-sky-200",
  Cold: "bg-white/10 text-white/60",
};

/**
 * "See all" behind the dashboard's Hot Leads card: the same ranked list the
 * card scrolls through (same request, so the two always agree).
 */
export function HotLeadsView() {
  // Hot leads do not depend on the period; this shares the dashboard's default request.
  const { data, isLoading, error, refetch, isFetching } = useExecutiveDashboard("30d", "30D");
  const hot = data?.hotLeads;

  return (
    <div
      data-testid="dashboard-hot-leads-page"
      className="se-workspace exec-dashboard-canvas relative min-h-[calc(100vh-76px)] overflow-x-clip px-4 sm:px-6 lg:px-10 pt-5 pb-12"
    >
      <div aria-hidden="true" className="exec-dashboard-hero-band pointer-events-none absolute inset-x-0 top-0 h-[200px] z-0" />

      <div className="relative z-10 mx-auto max-w-[1100px] flex flex-col gap-5">
        <div>
          <Link href="/dashboard" className="flex w-fit items-center gap-1.5 text-[12px] font-semibold text-[#2ae9c9] hover:underline">
            <ArrowLeft size={13} /> Executive dashboard
          </Link>
          <h1 className="mt-2 flex items-center gap-2 text-[28px] font-bold tracking-tight text-white">
            Hot leads
            {hot && (
              <span className="text-[15px] font-semibold text-white/55 tabular-nums">{hot.totalCount.toLocaleString()}</span>
            )}
            <MetricDefinitionsContext.Provider value={data?.definitions ?? {}}>
              <InfoHint metric="hotLeads" label="About hot leads" className="text-white" />
            </MetricDefinitionsContext.Provider>
          </h1>
          <p className="text-[13px] text-white/70">Open leads ranked by intent, highest first.</p>
        </div>

        <div className="rounded-[22px] border border-[#294f5d]/35 bg-[#09232d] p-5 shadow-[var(--exec-dark-card-shadow)]">
          {error && (
            <div role="alert" className="mb-3 flex items-center gap-2 rounded-2xl border border-[#f87171]/40 px-4 py-2.5 text-[12px] text-white">
              <AlertCircle size={14} className="text-[#f87171]" />
              <span>{error.message}</span>
              <button type="button" onClick={() => refetch()} className="ml-auto text-[#2ae9c9] hover:underline cursor-pointer">
                {isFetching ? "Retrying…" : "Retry"}
              </button>
            </div>
          )}

          <div className="grid gap-2.5 sm:grid-cols-2">
            {isLoading && !data
              ? Array.from({ length: 6 }, (_, i) => <div key={i} className="h-[62px] rounded-2xl bg-white/[0.05] animate-pulse" />)
              : hot?.items.map((lead, i) => (
                  <Link
                    key={lead.id}
                    href={lead.leadId ? `/crm/leads?leadId=${lead.leadId}` : "/crm"}
                    className="flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.04] px-3.5 py-3 hover:bg-white/[0.08] transition-colors min-w-0"
                  >
                    <span className="w-5 shrink-0 text-right text-[11px] font-bold text-white/35 tabular-nums">{i + 1}</span>
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
                      style={{ backgroundColor: lead.avatarBg, color: lead.avatarText }}
                    >
                      {lead.initials}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold text-white">{lead.company}</p>
                      <p className="truncate text-[11px] text-white/55">{lead.intentLabel}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-[13px] font-bold text-[#2ae9c9] tabular-nums">{lead.matchScore}%</p>
                      <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${TEMPERATURE_TONE[lead.temperature] ?? TEMPERATURE_TONE.Cold}`}>
                        {lead.temperature}
                      </span>
                    </div>
                  </Link>
                ))}
          </div>

          {hot && hot.items.length === 0 && (
            <p className="rounded-2xl bg-white/[0.04] px-4 py-6 text-center text-[13px] text-white/55">
              <Flame size={14} className="inline mr-1 -mt-0.5" /> No hot leads right now.
            </p>
          )}
          {hot && hot.totalCount > hot.items.length && (
            <p className="mt-3 text-[11px] text-white/45">
              Showing the top {hot.items.length} of {hot.totalCount.toLocaleString()}.{" "}
              <Link href="/crm?hot=1" className="text-[#2ae9c9] hover:underline">Open the CRM board</Link> to work the rest.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
