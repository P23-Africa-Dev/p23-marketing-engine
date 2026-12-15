"use client";

import { useLegacySyncStatus } from "@/hooks/use-legacy";
import { ChevronLeft, ChevronRight, Loader2, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { Paginated } from "@/lib/api/legacy";

export type SurfaceVariant = "white" | "hero" | "dark" | "violet" | "mint" | "amber" | "rose" | "sky";

export const SURFACE_CLASS: Record<SurfaceVariant, string> = {
  white: "legacy-surface-white",
  hero: "legacy-surface-hero",
  dark: "legacy-surface-dark",
  violet: "legacy-surface-violet",
  mint: "legacy-surface-mint",
  amber: "legacy-surface-amber",
  rose: "legacy-surface-rose",
  sky: "legacy-surface-sky",
};

const STAT_META: Record<
  SurfaceVariant,
  { label: string; value: string; hint: string; iconWrap: string; badge: string; skeleton: string }
> = {
  white: {
    label: "text-[#475569]",
    value: "text-[#09232d]",
    hint: "text-[#64748b]",
    iconWrap: "bg-[#09232d]/[0.06] text-[#0d6e6e]",
    badge: "bg-[#09232d]/[0.07] text-[#09232d]",
    skeleton: "bg-slate-200/80",
  },
  hero: {
    label: "text-[#022228]/80",
    value: "text-[#022228]",
    hint: "text-[#022228]/75",
    iconWrap: "bg-[#022228]/12 text-[#022228]",
    badge: "bg-[#022228] text-[#2ae9c9]",
    skeleton: "bg-[#022228]/15",
  },
  dark: {
    label: "text-white/70",
    value: "text-white",
    hint: "text-[#2ae9c9]/85",
    iconWrap: "bg-white/10 text-[#2ae9c9]",
    badge: "bg-[#b8f78e] text-[#022228]",
    skeleton: "bg-white/15",
  },
  violet: {
    label: "text-[#493773]",
    value: "text-[#241b38]",
    hint: "text-[#5b3f8c]",
    iconWrap: "bg-[#493773]/12 text-[#493773]",
    badge: "bg-[#241b38] text-[#e1f4b5]",
    skeleton: "bg-[#493773]/15",
  },
  mint: {
    label: "text-[#0d6e6e]",
    value: "text-[#043630]",
    hint: "text-[#0f766e]",
    iconWrap: "bg-[#0d9488]/15 text-[#0d6e6e]",
    badge: "bg-[#043630] text-[#2ae9c9]",
    skeleton: "bg-[#0d9488]/15",
  },
  amber: {
    label: "text-[#854d0e]",
    value: "text-[#462603]",
    hint: "text-[#92400e]",
    iconWrap: "bg-[#b45309]/14 text-[#92400e]",
    badge: "bg-[#462603] text-[#fde68a]",
    skeleton: "bg-[#b45309]/15",
  },
  rose: {
    label: "text-[#86195a]",
    value: "text-[#501032]",
    hint: "text-[#9d174d]",
    iconWrap: "bg-[#be185d]/14 text-[#9d174d]",
    badge: "bg-[#501032] text-[#fbcfe8]",
    skeleton: "bg-[#be185d]/15",
  },
  sky: {
    label: "text-[#0369a1]",
    value: "text-[#0b3352]",
    hint: "text-[#075985]",
    iconWrap: "bg-[#0284c7]/14 text-[#0369a1]",
    badge: "bg-[#0b3352] text-[#bae6fd]",
    skeleton: "bg-[#0284c7]/15",
  },
};

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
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
  green: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
  amber: "bg-amber-50 text-amber-800 border-amber-200/90",
  red: "bg-rose-50 text-rose-700 border-rose-200/80",
  slate: "bg-slate-100 text-slate-600 border-slate-200/90",
  teal: "bg-[#e6fbf7] text-[#0b6b5c] border-[#2ae9c9]/55",
  gold: "bg-yellow-50 text-yellow-800 border-yellow-300/80",
  violet: "bg-violet-50 text-violet-700 border-violet-200/80",
  sky: "bg-sky-50 text-sky-700 border-sky-200/80",
} as const;

export type PillTone = keyof typeof PILL_TONES;

