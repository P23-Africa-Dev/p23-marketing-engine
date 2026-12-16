"use client";

import type { ExecutiveDashboardData } from "@/lib/api/contracts/executive-dashboard";
import { InfoHint } from "./info-hint";

type CompactKpiStackProps = {
  kpis: ExecutiveDashboardData["kpis"];
};

function DeltaPill({ delta }: { delta: number }) {
  const positive = delta >= 0;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums shrink-0 ${
        positive
          ? "bg-[#b8f78e] text-[#022228]"
          : "bg-[#f87171]/90 text-white"
      }`}
    >
      {delta > 0 ? `+${delta}%` : `${delta}%`}
    </span>
  );
}

export function CompactKpiStack({ kpis }: CompactKpiStackProps) {
  return (
    <div className="flex flex-col gap-2.5">
      {/* Horizontal Dark Bar 1: Qualified Leads */}
      <div
        data-testid="kpi-qualified-leads"
        className="rounded-[14px] border border-[#294f5d]/40 bg-[#09232d] px-5 py-3.5 flex items-center justify-between gap-4 shadow-[var(--exec-dark-card-shadow)] hover:border-[#2ae9c9]/40 transition-colors"
      >
        <div className="min-w-0 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-white/65">
            Qualified Leads
            <InfoHint metric="kpi.qualifiedLeads" label="About qualified leads" />
          </span>
          <p className="text-[22px] font-bold text-white leading-none tabular-nums">
            {kpis.qualifiedLeads.formatted}
          </p>
          <span className="text-[11px] text-white/45 truncate">
            {kpis.qualifiedLeads.subtext}
          </span>
        </div>
        <DeltaPill delta={kpis.qualifiedLeads.deltaPercent} />
      </div>

      {/* Horizontal Dark Bar 2: Conversion Rate */}
      <div
        data-testid="kpi-conversion-rate"
        className="rounded-[14px] border border-[#294f5d]/40 bg-[#09232d] px-5 py-3 flex items-center justify-between gap-4 shadow-[var(--exec-dark-card-shadow)] hover:border-[#2ae9c9]/40 transition-colors"
      >
        <div className="min-w-0 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-white/65">
            Conversion Rate
            <InfoHint metric="kpi.conversionRate" label="About conversion rate" />
          </span>
          <p className="text-[22px] font-bold text-white leading-none tabular-nums">
            {kpis.conversionRate.formatted}
          </p>
          <span className="text-[11px] text-white/45 truncate">
            {kpis.conversionRate.subtext}
          </span>
        </div>
        <DeltaPill delta={kpis.conversionRate.deltaPercent} />
      </div>
    </div>
  );
}

