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
  /** settings: keys saved in Settings; server: from the server's env file; none: not set up. */
  source?: "settings" | "server" | "none";
  /** Masked, e.g. 1234…abcd. */
  clientId?: string | null;
  hasSecret?: boolean;
  options?: Record<string, string | null>;
  defaults?: Record<string, string | null>;
  check?: { status: "ok" | "warning"; message: string | null; at: string | null } | null;
  updatedBy?: string | null;
  updatedAt?: string | null;
  scopes?: string[];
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
  /** Counted in Analytics. Untracked accounts keep syncing but are left out. */
  tracked: boolean;
  activity?: SocialAccountActivity;
};

/** Whether the account did anything lately. quiet = true zeros, not a sync problem. */
export type SocialAccountActivity = {
  quiet: boolean;
  days: number;
  posts: number;
  views: number | null;
  lastPostAt: string | null;
  message: string | null;
};

export type SocialAccountsData = {
  providers: SocialProvider[];
  accounts: ConnectedSocialAccount[];
  /** Admins can hand the setup to a team member. */
  canAssign?: boolean;
  /** Set when an admin asked the current user to do the setup. */
  assignedToMe?: { by: string | null; note: string | null; at: string | null } | null;
};

export type SocialSetupAssignee = {
  userId: number;
  name: string | null;
  email: string | null;
  note: string | null;
  assignedBy: string | null;
  assignedAt: string | null;
};

export type SocialSetupCandidate = { userId: number; name: string; email: string };

export type SaveSocialAppInput = {
  provider: SocialProviderKey;
  client_id: string;
  client_secret?: string;
  options?: Record<string, string>;
};

export type SaveSocialAppResult = { provider: SocialProviderKey; check: { status: "ok" | "warning"; message: string }; reconnect: number };

export class SocialAccountsError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "SocialAccountsError";
  }
}

async function request<T>(path: string, method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" = "GET", body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(crmModuleUrl(path), {
      method,
      headers: {
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...crmModuleAuthHeaders(),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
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
  return (json.message ? Object.assign(json.data ?? {}, { message: json.message }) : json.data) as T;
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

/** Count an account in Analytics, or leave it out. */
export function useSetSocialAccountTracked() {
  const qc = useQueryClient();
  return useMutation<{ id: number; tracked: boolean; message?: string }, SocialAccountsError, { id: number; tracked: boolean }>({
    mutationFn: ({ id, tracked }) => request(`/social-accounts/${id}`, "PATCH", { tracked }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: KEY });
      void qc.invalidateQueries({ queryKey: ["analytics"] });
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

/** Saves (and checks) a platform's app keys. A blank secret keeps the saved one. */
export function useSaveSocialApp() {
  const qc = useQueryClient();
  return useMutation<SaveSocialAppResult & { message?: string }, SocialAccountsError, SaveSocialAppInput>({
    mutationFn: ({ provider, ...body }) => request(`/social-accounts/apps/${provider}`, "PUT", body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: KEY });
    },
  });
}

export function useRemoveSocialApp() {
  const qc = useQueryClient();
  return useMutation<{ source: string; reconnect: number; message?: string }, SocialAccountsError, SocialProviderKey>({
    mutationFn: (provider) => request(`/social-accounts/apps/${provider}`, "DELETE"),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: KEY });
    },
  });
}

const ASSIGNEES_KEY = ["social-accounts", "assignees"] as const;

export function useSocialSetupAssignees(enabled = true) {
  return useQuery<{ assignees: SocialSetupAssignee[]; candidates: SocialSetupCandidate[] }, SocialAccountsError>({
    queryKey: ASSIGNEES_KEY,
    queryFn: () => request("/social-accounts/assignees"),
    enabled,
    retry: (count, error) => ![401, 403].includes(error.status) && count < 2,
  });
}

/** Admins hand the setup to a team member, who is emailed. */
export function useAssignSocialSetup() {
  const qc = useQueryClient();
  return useMutation<{ message?: string }, SocialAccountsError, { user_id: number; note?: string }>({
    mutationFn: (body) => request("/social-accounts/assignees", "POST", body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ASSIGNEES_KEY });
    },
  });
}

export function useUnassignSocialSetup() {
  const qc = useQueryClient();
  return useMutation<{ message?: string }, SocialAccountsError, number>({
    mutationFn: (userId) => request(`/social-accounts/assignees/${userId}`, "DELETE"),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ASSIGNEES_KEY });
    },
  });
}
