"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { getAuthTokenFromDocument } from "@/lib/auth/session";
import { getMarketingToken, MARKETING_API_BASE_URL } from "@/lib/api/marketing-engine";
import { useAuthStore } from "@/store/auth";
import type { MemberRole } from "@/lib/api/contracts/member";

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

/** The Marketing Engine's /auth/me user (AuthUserResource). */
type MePayload = {
  id?: number;
  name?: string;
  email?: string;
  avatar_url?: string | null;
  /** owner / admin / member: the mapping the UI uses. */
  organization_role?: string;
  can_manage_social?: boolean;
};

function toMemberRole(value: unknown): MemberRole {
  const role = String(value ?? "").toLowerCase();
  if (role === "owner" || role === "admin") return role;
  return "member";
}

export function useCurrentUser() {
  const storedUser = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);

  const query = useQuery({
    queryKey: CURRENT_USER_QUERY_KEY,
    queryFn: async (): Promise<CurrentUser> => {
      // Offline (installed app, no network): keep showing the signed-in user.
      const storedFallback = (): CurrentUser => ({
        id: storedUser?.id != null ? Number(storedUser.id) : 0,
        name: storedUser?.name ?? "",
        email: storedUser?.email ?? "",
        role: toMemberRole(storedUser?.access_role),
        avatar_url: storedUser?.avatar ?? null,
      });

      const token = getMarketingToken() || getAuthTokenFromDocument();
      let res: Response;
      try {
        res = await fetch(`${MARKETING_API_BASE_URL}/auth/me`, {
          headers: {
            Accept: "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        });
      } catch (err) {
        if (err instanceof TypeError) return storedFallback();
        throw err;
      }

      if (!res.ok) {
        throw new Error("Failed to fetch user session");
      }

      const payload = (await res.json()) as { data?: MePayload; user?: MePayload } & MePayload;
      const data: MePayload = payload.data ?? payload.user ?? payload;

      return {
        id: data.id ?? 0,
        name: data.name || "User",
        email: data.email || "",
        role: toMemberRole(data.organization_role),
        avatar_url: data.avatar_url ?? null,
        can_manage_social: data.can_manage_social === true,
      };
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

  // Until /auth/me answers, trust the stored role; unknown means least privilege.
  const role: MemberRole = query.data?.role ?? toMemberRole(storedUser?.access_role);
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
