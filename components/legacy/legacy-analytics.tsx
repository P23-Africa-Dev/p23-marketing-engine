"use client";

import { Calendar } from "lucide-react";
import { PERIOD_LABELS, type AnalyticsPeriod, type PeriodFilters } from "@/lib/api/legacy-modules";
import { inputClass } from "./legacy-ui";

/** Period select + custom date range (same options as the old dashboard). */
export function PeriodPicker({
  value,
  onChange,
  periods = ["all", "today", "yesterday", "7days", "30days", "this_month", "last_month", "custom"],
}: {
  value: PeriodFilters;
  onChange: (patch: Partial<PeriodFilters>) => void;
  periods?: AnalyticsPeriod[];
}) {
  const period = value.period ?? "all";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative inline-flex items-center w-full sm:w-auto">
        <Calendar size={14} className="pointer-events-none absolute left-3.5 text-[#0d9488]" />
        <select
          aria-label="Period"
          value={period}
          onChange={(e) => {
            const next = e.target.value as AnalyticsPeriod;
            onChange(
              next === "custom"
                ? { period: next }
                : { period: next, start_date: undefined, end_date: undefined },
            );
          }}
          className={`${inputClass} pl-9 sm:w-44`}
        >
          {periods.map((p) => (
            <option key={p} value={p}>
              {PERIOD_LABELS[p]}
            </option>
          ))}
        </select>
      </div>
      {period === "custom" && (
        <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
          <input
            type="date"
            aria-label="From"
            value={value.start_date ?? ""}
            onChange={(e) => onChange({ start_date: e.target.value || undefined })}
            className={`${inputClass} sm:w-40`}
          />
          <input
            type="date"
            aria-label="To"
            value={value.end_date ?? ""}
            min={value.start_date}
            onChange={(e) => onChange({ end_date: e.target.value || undefined })}
            className={`${inputClass} sm:w-40`}
          />
        </div>
      )}
    </div>
  );
}

const RANK_BAR_GRADIENTS = {
  teal: "linear-gradient(90deg, #09232d 0%, #0d9488 55%, #2ae9c9 100%)",
  violet: "linear-gradient(90deg, #6d28d9 0%, #8b5cf6 60%, #c084fc 100%)",
  amber: "linear-gradient(90deg, #b45309 0%, #f59e0b 60%, #fbbf24 100%)",
  sky: "linear-gradient(90deg, #0369a1 0%, #0ea5e9 60%, #38bdf8 100%)",
  rose: "linear-gradient(90deg, #be185d 0%, #ec4899 60%, #f472b6 100%)",
} as const;

export type RankTone = keyof typeof RANK_BAR_GRADIENTS;

/** Horizontal bars for "top N" lists. */
export function RankedList({
  rows,
  loading,
  limit = 6,
  tone = "teal",
}: {
  rows: Array<{ label: string; value: number }>;
  loading?: boolean;
  limit?: number;
  tone?: RankTone;
}) {
  if (loading) {
    return (
      <div className="mt-3 space-y-2.5">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-8 rounded-xl bg-slate-100 animate-pulse" />
        ))}
      </div>
    );
  }
  if (rows.length === 0) {
    return <p className="mt-3 text-[12px] text-[#94a3b8]">No data for this period.</p>;
  }
  const max = Math.max(...rows.map((r) => r.value), 1);
  const total = rows.reduce((sum, r) => sum + r.value, 0);

  return (
    <ul className="mt-3 space-y-2.5">
      {rows.slice(0, limit).map((r) => {
        const share = total > 0 ? Math.round((r.value / total) * 100) : 0;
        return (
          <li
            key={r.label}
            className="rounded-xl bg-[#f8fafb] border border-[#09232d]/[0.06] px-3 py-2 hover:border-[#0d9488]/30 transition-colors"
          >
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span className="truncate font-medium text-[#09232d]" title={r.label}>
                {r.label}
              </span>
              <span className="shrink-0 tabular-nums font-bold text-[#09232d]">
                {r.value.toLocaleString()}
                <span className="ml-1.5 text-[10.5px] font-semibold text-[#64748b]">
                  {share}%
                </span>
              </span>
            </div>
            <div className="mt-1.5 h-1.5 rounded-full bg-[#e2e8f0]/80 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${Math.max(4, (r.value / max) * 100)}%`,
                  background: RANK_BAR_GRADIENTS[tone],
                }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
