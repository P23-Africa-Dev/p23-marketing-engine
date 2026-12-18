"use client";

import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Archive, Loader2, LockKeyhole, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import {
  clearMarketingToken,
  loginWithMarketingEngine,
  MARKETING_UNAUTHORIZED_EVENT,
  MarketingApiError,
  type MarketingUser,
} from "@/lib/api/marketing-engine";
import { isMarketingAuth } from "@/lib/config/auth-provider";
import { loginUrlWithReturn } from "@/lib/auth/return-to";
import { clearAuthSession } from "@/lib/auth/session";
import { legacyKeys, useMarketingMe } from "@/hooks/use-legacy";
import { ErrorState } from "@/components/ui/error-state";
import { inputClass, primaryButtonClass } from "./legacy-ui";

type LegacyAccess = {
  user: MarketingUser;
  isAdmin: boolean;
  /** Contacts, BRN, consultations (old rule: admin|supervisor). */
  canReviewApplications: boolean;
};

const LegacyAccessContext = createContext<LegacyAccess | null>(null);

export function useLegacyAccess(): LegacyAccess {
  const ctx = useContext(LegacyAccessContext);
  if (!ctx) throw new Error("useLegacyAccess must be used inside <LegacyAccessGate>.");
  return ctx;
}

/**
 * Ensures there is a Marketing Engine session before rendering the Back Office
 * workspace. With the default Sales Engine login, the user connects once here.
 */
export function LegacyAccessGate({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { data: user, isLoading, isError, error, refetch } = useMarketingMe();

  useEffect(() => {
    const onUnauthorized = () => {
      if (isMarketingAuth) {
        // The main session itself expired: sign in again and come back to this page.
        const target = loginUrlWithReturn();
        clearAuthSession();
        clearMarketingToken();
        window.location.href = target;
        return;
      }
      clearMarketingToken();
      queryClient.setQueryData(legacyKeys.me(), null);
    };
    window.addEventListener(MARKETING_UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(MARKETING_UNAUTHORIZED_EVENT, onUnauthorized);
  }, [queryClient]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-28 text-[#09232d] gap-2.5 text-[13px] font-medium">
        <Loader2 size={16} className="animate-spin text-[#0d9488]" /> Loading Back Office workspace…
      </div>
    );
  }

  const unauthorized = isError && error instanceof MarketingApiError && error.status === 401;

  if (isError && !unauthorized) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <ErrorState
          title="Marketing Engine unavailable"
          description={error instanceof Error ? error.message : "Could not load your Marketing Engine account."}
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  if (!user || unauthorized) {
    return <ConnectCard />;
  }

  if (!user.role) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16">
        <div className="rounded-[24px] border border-[#09232d]/10 bg-white p-8 text-center shadow-[var(--legacy-light-shadow)]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 border border-amber-200">
            <ShieldAlert className="text-amber-600" size={24} />
          </div>
          <h2 className="mt-4 text-[18px] font-bold text-[#09232d]">No Back Office access yet</h2>
          <p className="mt-2 text-[13px] text-[#64748b] leading-relaxed">
            Your Marketing Engine account ({user.email}) has no role. Ask an administrator to give you the admin,
            supervisor or staff role.
          </p>
        </div>
      </div>
    );
  }

  const access: LegacyAccess = {
    user,
    isAdmin: user.role === "admin",
    canReviewApplications: user.role === "admin" || user.role === "supervisor",
  };

  return <LegacyAccessContext.Provider value={access}>{children}</LegacyAccessContext.Provider>;
}

function ConnectCard() {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const session = await loginWithMarketingEngine(email.trim(), password);
      queryClient.setQueryData(legacyKeys.me(), session.user);
      await queryClient.invalidateQueries({ queryKey: legacyKeys.all });
      toast.success("Connected to the Back Office workspace.");
    } catch (err) {
      setError(err instanceof MarketingApiError ? err.message : "Could not sign in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative px-4 py-12 sm:py-16">
      <div aria-hidden="true" className="legacy-hero-backdrop !bottom-auto h-[220px]" />
      <form
        onSubmit={onSubmit}
        className="relative z-10 max-w-md mx-auto overflow-hidden rounded-[26px] border border-[#09232d]/10 bg-white shadow-[0_24px_56px_-12px_rgba(9,35,45,0.22)]"
        noValidate
      >
        <div
          className="px-6 py-5 text-white"
          style={{
            background: "linear-gradient(135deg, #071e24 0%, #09232d 58%, #134452 100%)",
          }}
        >
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-2xl bg-[#2ae9c9]/15 border border-[#2ae9c9]/35 flex items-center justify-center shrink-0">
              <Archive className="text-[#2ae9c9]" size={20} />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#2ae9c9]">
                P23 Africa Website
              </p>
              <h2 className="text-[17px] font-bold text-white leading-tight">
                Connect the Back Office workspace
              </h2>
            </div>
          </div>
        </div>

        <div className="p-6">
          <p className="text-[13px] text-[#475569] leading-relaxed">
            {isMarketingAuth
              ? "Your session has expired. Sign in again to continue."
              : "Sign in with your P23 Marketing Engine account. You only need to do this once on this browser."}
          </p>

          <div className="mt-5 space-y-3.5">
            <label className="block">
              <span className="text-[12px] font-semibold text-[#09232d]">Email</span>
              <input
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={`${inputClass} mt-1.5`}
                required
              />
            </label>
            <label className="block">
              <span className="text-[12px] font-semibold text-[#09232d]">Password</span>
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`${inputClass} mt-1.5`}
                required
              />
            </label>
          </div>

          {error && (
            <p className="mt-3 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[12px] font-medium text-rose-700" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || !email || !password}
            className={`${primaryButtonClass} mt-5 w-full py-2.5`}
          >
            {submitting ? <Loader2 size={14} className="animate-spin" /> : <LockKeyhole size={14} />}
            Sign in
          </button>
        </div>
      </form>
    </div>
  );
}
