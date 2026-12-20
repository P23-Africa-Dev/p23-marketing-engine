"use client";

import { useQuery } from "@tanstack/react-query";
import { SALES_ENGINE_API_BASE_URL } from "@/lib/api/sales-engine";
import { getSalesEngineOrgId, getSalesEngineToken } from "@/lib/sales-engine/session";
import { getAuthTokenFromDocument } from "@/lib/auth/session";
import { getMarketingToken, MARKETING_API_BASE_URL } from "@/lib/api/marketing-engine";
import { isMarketingAuth } from "@/lib/config/auth-provider";
import { useAuthStore } from "@/store/auth";
import type { MemberRole } from "@/lib/api/contracts/member";
import { useEffect } from "react";

export type CurrentUser = {
  id: number;
  name: string;
  email: string;
  role: MemberRole;
  avatar_url?: string | null;
  /** Admins, or a member an admin asked to set up social media. */
  can_manage_social?: boolean;
};

export const CURRENT_USER_QUERY_KEY = ["auth", "me"] as const;

type RolePayload = {
  id?: unknown;
  role?: unknown;
  organization_role?: unknown;
  organizations?: unknown;
  current_organization?: RolePayload;
  data?: RolePayload;
  user?: RolePayload;
};

function resolveRoleFromPayload(payload: RolePayload | null | undefined, orgId?: string | null): MemberRole {
  if (!payload) return "owner";
  const data = payload?.data || payload?.user || payload;

  const organizations = Array.isArray(payload?.organizations)
    ? payload.organizations
    : Array.isArray(payload?.data?.organizations)
    ? payload.data.organizations
    : [];

  const currentOrg =
    payload?.current_organization ||
    payload?.data?.current_organization ||
    organizations.find((o: RolePayload) => String(o?.id) === String(orgId)) ||
    organizations[0];

  // The Marketing Engine's `role` is its own role name (admin/supervisor/staff);
  // `organization_role` is the owner/admin/member mapping the UI expects.
  const rawRole =
    (isMarketingAuth ? data?.organization_role : null) ||
    data?.role ||
    data?.organization_role ||
    currentOrg?.role ||
    payload?.role ||
    "owner";

  const normalized = String(rawRole).toLowerCase();
  if (normalized === "member") return "member";
  if (normalized === "admin") return "admin";
  return "owner";
}

export function useCurrentUser() {
  const storedUser = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);

  const query = useQuery({
    queryKey: CURRENT_USER_QUERY_KEY,
    queryFn: async (): Promise<CurrentUser> => {
      const buildFallbackUser = (): CurrentUser => ({
        id: storedUser?.id != null ? Number(storedUser.id) : 1,
        name: storedUser?.name || "Amara Okafor",
        email: storedUser?.email || "amara@p23africa.com",
        role: (storedUser?.access_role as MemberRole) || "owner",
        avatar_url: storedUser?.avatar ?? null,
      });

      // With NEXT_PUBLIC_AUTH_PROVIDER=marketing the session belongs to the
      // Marketing Engine API, whose /auth/me returns the same shape.
      const baseUrl = isMarketingAuth ? MARKETING_API_BASE_URL : SALES_ENGINE_API_BASE_URL;

      if (!baseUrl) {
        return buildFallbackUser();
      }

      const token = isMarketingAuth
        ? getMarketingToken() || getAuthTokenFromDocument()
        : getSalesEngineToken() || getAuthTokenFromDocument();
      const orgId = isMarketingAuth ? null : getSalesEngineOrgId();
      try {
        const res = await fetch(`${baseUrl}/auth/me`, {
          headers: {
            Accept: "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(orgId ? { "X-Organization-Id": orgId } : {}),
          },
        });

        if (res.status === 404 || res.status === 405 || res.status === 501) {
          return buildFallbackUser();
        }

        if (!res.ok) {
          throw new Error("Failed to fetch user session");
        }

        const payload = await res.json();
        const data = payload?.data || payload?.user || payload;
        const role = resolveRoleFromPayload(payload, orgId);

        return {
          id: data?.id ?? 1,
          name: data?.name || "User",
          email: data?.email || "",
          role,
          avatar_url: data?.avatar_url || data?.avatar,
          can_manage_social: data?.can_manage_social === true,
        };
      } catch (err) {
        if (err instanceof TypeError) {
          return buildFallbackUser();
        }
        throw err;
      }
    },
    staleTime: 1000 * 60 * 5, // 5 minutes
    retry: 1,
  });

  // Sync to zustand store if available
  useEffect(() => {
    if (query.data) {
      setUser({
        id: query.data.id,
        name: query.data.name,
        email: query.data.email,
        avatar: query.data.avatar_url ?? null,
        access_role: query.data.role,
        active_company: null,
      });
    }
  }, [query.data, setUser]);

  const storedRole = storedUser?.access_role as MemberRole | undefined;
  const role: MemberRole = query.data?.role ?? storedRole ?? "owner";
  const isOwner = role === "owner";
  const isAdmin = role === "admin";
  const isMember = role === "member";
  const isAdminOrOwner = isOwner || isAdmin;

  return {
    ...query,
    user: query.data,
    role,
    isOwner,
    isAdmin,
    isMember,
    isAdminOrOwner,
  };
}
