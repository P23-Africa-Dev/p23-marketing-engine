"use client";

import { ArrowDownRight, ArrowUpRight, Loader2 } from "lucide-react";

/**
 * Change vs the previous period. Up = green/neutral, down = red, and "—" when
 * there is nothing to compare ("All time", or a figure that is not measured).
 */
export function DeltaPill({ delta, tone = "bar" }: { delta: number | null; tone?: "hero" | "bar" }) {
  if (delta === null) {
    return (
      <span
        title="No earlier period to compare"
        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums shrink-0 ${
          tone === "hero" ? "bg-[#022228]/10 text-[#022228]/60" : "bg-white/10 text-white/55"
        }`}
      >
        —
      </span>
    );
  }
  const down = delta < 0;
  const text = `${delta > 0 ? "+" : ""}${delta}%`;
  if (tone === "hero") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#022228]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#022228] tabular-nums">
        {down ? <ArrowDownRight className="w-3 h-3" /> : <ArrowUpRight className="w-3 h-3" />}
        {text}
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums shrink-0 ${
        down ? "bg-[#f87171]/90 text-white" : "bg-[#b8f78e] text-[#022228]"
      }`}
    >
      {text}
    </span>
  );
}

/** Shown in place of the cards while the first load runs, or when it fails. */
export function AnalyticsStatus({ error, onRetry }: { error?: string | null; onRetry?: () => void }) {
  return (
    <div
      data-testid={error ? "analytics-error" : "analytics-loading"}
      className="flex min-h-[420px] flex-col items-center justify-center gap-3 rounded-[22px] border border-white/10 bg-[#09232d]/70 text-center text-white/75"
    >
      {error ? (
        <>
          <p className="text-[14px] font-semibold text-white">Couldn&apos;t load analytics</p>
          <p className="max-w-md text-[12.5px] text-white/60">{error}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="se-primary mt-1 inline-flex items-center gap-2 px-4 py-1.5 text-[12px] font-bold cursor-pointer"
            >
              Try again
            </button>
          )}
        </>
      ) : (
        <>
          <Loader2 className="h-7 w-7 animate-spin text-[#2ae9c9]" />
          <span className="text-[13px]">Loading measured data…</span>
        </>
      )}
    </div>
  );
}
