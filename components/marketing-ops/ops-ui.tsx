"use client";

/** Building blocks shared by the Campaigns, Email Automation and Reports pages. */
import type { ReactNode } from "react";
import { X } from "lucide-react";
import { InfoHint } from "@/components/dashboard/executive/widgets/info-hint";
import { ModalPortal } from "@/components/ui/modal-portal";
import { ApiRequestError, getApiErrorMessage } from "@/lib/api/errors";

export type Definition = { what: string; how?: string; note?: string };

export function PageHeader({ eyebrow, title, subtitle, actions, testId }: {
  eyebrow: string;
  title: string;
  subtitle: string;
  actions?: ReactNode;
  testId?: string;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6" data-testid={testId}>
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] mb-1" style={{ color: "var(--p23-text-eyebrow)" }}>
          {eyebrow}
        </p>
        <h1 className="text-3xl sm:text-[34px] font-bold tracking-[-0.025em] leading-tight text-[#070b16]">{title}</h1>
        <p className="text-[13.5px] mt-1 text-[#64748b] max-w-2xl">{subtitle}</p>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-end">{actions}</div> : null}
    </div>
  );
}

export function StatCard({ label, value, sub, definition, testId }: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  definition?: Definition;
  testId?: string;
}) {
  return (
    <div className="rounded-2xl bg-white border border-slate-200/80 p-4 shadow-2xs" data-testid={testId}>
      <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[#64748b]">
        <span>{label}</span>
        {definition ? <InfoHint definition={definition} id={testId} label={`About ${label.toLowerCase()}`} /> : null}
      </div>
      <div className="mt-1.5 text-2xl font-bold tracking-tight text-[#070b16]">{value}</div>
      {sub ? <div className="mt-0.5 text-[11.5px] text-[#94a3b8]">{sub}</div> : null}
    </div>
  );
}

export function Segmented<T extends string>({ options, value, onChange, label }: {
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-full bg-white border border-slate-200/90 p-0.5 shadow-2xs">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
            o.value === value ? "bg-[#070b16] text-white" : "text-[#475569] hover:text-[#070b16]"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Panel({ title, actions, children, testId }: { title: ReactNode; actions?: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <section className="rounded-2xl bg-white border border-slate-200/80 shadow-2xs" data-testid={testId}>
      <header className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-100">
        <h2 className="text-[14px] font-bold text-[#070b16]">{title}</h2>
        {actions}
      </header>
      <div>{children}</div>
    </section>
  );
}

export function Button({ children, variant = "secondary", ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" | "ghost" }) {
  const styles = {
    primary: "bg-[#070b16] text-white hover:bg-[#1e293b] border border-[#070b16]",
    secondary: "bg-white text-[#070b16] border border-slate-200/90 hover:border-slate-300 shadow-2xs",
    danger: "bg-white text-[#dc2626] border border-red-200 hover:border-red-300",
    ghost: "text-[#475569] hover:text-[#070b16]",
  }[variant];
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${styles} ${props.className ?? ""}`}
    >
      {children}
    </button>
  );
}

export function Modal({ title, onClose, children, footer, wide = false, testId }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  testId?: string;
}) {
  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <div role="dialog" aria-modal="true" aria-label={title} data-testid={testId}
          className={`w-full ${wide ? "max-w-3xl" : "max-w-lg"} max-h-[90vh] flex flex-col rounded-2xl bg-white shadow-2xl`}>
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
            <h2 className="text-[15px] font-bold text-[#070b16]">{title}</h2>
            <button type="button" onClick={onClose} aria-label="Close" className="text-[#94a3b8] hover:text-[#070b16]">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="overflow-y-auto px-5 py-4 space-y-4">{children}</div>
          {footer ? <div className="flex justify-end gap-2 px-5 py-3.5 border-t border-slate-100">{footer}</div> : null}
        </div>
      </div>
    </ModalPortal>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string | null; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-[12px] font-semibold text-[#334155] mb-1">{label}</span>
      {children}
      {hint && !error ? <span className="block text-[11px] text-[#94a3b8] mt-1">{hint}</span> : null}
      {error ? <span className="block text-[11px] text-[#dc2626] mt-1">{error}</span> : null}
    </label>
  );
}

export const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13px] text-[#070b16] focus:outline-none focus:ring-2 focus:ring-[#070b16]/10 focus:border-slate-300";

/** The first validation message for a field from an API error (e.g. "utm_campaign" or "steps.0.subject"). */
export function fieldError(error: unknown, field: string): string | null {
  if (!(error instanceof ApiRequestError) || !error.errors) return null;
  const hit = Object.entries(error.errors).find(([key]) => key === field || key.startsWith(`${field}.`));
  return hit?.[1]?.[0] ?? null;
}

export function errorText(error: unknown, fallback: string): string {
  return getApiErrorMessage(error, fallback);
}

export function LoadingRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="p-5 space-y-3" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-9 rounded-xl bg-slate-100 animate-pulse" />
      ))}
    </div>
  );
}
