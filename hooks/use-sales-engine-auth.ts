"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getModulesToken } from "@/lib/sales-engine/modules-transport";
import { clearAuthSession } from "@/lib/auth/session";
import { useAuthStore } from "@/store/auth";

export const SALES_ENGINE_AUTH_KEY = ["sales-engine", "session"] as const;

/**
 * Resolves the Marketing Engine token the Smart Leads, Social Listening and
 * outreach modules send. React Query dedupes this across every component that
 * calls it at once.
 */
export function useSalesEngineAuth() {
  const hasHydrated = useAuthStore((state) => state._hasHydrated);
  const userId = useAuthStore((state) => state.user?.id);

  return useQuery({
    queryKey: [...SALES_ENGINE_AUTH_KEY, userId],
    queryFn: async (): Promise<string> => {
      const token = getModulesToken();
      if (!token) {
        throw new Error("Your session expired. Please sign in again.");
      }
      return token;
    },
    enabled: hasHydrated,
    staleTime: Infinity,
    retry: false,
  });
}

/** Clear authentication after an unauthorized response. */
export function useResetSalesEngineAuth() {
  const queryClient = useQueryClient();
  return () => {
    clearAuthSession();
    useAuthStore.getState().clearUser();
    queryClient.invalidateQueries({ queryKey: SALES_ENGINE_AUTH_KEY });
  };
}
