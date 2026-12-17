"use client";

import { crmModuleAuthHeaders, crmModuleUrl } from "@/lib/api/crm-module-request";
import { notifyModulesUnauthorized } from "@/lib/sales-engine/modules-transport";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export type SocialProviderKey = "meta" | "google" | "linkedin" | "x" | "tiktok";

export type SocialProvider = {
  key: SocialProviderKey;
  label: string;
  platforms: string[];
  configured: boolean;
  callbackUrl: string;
};

export type SocialAccountStatus = "connected" | "reconnect" | "error";

export type ConnectedSocialAccount = {
  id: number;
  provider: SocialProviderKey;
  platform: string;
  name: string | null;
  handle: string | null;
  url: string | null;
  status: SocialAccountStatus;
  lastSyncedAt: string | null;
  lastError: string | null;
  tokenExpiresAt: string | null;
  connectedBy: string | null;
  connectedAt: string | null;
};

export type SocialAccountsData = { providers: SocialProvider[]; accounts: ConnectedSocialAccount[] };

export class SocialAccountsError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "SocialAccountsError";
  }
}

async function request<T>(path: string, method: "GET" | "POST" | "DELETE" = "GET"): Promise<T> {
  let res: Response;
  try {
    res = await fetch(crmModuleUrl(path), { method, headers: { Accept: "application/json", ...crmModuleAuthHeaders() } });
  } catch {
    throw new SocialAccountsError("Couldn't reach the server. Check your connection.", 0);
  }
  if (res.status === 401) notifyModulesUnauthorized();
  const json = (await res.json().catch(() => null)) as
    | { success?: boolean; message?: string; data?: T; errors?: Record<string, string[]> }
    | null;
  if (!res.ok || !json?.success) {
    const first = json?.errors ? Object.values(json.errors).flat()[0] : undefined;
    throw new SocialAccountsError(
      first || json?.message || (res.status === 403 ? "Only admins can manage connected accounts." : "Request failed."),
      res.status,
    );
  }
  return json.data as T;
}

const KEY = ["social-accounts"] as const;

export function useSocialAccounts(enabled = true) {
  return useQuery<SocialAccountsData, SocialAccountsError>({
    queryKey: KEY,
    queryFn: () => request<SocialAccountsData>("/social-accounts"),
    enabled,
    retry: (count, error) => ![401, 403].includes(error.status) && count < 2,
    // While a first sync is running, check back so the status and figures appear.
    refetchInterval: (query) =>
      query.state.data?.accounts.some((a) => a.status === "connected" && !a.lastSyncedAt) ? 15_000 : false,
  });
}

/** Sends the browser to the platform's consent screen. */
export function useConnectSocialProvider() {
  return useMutation<{ authorization_url: string }, SocialAccountsError, SocialProviderKey>({
    mutationFn: (provider) => request(`/social-accounts/oauth/${provider}/authorize`),
    onSuccess: (data) => {
      window.location.assign(data.authorization_url);
    },
  });
}

export function useSyncSocialAccount() {
  const qc = useQueryClient();
  return useMutation<unknown, SocialAccountsError, number>({
    mutationFn: (id) => request(`/social-accounts/${id}/sync`, "POST"),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: KEY });
    },
  });
}

export function useDisconnectSocialAccount() {
  const qc = useQueryClient();
  return useMutation<unknown, SocialAccountsError, number>({
    mutationFn: (id) => request(`/social-accounts/${id}`, "DELETE"),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: KEY });
      void qc.invalidateQueries({ queryKey: ["analytics"] });
    },
  });
}
