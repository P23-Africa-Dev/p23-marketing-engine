"use client";

import { useQuery } from "@tanstack/react-query";
import { getAccountToken, listOrganizationMembers } from "@/lib/api/account";
import { useAuthStore } from "@/store/auth";

export const TEAM_MEMBERS_KEY = ["team-members"] as const;

/** Everyone on the team, for pickers such as email recipient suggestions. */
export function useTeamMembers() {
  const hydrated = useAuthStore((s) => s._hasHydrated);
  return useQuery({
    queryKey: TEAM_MEMBERS_KEY,
    queryFn: () => {
      const token = getAccountToken();
      if (!token) throw new Error("Your session expired. Please sign in again.");
      return listOrganizationMembers(token);
    },
    enabled: hydrated && typeof window !== "undefined" && Boolean(getAccountToken()),
    staleTime: 5 * 60_000,
  });
}
