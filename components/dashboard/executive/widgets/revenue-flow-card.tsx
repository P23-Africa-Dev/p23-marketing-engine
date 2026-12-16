"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { InfoHint } from "./info-hint";
import type {
  ExecutiveDashboardData,
  RevenueBarPoint,
  RevenueTimeframe,
} from "@/lib/api/contracts/executive-dashboard";

const REV_PERIODS: RevenueTimeframe[] = ["7D", "30D", "90D", "1Y"];

type RevenueFlowCardProps = {
  performance: ExecutiveDashboardData["revenuePerformance"];
  revPeriod: RevenueTimeframe;
  onPeriodChange: (period: RevenueTimeframe) => void;
  onOpenBreakdown: () => void;
};

export function RevenueFlowCard({
  performance,
  revPeriod,
  onPeriodChange,
  onOpenBreakdown,
}: RevenueFlowCardProps) {
  const rawBars = useMemo(
    () => performance.barsByPeriod[revPeriod] ?? [],
    [performance.barsByPeriod, revPeriod],
  );

  // Sample cleanly down to at most 7 wide rounded columns for the signature visual rhythm
  const bars = useMemo<RevenueBarPoint[]>(() => {
    if (rawBars.length <= 7) return rawBars;
    const step = (rawBars.length - 1) / 6;
    const picked: RevenueBarPoint[] = [];
    for (let i = 0; i < 7; i++) {
      picked.push(rawBars[Math.round(i * step)]);
    }
    return picked;
  }, [rawBars]);

  const defaultActiveIdx = useMemo(() => {
    const hl = bars.findIndex((b) => b.isHighlighted);
    return hl >= 0 ? hl : Math.max(0, bars.length - 1);
  }, [bars]);

  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const activeIdx =
    hoveredIdx !== null && hoveredIdx < bars.length ? hoveredIdx : defaultActiveIdx;
  const activeBar = bars[activeIdx];
  const maxVal = Math.max(1, ...bars.map((b) => b.value));

  return (
    <div
      data-testid="card-revenue-performance"
      className="flex-1 rounded-[22px] border border-[#294f5d]/35 bg-[#09232d] p-5 flex flex-col justify-between shadow-[var(--exec-dark-card-shadow)] min-h-[420px]"
    >
      {/* Header */}
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="inline-flex items-center gap-1.5 text-[16px] font-semibold text-white">
              Revenue Flow
              <InfoHint metric="revenueFlow" label="About revenue flow" />
            </h2>
            <p className="text-[11px] text-white/55 mt-0.5">{performance.subtext}</p>
          </div>

          <button
            type="button"
            onClick={onOpenBreakdown}
            aria-label="Expand revenue breakdown"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#09232d] hover:bg-[#2ae9c9] transition-colors cursor-pointer shrink-0"
          >
            <ArrowUpRight size={15} />
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Revenue timeframe"
          className="inline-flex w-fit items-center rounded-full bg-white/[0.07] border border-white/10 p-0.5"
        >
          {REV_PERIODS.map((period) => {
            const selected = period === revPeriod;
            return (
              <button
                key={period}
                type="button"
                role="tab"
                aria-selected={selected}
                data-testid={`rev-period-${period}`}
                onClick={() => {
                  onPeriodChange(period);
                  setHoveredIdx(null);
                }}
                className={`rounded-full px-2.5 py-1 text-[10px] font-bold transition-colors cursor-pointer ${
                  selected
                    ? "bg-[#2ae9c9] text-[#09232d]"
                    : "text-white/65 hover:text-white"
                }`}
              >
                {period}
              </button>
            );
          })}
        </div>
      </div>

      {/* Floating Active Callout Pill */}
      {activeBar && (
        <div
          data-testid="active-bar-tooltip"
          className="mt-4 inline-flex w-fit items-center gap-2 rounded-2xl border border-white/15 bg-[#04141a]/90 px-3 py-1.5 shadow-lg"
        >
          <span className="h-2 w-2 rounded-full bg-[#c974f4] shrink-0" />
          <span className="text-[12px] font-bold text-white tabular-nums">
            {activeBar.formattedValue}
          </span>
          <span className="text-[11px] font-semibold text-[#2ae9c9] tabular-nums">
            {activeBar.deltaLabel}
          </span>
          <span className="text-[10px] text-white/50 truncate">· {activeBar.label}</span>
        </div>
      )}

      {/* Tall Rounded Vertical Bars */}
      <div className="mt-5 grid grid-cols-7 items-end gap-1.5 sm:gap-2 flex-1 min-h-[220px] pt-2">
        {bars.map((bar, idx) => {
          const isActive = idx === activeIdx;
          const heightPct = Math.max(24, Math.round((bar.value / maxVal) * 100));
          const shortVal =
            bar.value >= 1000 ? `$${(bar.value / 1000).toFixed(0)}k` : bar.formattedValue;

          return (
            <div
              key={bar.id}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onClick={() => setHoveredIdx(idx)}
              className="flex flex-col items-center justify-end h-full gap-1.5 cursor-pointer group"
            >
              <div className="w-full flex-1 flex items-end">
                <div
                  className={`w-full rounded-[14px] flex flex-col items-center justify-end pb-2 transition-all duration-200 ${
                    isActive
                      ? "shadow-[0_0_22px_rgba(201,116,244,0.45)] ring-1 ring-white/40"
                      : "opacity-80 group-hover:opacity-100"
                  }`}
                  style={{
                    height: `${heightPct}%`,
                    background: isActive
                      ? "linear-gradient(180deg, #e0aaff 0%, #c974f4 58%, #9b5de5 100%)"
                      : "linear-gradient(180deg, rgba(201,116,244,0.52) 0%, rgba(124,77,178,0.28) 100%)",
                  }}
                >
                  {isActive && (
                    <span className="mb-auto mt-2.5 h-3 w-3 rounded-full border-2 border-white bg-[#022228]/40" />
                  )}
                  <span
                    className={`text-[10px] font-bold tabular-nums ${
                      isActive ? "text-[#022228]" : "text-white/80"
                    }`}
                  >
                    {shortVal}
                  </span>
                </div>
              </div>
              <span
                className={`text-[10px] font-medium truncate max-w-full ${
                  isActive ? "text-white font-semibold" : "text-white/50"
                }`}
              >
                {bar.axisLabel ?? bar.label.split(" ")[0]}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

