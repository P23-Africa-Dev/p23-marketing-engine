"use client";

import { useQuery } from "@tanstack/react-query";
import { getAuthTokenFromDocument } from "@/lib/auth/session";
import { hasActiveApiSession } from "@/lib/auth/support-session";
import { queryKeys } from "@/lib/query-keys";
import { getCrmAnalyticsDashboard } from "@/lib/api/crm-mvp";
import type { CrmAnalyticsFilters } from "@/lib/api/contracts/crm-analytics";

export function useCrmAnalyticsDashboard(filters: CrmAnalyticsFilters) {
  const token = typeof window !== "undefined" ? getAuthTokenFromDocument() : "";

  return useQuery({
    queryKey: queryKeys.crm.analytics(filters as Record<string, unknown>),
    queryFn: () => getCrmAnalyticsDashboard(filters, token),
    enabled: hasActiveApiSession(token),
    staleTime: 1000 * 60,
    placeholderData: (prev) => prev,
  });
}
