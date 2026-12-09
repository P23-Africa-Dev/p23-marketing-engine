"use client";

import { useEffect } from "react";
import { fetchSalesEngineMe, SalesEngineAuthError } from "@/lib/api/sales-engine-native-auth";
import { clearMarketingToken, fetchMarketingMe, MarketingApiError } from "@/lib/api/marketing-engine";
import { isMarketingAuth } from "@/lib/config/auth-provider";
import { clearSalesEngineSession } from "@/lib/sales-engine/session";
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

    if (isMarketingAuth) {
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
      return;
    }

    fetchSalesEngineMe(token)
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
        if (err instanceof SalesEngineAuthError && err.status === 401) {
          clearAuthSession();
          clearSalesEngineSession();
          clearUser();
        }
      });
  }, [clearUser, setUser]);

  return <>{children}</>;
}
