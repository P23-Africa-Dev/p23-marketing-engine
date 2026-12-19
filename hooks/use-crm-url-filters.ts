"use client";

import { isMatch } from "date-fns";
import { useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

export type CrmUrlFilters = {
  pipeline?: string;
  creator?: string;
  industry?: string;
  from?: string;
  to?: string;
  preset?: string;
  search: string;
  stage: string;
  /** Leads that reached this stage or a later one (from CRM Analytics funnel bars). */
  reached: string;
  source: string;
  ownerId: string;
  engine: string;
  priority: string;
  hot: boolean;
  /** 7d | 30d | 90d | 12m | all, by the date the lead really arrived. */
  added: string;
  sortBy: string;
  page: number;
  leadId: string | null;
};

export function useCrmUrlFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const filters = useMemo<CrmUrlFilters>(() => {
    const calendarDay = (key: string) => {
      const day = searchParams.get(key) ?? "";
      return /^\d{4}-\d{2}-\d{2}$/.test(day) && isMatch(day, "yyyy-MM-dd") ? day : "";
    };
    const rawPage = Number(searchParams.get("page") ?? "1");
    return {
      pipeline: searchParams.get("pipeline") ?? "",
      creator: searchParams.get("creator") ?? "",
      industry: searchParams.get("industry") ?? "",
      from: calendarDay("from"),
      to: calendarDay("to"),
      preset: searchParams.get("preset") ?? "",
      search: searchParams.get("search") ?? "",
      stage: searchParams.get("stage") ?? "all",
      reached: searchParams.get("reached") ?? "",
      source: searchParams.get("source") ?? "all",
      ownerId: searchParams.get("ownerId") ?? "all",
      engine: searchParams.get("engine") ?? "all",
      priority: searchParams.get("priority") ?? "all",
      hot: searchParams.get("hot") === "1",
      added: searchParams.get("added") ?? "all",
      sortBy: searchParams.get("sortBy") ?? "newest",
      page: Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1,
      leadId: searchParams.get("leadId"),
    };
  }, [searchParams]);

  const updateParams = useCallback(
    (patch: Partial<Record<string, string | number | null | undefined>>, resetPage = false) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined || value === null || value === "" || (value === "all" && key !== "pipeline")) {
          next.delete(key);
        } else {
          next.set(key, String(value));
        }
      }
      if (resetPage) {
        next.delete("page");
      }
      const query = next.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const openLeadDrawer = useCallback(
    (leadId: number | string) => {
      updateParams({ leadId: String(leadId) });
    },
    [updateParams],
  );

  const closeLeadDrawer = useCallback(() => {
    updateParams({ leadId: null, tab: null });
  }, [updateParams]);

  const clearFilters = useCallback(() => {
    const next = new URLSearchParams();
    if (filters.leadId) next.set("leadId", filters.leadId);
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [filters.leadId, pathname, router]);

  return {
    filters,
    updateParams,
    openLeadDrawer,
    closeLeadDrawer,
    clearFilters,
  };
}
