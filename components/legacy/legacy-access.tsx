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
 * Ensures there is a Marketing Engine session before rendering the Legacy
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
      <div className="flex items-center justify-center py-24 text-slate-600 gap-2 text-[13px]">
        <Loader2 size={16} className="animate-spin" /> Loading Legacy workspace…
      </div>
    );
  }

  const unauthorized = isError && error instanceof MarketingApiError && error.status === 401;

  if (isError && !unauthorized) {
    return (
      <div className="max-w-xl mx-auto py-16">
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
      <div className="max-w-lg mx-auto py-16">
        <div className="rounded-[24px] bg-white p-8 text-center shadow-sm">
          <ShieldAlert className="mx-auto text-amber-500" size={32} />
          <h2 className="mt-3 text-[17px] font-bold text-[#101828]">No Legacy access yet</h2>
          <p className="mt-2 text-[13px] text-[#667085]">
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
      toast.success("Connected to the Legacy workspace.");
    } catch (err) {
      setError(err instanceof MarketingApiError ? err.message : "Could not sign in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-md mx-auto py-12">
      <form onSubmit={onSubmit} className="rounded-[24px] bg-white p-7 shadow-xl" noValidate>
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-[#022228] flex items-center justify-center">
            <Archive className="text-[#2ae9c9]" size={20} />
          </div>
          <div>
            <h2 className="text-[17px] font-semibold text-[#101828]">Connect the Legacy workspace</h2>
            <p className="text-[12px] text-[#667085]">P23 Africa website data</p>
          </div>
        </div>

        <p className="mt-4 text-[13px] text-[#475467]">
          {isMarketingAuth
            ? "Your session has expired. Sign in again to continue."
            : "Sign in with your P23 Marketing Engine account. You only need to do this once on this browser."}
        </p>

        <div className="mt-5 space-y-3">
          <label className="block">
            <span className="text-[12px] font-semibold text-[#344054]">Email</span>
            <input
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={`${inputClass} mt-1`}
              required
            />
          </label>
          <label className="block">
            <span className="text-[12px] font-semibold text-[#344054]">Password</span>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`${inputClass} mt-1`}
              required
            />
          </label>
        </div>

        {error && <p className="mt-3 text-[12px] font-medium text-red-600" role="alert">{error}</p>}

        <button type="submit" disabled={submitting || !email || !password} className={`${primaryButtonClass} mt-5 w-full py-2.5`}>
          {submitting ? <Loader2 size={14} className="animate-spin" /> : <LockKeyhole size={14} />}
          Sign in
        </button>
      </form>
    </div>
  );
}
