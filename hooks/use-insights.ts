"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { fetchInsights, fetchRecentAnomalies, type InsightsRange } from "@/lib/api/insights";

export const insightKeys = {
  all: ["insights"] as const,
  page: (range: InsightsRange) => ["insights", range] as const,
  anomalies: ["insights", "anomalies"] as const,
};

export function useInsights(range: InsightsRange) {
  return useQuery({ queryKey: insightKeys.page(range), queryFn: () => fetchInsights(range), placeholderData: keepPreviousData, staleTime: 60_000 });
}

/** The last seven days of "What changed" (admins and supervisors; disabled for others). */
export function useRecentAnomalies(enabled: boolean) {
  return useQuery({ queryKey: insightKeys.anomalies, queryFn: fetchRecentAnomalies, enabled, staleTime: 5 * 60_000 });
}
