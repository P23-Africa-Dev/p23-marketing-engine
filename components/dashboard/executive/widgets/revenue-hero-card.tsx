"use client";

import { ArrowDownRight, ArrowUpRight, TrendingUp } from "lucide-react";
import { InfoHint } from "./info-hint";
import type { ExecutiveDashboardData } from "@/lib/api/contracts/executive-dashboard";

type RevenueHeroCardProps = {
  revenue: ExecutiveDashboardData["kpis"]["totalRevenue"];
  onOpenBreakdown: () => void;
  onOpenForecast: () => void;
};

export function RevenueHeroCard({
  revenue,
  onOpenBreakdown,
  onOpenForecast,
}: RevenueHeroCardProps) {
  return (
    <div
      data-testid="kpi-total-revenue"
      className="relative overflow-hidden rounded-[22px] p-6 flex flex-col justify-between min-h-[228px] text-[#022228] shadow-[0_18px_38px_-10px_rgba(9,35,45,0.34),0_6px_16px_-4px_rgba(9,35,45,0.18),inset_0_1px_0_rgba(255,255,255,0.4)]"
      style={{
        background:
          "linear-gradient(135deg, #2ae9c9 0%, #6ef3b8 54%, #c4f88c 100%)",
      }}
    >
      {/* Subtle geometric accent matching reference card */}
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
            Total Revenue
            <InfoHint metric="kpi.totalRevenue" label="About total revenue" />
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-[#022228]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#022228]">
            {revenue.deltaPercent < 0 ? <ArrowDownRight size={12} /> : <ArrowUpRight size={12} />}
            {revenue.deltaPercent > 0 ? "+" : ""}
            {revenue.deltaPercent}%
          </span>
        </div>

        <div className="mt-2.5 flex items-baseline gap-1.5">
          <span className="text-[36px] sm:text-[42px] font-bold tracking-tight leading-none tabular-nums">
            {revenue.formatted}
          </span>
          <span className="text-[14px] font-bold text-[#022228]/65">
            {revenue.currency}
          </span>
        </div>

        <p className="mt-2 text-[12px] font-medium text-[#022228]/75">
          {revenue.subtext.includes(revenue.deltaAmountFormatted)
            ? revenue.subtext
            : `${revenue.deltaAmountFormatted} ${revenue.subtext}`}
        </p>
      </div>

      <div className="relative z-10 mt-6 flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          data-testid="btn-view-breakdown"
          onClick={onOpenBreakdown}
          className="rounded-full bg-[#022228] px-5 py-2.5 text-[12px] font-semibold text-white shadow-sm hover:bg-[#07343d] transition-colors cursor-pointer"
        >
          View Breakdown
        </button>
        <button
          type="button"
          data-testid="btn-forecast"
          onClick={onOpenForecast}
          className="inline-flex items-center gap-2 rounded-full bg-white/95 px-4 py-2.5 text-[12px] font-semibold text-[#022228] shadow-sm hover:bg-white transition-colors cursor-pointer"
        >
          <span>Forecast</span>
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#022228]/10">
            <TrendingUp size={11} />
          </span>
        </button>
      </div>
    </div>
  );
}

