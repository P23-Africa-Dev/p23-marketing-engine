"use client";

import { useLegacySyncStatus } from "@/hooks/use-legacy";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import type { Paginated } from "@/lib/api/legacy";

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
}

export function timeAgo(value: string | null | undefined): string {
  if (!value) return "never";
  const seconds = Math.round((Date.now() - new Date(value).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

const PILL_TONES = {
  green: "bg-emerald-50 text-emerald-700 border-emerald-200",
  amber: "bg-amber-50 text-amber-700 border-amber-200",
  red: "bg-red-50 text-red-700 border-red-200",
  slate: "bg-slate-100 text-slate-600 border-slate-200",
  teal: "bg-[#e6fbf7] text-[#0b6b5c] border-[#2ae9c9]/50",
  gold: "bg-yellow-50 text-yellow-800 border-yellow-300",
  violet: "bg-violet-50 text-violet-700 border-violet-200",
} as const;

export type PillTone = keyof typeof PILL_TONES;

export function Pill({ tone = "slate", capitalize = false, children }: { tone?: PillTone; capitalize?: boolean; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${capitalize ? "capitalize" : ""} ${PILL_TONES[tone]}`}>
      {children}
    </span>
  );
}

export function StatCard({ label, value, hint, loading }: { label: string; value: ReactNode; hint?: ReactNode; loading?: boolean }) {
  return (
    <div className="legacy-stat">
      <p className="legacy-label">{label}</p>
      <p className="legacy-value">
        {loading ? <span className="inline-block h-6 w-12 rounded bg-gray-100 animate-pulse" /> : value}
      </p>
      {hint && <p className="legacy-hint">{hint}</p>}
    </div>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`legacy-card ${className}`}>
      {children}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  const { data: sync, isError, isLoading } = useLegacySyncStatus();
  const issue = isError || sync?.has_errors;
  const status = isError ? "Sync unavailable" : issue ? "Sync issue" :
    sync?.last_synced_at ? `Synced ${timeAgo(sync.last_synced_at)}` : isLoading ? "Checking sync…" : "Awaiting first sync";
  return (
    <header className="legacy-header">
      <div className="exec-dashboard-hero-band absolute inset-x-0 top-0 -bottom-20 pointer-events-none" />
      <div className="relative flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-3 text-xs text-white/75">
            <span className="text-[#69efda] font-medium">P23 Africa</span>
            <span className="border-l border-white/25 pl-3 flex items-center gap-2">
              <span className={`size-1.5 rounded-full ${issue ? "bg-amber-300" : sync?.last_synced_at ? "bg-[#2ae9c9]" : "bg-white/50"}`} />
              {status}
            </span>
          </div>
          <h1 className="mt-2 text-2xl md:text-[28px] font-semibold text-white tracking-tight">{title}</h1>
          {description && <p className="mt-1 text-[13px] leading-5 text-white/80 max-w-2xl">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}

export function DetailField({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  const empty = children === null || children === undefined || children === "";
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-[#98a2b3]">{label}</dt>
      <dd className="mt-1 text-[13px] text-[#101828] break-words whitespace-pre-line">{empty ? "—" : children}</dd>
    </div>
  );
}

export function TablePagination<T>({
  result,
  onPageChange,
  fetching,
}: {
  result?: Paginated<T>;
  onPageChange: (page: number) => void;
  fetching?: boolean;
}) {
  if (!result) return null;
  const { current_page: page, last_page: last, total, per_page: perPage } = result.meta;
  const from = result.meta.from ?? (total === 0 ? 0 : (page - 1) * perPage + 1);
  const to = result.meta.to ?? Math.min(page * perPage, total);

  return (
    <div className="flex items-center justify-between mt-4 border-t border-gray-100 pt-4">
      <p className="text-[12px] text-gray-500 flex items-center gap-2">
        {total === 0 ? "No results" : `Showing ${from}–${to} of ${total}`}
        {fetching && <Loader2 size={12} className="animate-spin" />}
      </p>
      <div className="flex items-center gap-2">
        <span className="text-[12px] text-gray-500">
          Page {page} of {Math.max(1, last)}
        </span>
        <button
          type="button"
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="h-9 w-9 rounded-lg border border-gray-200 flex items-center justify-center disabled:opacity-40 hover:bg-gray-50 cursor-pointer disabled:cursor-not-allowed"
        >
          <ChevronLeft size={16} />
        </button>
        <button
          type="button"
          aria-label="Next page"
          disabled={page >= last}
          onClick={() => onPageChange(page + 1)}
          className="h-9 w-9 rounded-lg border border-gray-200 flex items-center justify-center disabled:opacity-40 hover:bg-gray-50 cursor-pointer disabled:cursor-not-allowed"
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}

export const inputClass =
  "w-full bg-white border border-gray-200 rounded-full py-2.5 px-4 text-[13px] text-[#101828] outline-none focus:ring-2 focus:ring-[#2ae9c9]/40 transition-all";

export const primaryButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-full bg-[#2ae9c9] px-4 py-2 text-[12px] font-semibold text-[#022228] hover:brightness-95 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer";

export const secondaryButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-full border border-white/25 bg-white/10 px-4 py-2 text-[12px] font-semibold text-white hover:bg-white/20 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer";

export const dangerButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-full bg-red-500 px-4 py-2 text-[12px] font-semibold text-white hover:bg-red-600 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer";
