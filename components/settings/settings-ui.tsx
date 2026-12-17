"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, Loader2 } from "lucide-react";
import { fetchSalesEngineAccount, getAccountToken, SalesEngineAuthError } from "@/lib/api/sales-engine-native-auth";
import { cn } from "@/lib/utils/sample";
import { InfoHint } from "@/components/dashboard/executive/widgets/info-hint";

/** Shared pieces for the account and workspace panels on the settings page. */

export function tokenOrThrow() {
  const token = getAccountToken();
  if (!token) throw new SalesEngineAuthError("Sign in again to manage settings.", 401);
  return token;
}

export const SALES_ENGINE_ACCOUNT_KEY = ["sales-engine-account"] as const;

export function useSalesEngineAccount() {
  return useQuery({
    queryKey: SALES_ENGINE_ACCOUNT_KEY,
    queryFn: () => fetchSalesEngineAccount(tokenOrThrow()),
  });
}

/** Owners and admins rename the workspace and manage the team; members only see it. */
export function useCanManageWorkspace(): boolean {
  const account = useSalesEngineAccount();
  const role = account.data?.user.organization_role ?? account.data?.current_organization?.role;
  return role === "owner" || role === "admin";
}

export function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

export const inputClass =
  "w-full h-10 rounded-xl border border-gray-200 bg-white px-3.5 text-[13px] text-dash-dark outline-none transition-colors placeholder:text-gray-400 focus:border-dash-dark/40 focus:ring-2 focus:ring-dash-dark/5 disabled:bg-gray-50 disabled:text-gray-500";

export type SettingInfo = { what: string; how?: string };

/** The faint ⓘ used across Settings: what a setting is for and what changing it does. */
export function SettingHint({ id, label, info, className }: { id: string; label: string; info: SettingInfo; className?: string }) {
  return <InfoHint id={id} label={`About ${label}`} definition={info} className={cn("text-gray-500", className)} />;
}

export function Field({
  label,
  hint,
  info,
  error,
  htmlFor,
  children,
}: {
  label: string;
  hint?: ReactNode;
  info?: SettingInfo;
  error?: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5">
        <label htmlFor={htmlFor} className="text-[12px] font-semibold text-gray-700">
          {label}
        </label>
        {info && <SettingHint id={htmlFor ?? label} label={label} info={info} />}
      </div>
      {children}
      {error ? (
        <p className="text-[11px] text-red-500">{error}</p>
      ) : hint ? (
        <p className="text-[11px] text-gray-500">{hint}</p>
      ) : null}
    </div>
  );
}

export function SettingsButton({
  variant = "primary",
  loading,
  className,
  children,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary"; loading?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled || loading}
      className={cn(
        "inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-[13px] font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer",
        variant === "primary"
          ? "bg-dash-dark text-white hover:opacity-90"
          : "border border-gray-200 bg-white text-gray-700 hover:bg-gray-50",
        className,
      )}
      {...props}
    >
      {loading ? <Loader2 size={14} className="animate-spin" /> : null}
      {children}
    </button>
  );
}

/** Right-aligned row of actions at the bottom of a card. */
export function FormActions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center justify-end gap-2 border-t border-black/5 pt-4">{children}</div>;
}

export function RoleBadge({ role }: { role: string }) {
  const tone =
    role === "owner"
      ? "bg-dash-dark text-white"
      : role === "admin"
        ? "bg-dash-dark/10 text-dash-dark"
        : "bg-gray-100 text-gray-600";
  return (
    <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest", tone)}>
      {role}
    </span>
  );
}

export function PanelError({ error, what, onRetry }: { error: unknown; what: string; onRetry?: () => void }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-red-100 bg-red-50/60 p-3">
      <AlertCircle size={16} className="mt-0.5 shrink-0 text-red-500" />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold text-red-700">Couldn&apos;t load {what}.</p>
        <p className="mt-0.5 text-[12px] text-red-600/80">{errorMessage(error, "Try again in a moment.")}</p>
      </div>
      {onRetry ? (
        <SettingsButton variant="secondary" className="h-8 px-3 text-[12px]" onClick={onRetry}>
          Retry
        </SettingsButton>
      ) : null}
    </div>
  );
}

export function PanelLoading() {
  return (
    <div className="flex justify-center py-8">
      <Loader2 className="animate-spin text-gray-400" size={22} />
    </div>
  );
}
