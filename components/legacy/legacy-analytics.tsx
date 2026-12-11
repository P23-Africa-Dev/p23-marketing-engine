"use client";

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
      <select
        aria-label="Period"
        value={period}
        onChange={(e) => {
          const next = e.target.value as AnalyticsPeriod;
          onChange(next === "custom" ? { period: next } : { period: next, start_date: undefined, end_date: undefined });
        }}
        className={`${inputClass} w-44`}
      >
        {periods.map((p) => <option key={p} value={p}>{PERIOD_LABELS[p]}</option>)}
      </select>
      {period === "custom" && (
        <>
          <input type="date" aria-label="From" value={value.start_date ?? ""} onChange={(e) => onChange({ start_date: e.target.value || undefined })} className={`${inputClass} w-40`} />
          <input type="date" aria-label="To" value={value.end_date ?? ""} min={value.start_date} onChange={(e) => onChange({ end_date: e.target.value || undefined })} className={`${inputClass} w-40`} />
        </>
      )}
    </div>
  );
}

/** Horizontal bars for "top N" lists. */
export function RankedList({ rows, loading, limit = 6 }: { rows: Array<{ label: string; value: number }>; loading?: boolean; limit?: number }) {
  if (loading) return <div className="mt-3 h-28 rounded-xl bg-gray-50 animate-pulse" />;
  if (rows.length === 0) return <p className="mt-3 text-[12px] text-[#98a2b3]">No data for this period.</p>;
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="mt-3 space-y-2">
      {rows.slice(0, limit).map((r) => (
        <li key={r.label}>
          <div className="flex items-center justify-between gap-2 text-[12px]">
            <span className="truncate text-[#344054]" title={r.label}>{r.label}</span>
            <span className="tabular-nums font-semibold text-[#101828]">{r.value.toLocaleString()}</span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-[#F2F4F7]">
            <div className="h-1.5 rounded-full bg-[#17586a]" style={{ width: `${Math.max(3, (r.value / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
