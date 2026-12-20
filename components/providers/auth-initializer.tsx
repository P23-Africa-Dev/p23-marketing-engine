"use client";

import { useEffect } from "react";
import { clearMarketingToken, fetchMarketingMe, MarketingApiError } from "@/lib/api/marketing-engine";
import { clearAuthSession, getAuthTokenFromDocument } from "@/lib/auth/session";
import { loginUrlWithReturn } from "@/lib/auth/return-to";
import { useAuthStore } from "@/store/auth";

export default function AuthInitializer({
  children,
}: {
  children: React.ReactNode;
}) {
  const { setUser, clearUser } = useAuthStore();

  useEffect(() => {
    const token = getAuthTokenFromDocument();
    if (!token) return;

    fetchMarketingMe(token)
      .then((user) => {
        setUser({
          id: user.id,
          name: user.name,
          email: user.email,
          avatar: user.avatar_url ?? null,
          access_role: user.organization_role,
          active_company: null,
        });
      })
      .catch((err: unknown) => {
        if (err instanceof MarketingApiError && err.status === 401) {
          // Session expired or revoked: sign in again, then come back here.
          const target = loginUrlWithReturn();
          clearAuthSession();
          clearMarketingToken();
          clearUser();
          if (!window.location.pathname.startsWith("/login")) window.location.href = target;
        }
      });
  }, [clearUser, setUser]);

  return <>{children}</>;
}
