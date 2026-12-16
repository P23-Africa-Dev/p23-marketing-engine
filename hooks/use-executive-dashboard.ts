"use client";

import {
  type DashboardActivityPage,
  type DashboardTimeRange,
  type ExecutiveDashboardData,
  type RevenueTimeframe,
} from "@/lib/api/contracts/executive-dashboard";
import { crmModuleAuthHeaders, crmModuleUrl } from "@/lib/api/crm-module-request";
import { notifyModulesUnauthorized } from "@/lib/sales-engine/modules-transport";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

export class DashboardRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "DashboardRequestError";
  }
}

async function getDashboardJson<T>(path: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(crmModuleUrl(path), {
      method: "GET",
      headers: { Accept: "application/json", ...crmModuleAuthHeaders() },
    });
  } catch {
    throw new DashboardRequestError("Couldn't reach the server. Check your connection.", 0);
  }
  if (res.status === 401) notifyModulesUnauthorized();
  const json = (await res.json().catch(() => null)) as { success?: boolean; message?: string; data?: T } | null;
  if (!res.ok || !json?.success || json.data === undefined) {
    throw new DashboardRequestError(json?.message || "Couldn't load the dashboard.", res.status);
  }
  return json.data;
}

/**
 * The Executive dashboard from GET /api/v1/dashboard/executive. Real data
 * only: on failure the last loaded figures stay and the error is returned;
 * no sample numbers are ever shown.
 */
export function useExecutiveDashboard(
  range: DashboardTimeRange = "30d",
  revPeriod: RevenueTimeframe = "30D",
) {
  return useQuery<ExecutiveDashboardData, DashboardRequestError>({
    queryKey: ["executive-dashboard", range, revPeriod],
    queryFn: () => getDashboardJson<ExecutiveDashboardData>(`/dashboard/executive?range=${range}&revPeriod=${revPeriod}`),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    retry: (count, error) => error.status !== 401 && error.status !== 422 && count < 2,
  });
}

/** The full Recent Activity feed (the "See all" page). */
export function useDashboardActivity(range: DashboardTimeRange, category: string | null, page: number) {
  const params = new URLSearchParams({ range, page: String(page), per_page: "25" });
  if (category) params.set("category", category);
  return useQuery<DashboardActivityPage, DashboardRequestError>({
    queryKey: ["dashboard-activity", range, category, page],
    queryFn: () => getDashboardJson<DashboardActivityPage>(`/dashboard/activity?${params.toString()}`),
    placeholderData: keepPreviousData,
  });
}

/** Downloads the server-built CSV report; resolves to the saved filename. */
export async function downloadExecutiveReport(range: DashboardTimeRange, revPeriod: RevenueTimeframe): Promise<string> {
  let res: Response;
  try {
    res = await fetch(crmModuleUrl(`/dashboard/executive/export?range=${range}&revPeriod=${revPeriod}`), {
      headers: { Accept: "text/csv", ...crmModuleAuthHeaders() },
    });
  } catch {
    throw new DashboardRequestError("Couldn't reach the server. Check your connection.", 0);
  }
  if (res.status === 401) notifyModulesUnauthorized();
  if (!res.ok) {
    const json = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new DashboardRequestError(json?.message || "Couldn't export the report.", res.status);
  }
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const filename = /filename="?([^";]+)"?/i.exec(disposition)?.[1] ?? `p23-executive-growth-report-${range}.csv`;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return filename;
}
