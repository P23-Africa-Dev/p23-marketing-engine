"use client";

import type {
  AnalyticsChannel,
  AnalyticsDateRange,
  AnalyticsDetailRef,
  AnalyticsDetails,
  ChannelAnalyticsSnapshot,
} from "@/lib/api/contracts/channel-analytics";
import type { SocialPlatformAnalyticsSnapshot, SocialPlatformSlug } from "@/lib/api/contracts/social-platform-analytics";
import { crmModuleAuthHeaders, crmModuleUrl } from "@/lib/api/crm-module-request";
import { notifyModulesUnauthorized } from "@/lib/sales-engine/modules-transport";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";

export class AnalyticsRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "AnalyticsRequestError";
  }
}

async function getAnalyticsJson<T>(path: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(crmModuleUrl(path), {
      method: "GET",
      headers: { Accept: "application/json", ...crmModuleAuthHeaders() },
    });
  } catch {
    throw new AnalyticsRequestError("Couldn't reach the server. Check your connection.", 0);
  }
  if (res.status === 401) notifyModulesUnauthorized();
  const json = (await res.json().catch(() => null)) as { success?: boolean; message?: string; data?: T } | null;
  if (!res.ok || !json?.success || json.data === undefined) {
    throw new AnalyticsRequestError(json?.message || "Couldn't load analytics.", res.status);
  }
  return json.data;
}

const retry = (count: number, error: AnalyticsRequestError) => ![401, 403, 404, 422].includes(error.status) && count < 2;

function channelPath(channel: AnalyticsChannel, platform?: SocialPlatformSlug | null): string {
  return channel === "website" ? "/analytics/website" : platform ? `/analytics/social/${platform}` : "/analytics/social";
}

/** The Website or Social media overview. Real data only: no sample figures on failure. */
export function useChannelAnalytics(channel: AnalyticsChannel, range: AnalyticsDateRange, enabled = true) {
  return useQuery<ChannelAnalyticsSnapshot, AnalyticsRequestError>({
    queryKey: ["analytics", channel, null, range],
    queryFn: () => getAnalyticsJson<ChannelAnalyticsSnapshot>(`${channelPath(channel)}?range=${range}`),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    enabled,
    retry,
  });
}

/** One social platform's page. */
export function useSocialPlatformAnalytics(platform: SocialPlatformSlug, range: AnalyticsDateRange) {
  return useQuery<SocialPlatformAnalyticsSnapshot, AnalyticsRequestError>({
    queryKey: ["analytics", "social", platform, range],
    queryFn: () => getAnalyticsJson<SocialPlatformAnalyticsSnapshot>(`${channelPath("social", platform)}?range=${range}`),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    retry,
  });
}

/** One table row's details panel: its figures with formulas and the leads behind them. */
export function useAnalyticsDetails(detail: AnalyticsDetailRef | null, range: AnalyticsDateRange) {
  return useQuery<AnalyticsDetails, AnalyticsRequestError>({
    queryKey: ["analytics", "details", detail?.kind, detail?.key, range],
    queryFn: () =>
      getAnalyticsJson<AnalyticsDetails>(
        `/analytics/details?${new URLSearchParams({ kind: detail!.kind, key: detail!.key, range }).toString()}`,
      ),
    enabled: detail !== null,
    staleTime: 60_000,
    retry,
  });
}

/**
 * "Refresh data": rebuilds the view on the server now (skipping its 5-minute
 * cache) and shows the result. Resolves to the new data.
 */
export function useRefreshAnalytics() {
  const client = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useCallback(
    async <T,>(channel: AnalyticsChannel, range: AnalyticsDateRange, platform: SocialPlatformSlug | null = null): Promise<T> => {
      setRefreshing(true);
      try {
        const data = await getAnalyticsJson<T>(`${channelPath(channel, platform)}?range=${range}&fresh=1`);
        client.setQueryData(["analytics", channel, platform, range], data);
        return data;
      } finally {
        setRefreshing(false);
      }
    },
    [client],
  );
  return { refresh, refreshing };
}

/** Downloads the server-built CSV report; resolves to the saved filename. */
export async function downloadAnalyticsReport(
  channel: AnalyticsChannel,
  range: AnalyticsDateRange,
  platform: SocialPlatformSlug | null = null,
): Promise<string> {
  let res: Response;
  try {
    res = await fetch(crmModuleUrl(`${channelPath(channel, platform)}/export?range=${range}`), {
      headers: { Accept: "text/csv", ...crmModuleAuthHeaders() },
    });
  } catch {
    throw new AnalyticsRequestError("Couldn't reach the server. Check your connection.", 0);
  }
  if (res.status === 401) notifyModulesUnauthorized();
  if (!res.ok) {
    const json = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new AnalyticsRequestError(json?.message || "Couldn't export the report.", res.status);
  }
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const slug = platform ?? (channel === "website" ? "website" : "social-media");
  const filename = /filename="?([^";]+)"?/i.exec(disposition)?.[1] ?? `p23-${slug}-analytics-${range}.csv`;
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
