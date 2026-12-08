"use client";

import type { ExecutiveDashboardData } from "@/lib/api/contracts/executive-dashboard";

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
      {positive ? `+${delta}%` : `${delta}%`}
    </span>
  );
}

export function CompactKpiStack({ kpis }: CompactKpiStackProps) {
  return (
    <div className="flex flex-col gap-3.5 h-full">
      {/* Stacked Card 1: Qualified Leads */}
      <div
        data-testid="kpi-qualified-leads"
        className="flex-1 rounded-[24px] border border-[#477893]/30 bg-[#022228]/80 backdrop-blur-md p-5 flex flex-col justify-between shadow-[var(--se-raised-shadow)] hover:border-[#2ae9c9]/40 transition-colors"
      >
        <span className="text-[12px] font-medium text-white/70">
          Qualified Leads
        </span>
        <div className="mt-1 flex items-end justify-between gap-2">
          <div>
            <p className="text-[26px] font-bold text-white leading-none tabular-nums">
              {kpis.qualifiedLeads.formatted}
            </p>
            <p className="mt-1.5 text-[11px] text-white/55">
              {kpis.qualifiedLeads.subtext}
            </p>
          </div>
          <DeltaPill delta={kpis.qualifiedLeads.deltaPercent} />
        </div>
      </div>

      {/* Stacked Card 2: Conversion Rate */}
      <div
        data-testid="kpi-conversion-rate"
        className="flex-1 rounded-[24px] border border-[#477893]/30 bg-[#022228]/80 backdrop-blur-md p-5 flex flex-col justify-between shadow-[var(--se-raised-shadow)] hover:border-[#2ae9c9]/40 transition-colors"
      >
        <span className="text-[12px] font-medium text-white/70">
          Conversion Rate
        </span>
        <div className="mt-1 flex items-end justify-between gap-2">
          <div>
            <p className="text-[26px] font-bold text-white leading-none tabular-nums">
              {kpis.conversionRate.formatted}
            </p>
            <p className="mt-1.5 text-[11px] text-white/55">
              {kpis.conversionRate.subtext}
            </p>
          </div>
          <DeltaPill delta={kpis.conversionRate.deltaPercent} />
        </div>
      </div>

      {/* Compact Secondary Metric Strip: Active Opps + Programmes */}
      <div className="grid grid-cols-2 gap-3">
        <div
          data-testid="kpi-active-opps"
          className="rounded-[18px] border border-[#477893]/25 bg-[#022228]/70 px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-[var(--se-raised-shadow)]"
        >
          <div className="min-w-0">
            <p className="text-[10px] font-medium text-white/55 truncate">
              Active Opps
            </p>
            <p className="text-[15px] font-bold text-white tabular-nums leading-tight mt-0.5">
              {kpis.activeOpps.formatted}
            </p>
          </div>
          <span className="text-[10px] font-bold text-[#2ae9c9] tabular-nums">
            +{kpis.activeOpps.deltaPercent}%
          </span>
        </div>

        <div
          data-testid="kpi-programmes"
          className="rounded-[18px] border border-[#477893]/25 bg-[#022228]/70 px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-[var(--se-raised-shadow)]"
        >
          <div className="min-w-0">
            <p className="text-[10px] font-medium text-white/55 truncate">
              Programmes
            </p>
            <p className="text-[15px] font-bold text-white tabular-nums leading-tight mt-0.5">
              {kpis.programmes.formatted}
            </p>
          </div>
          <span className="text-[10px] font-bold text-[#c974f4] tabular-nums">
            +{kpis.programmes.deltaPercent}%
          </span>
        </div>
      </div>
    </div>
  );
}