export function Pill({
  tone = "slate",
  capitalize = false,
  children,
}: {
  tone?: PillTone;
  capitalize?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
        capitalize ? "capitalize" : ""
      } ${PILL_TONES[tone]}`}
    >
      {children}
    </span>
  );
}

export function StatCard({
  label,
  value,
  hint,
  loading,
  variant = "white",
  icon: Icon,
  badge,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  loading?: boolean;
  variant?: SurfaceVariant;
  icon?: LucideIcon;
  badge?: ReactNode;
}) {
  const tone = STAT_META[variant];
  return (
    <div className={`legacy-stat ${SURFACE_CLASS[variant]} flex flex-col justify-between gap-2.5 min-h-[116px]`}>
      {variant === "hero" && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-7 -bottom-7 h-28 w-28 rounded-[26px] rotate-12 bg-[#022228]/[0.07]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-3 top-2 h-16 w-16 rounded-full bg-white/30 blur-xl"
          />
        </>
      )}
      {variant === "dark" && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-[#2ae9c9]/[0.08] blur-xl"
        />
      )}

      <div className="relative z-10 flex items-center justify-between gap-2">
        <span className={`text-[12px] font-semibold tracking-tight ${tone.label}`}>{label}</span>
        {badge ? (
          <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold ${tone.badge}`}>
            {badge}
          </span>
        ) : Icon ? (
          <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${tone.iconWrap}`}>
            <Icon size={14} />
          </span>
        ) : null}
      </div>

      <div className="relative z-10">
        <p className={`legacy-value ${tone.value}`}>
          {loading ? <span className={`inline-block h-7 w-16 rounded-lg animate-pulse ${tone.skeleton}`} /> : value}
        </p>
        {hint && <p className={`mt-1 text-[11px] font-medium ${tone.hint}`}>{hint}</p>}
      </div>
    </div>
  );
}

export function Card({
  children,
  className = "",
  variant = "white",
}: {
  children: ReactNode;
  className?: string;
  variant?: SurfaceVariant;
}) {
  return <div className={`legacy-card ${SURFACE_CLASS[variant]} ${className}`}>{children}</div>;
}

export function PageHeader({
  eyebrow = "P23 AFRICA · LEGACY",
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  const { data: sync, isError, isLoading } = useLegacySyncStatus();
  const issue = isError || sync?.has_errors;
  const status = isError
    ? "Sync unavailable"
    : issue
    ? "Sync issue"
    : sync?.last_synced_at
    ? `Synced ${timeAgo(sync.last_synced_at)}`
    : isLoading
    ? "Checking sync…"
    : "Awaiting first sync";

  return (
    <header className="legacy-header">
      <div aria-hidden="true" className="legacy-hero-backdrop" />
      <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#2ae9c9]">
              {eyebrow}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-2.5 py-0.5 text-[11px] font-medium text-white/85 backdrop-blur-sm">
              <span
                className={`size-1.5 rounded-full ${
                  issue ? "bg-amber-300" : sync?.last_synced_at ? "bg-[#2ae9c9]" : "bg-white/50"
                }`}
              />
              {status}
            </span>
          </div>
          <h1 className="mt-2 text-[26px] sm:text-[32px] font-bold text-white tracking-[-0.025em] leading-tight">
            {title}
          </h1>
          {description && (
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-white/75 max-w-2xl">
              {description}
            </p>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
      </div>
    </header>
  );
}

export function DetailField({
  label,
  children,
  wide,
}: {
  label: string;
  children: ReactNode;
  wide?: boolean;
}) {
  const empty = children === null || children === undefined || children === "";
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <dt className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#64748b]">{label}</dt>
      <dd className="mt-1 text-[13px] font-medium text-[#09232d] break-words whitespace-pre-line">
        {empty ? <span className="text-[#94a3b8] font-normal">—</span> : children}
      </dd>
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
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-4 border-t border-[#09232d]/[0.07] pt-4">
      <p className="text-[12px] font-medium text-[#64748b] flex items-center gap-2 tabular-nums">
        {total === 0 ? "No results" : `Showing ${from}–${to} of ${total.toLocaleString()}`}
        {fetching && <Loader2 size={12} className="animate-spin text-[#0d9488]" />}
      </p>
      <div className="flex items-center justify-between sm:justify-end gap-2">
        <span className="text-[12px] font-semibold text-[#475569] tabular-nums">
          Page {page} of {Math.max(1, last)}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="h-8 w-8 rounded-full border border-[#09232d]/12 bg-white text-[#09232d] flex items-center justify-center disabled:opacity-40 hover:border-[#0d9488] hover:bg-[#e6fbf7]/60 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronLeft size={15} />
          </button>
          <button
            type="button"
            aria-label="Next page"
            disabled={page >= last}
            onClick={() => onPageChange(page + 1)}
            className="h-8 w-8 rounded-full border border-[#09232d]/12 bg-white text-[#09232d] flex items-center justify-center disabled:opacity-40 hover:border-[#0d9488] hover:bg-[#e6fbf7]/60 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}

export const inputClass =
  "w-full bg-white border border-[#09232d]/14 rounded-full py-2 px-4 text-[13px] text-[#09232d] placeholder:text-[#94a3b8] outline-none focus:border-[#0d9488] focus:ring-2 focus:ring-[#2ae9c9]/35 transition-all";

export const primaryButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-full bg-[#2ae9c9] px-4 py-2 text-[12px] font-bold text-[#022228] shadow-[0_6px_16px_-4px_rgba(42,233,201,0.45)] hover:bg-[#49f0d5] transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap";

export const darkButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-full bg-[#09232d] px-4 py-2 text-[12px] font-semibold text-white shadow-sm hover:bg-[#103846] transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap";

export const secondaryButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-full border border-white/20 bg-white/[0.1] backdrop-blur-sm px-4 py-2 text-[12px] font-semibold text-white hover:bg-white/[0.18] hover:border-[#2ae9c9]/50 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap";

export const dangerButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-full bg-rose-600 px-4 py-2 text-[12px] font-semibold text-white shadow-sm hover:bg-rose-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap";
