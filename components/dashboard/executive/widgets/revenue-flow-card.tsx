"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight } from "lucide-react";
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
      className="rounded-[26px] border border-[#477893]/30 bg-[#022228]/80 backdrop-blur-md p-5 flex flex-col justify-between shadow-[0_10px_28px_-6px_rgba(0,0,0,0.45)]"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold text-white">Revenue flow</h2>
          <p className="text-[11px] text-white/55 mt-0.5">{performance.subtext}</p>
        </div>

        <div className="flex items-center gap-2">
          <div
            role="tablist"
            aria-label="Revenue timeframe"
            className="inline-flex items-center rounded-full bg-white/[0.06] border border-white/10 p-0.5"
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
                      ? "bg-[#2ae9c9] text-[#022228]"
                      : "text-white/65 hover:text-white"
                  }`}
                >
                  {period}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onOpenBreakdown}
            aria-label="Expand revenue breakdown"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#022228] hover:bg-[#2ae9c9] transition-colors cursor-pointer shrink-0"
          >
            <ArrowUpRight size={15} />
          </button>
        </div>
      </div>

      {/* Floating Active Callout Pill */}
      {activeBar && (
        <div
          data-testid="active-bar-tooltip"
          className="mt-3 inline-flex w-fit items-center gap-2 rounded-2xl border border-white/15 bg-[#041014]/90 px-3 py-1.5 shadow-lg"
        >
          <span className="h-2 w-2 rounded-full bg-[#c974f4]" />
          <span className="text-[12px] font-bold text-white tabular-nums">
            {activeBar.formattedValue}
          </span>
          <span className="text-[11px] font-semibold text-[#2ae9c9] tabular-nums">
            {activeBar.deltaLabel}
          </span>
          <span className="text-[10px] text-white/50">· {activeBar.label}</span>
        </div>
      )}

      {/* Rounded Vertical Bars */}
      <div className="mt-4 grid grid-cols-7 items-end gap-2.5 h-[168px] pt-2">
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

