"use client";

import { crmModuleAuthHeaders, crmModuleUrl } from "@/lib/api/crm-module-request";
import { notifyModulesUnauthorized } from "@/lib/sales-engine/modules-transport";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

/** Settings → Business rules (backend/app/Support/Settings/SettingsRegistry.php). */

export type RuleFieldType =
  | "int"
  | "money"
  | "bool"
  | "select"
  | "multiselect"
  | "list"
  | "number_map"
  | "text_map"
  | "list_map"
  | "label_colors"
  | "engines";

export type RuleHint = { what: string; how: string };

export type RuleField = {
  key: string;
  type: RuleFieldType;
  label: string;
  hint: RuleHint;
  note?: string;
  unit?: string;
  min?: number;
  max?: number;
  step?: number | "any";
  options?: { value: string; label: string }[];
  ordered?: boolean;
  keys?: { key: string; label: string }[];
  allowAdd?: boolean;
  addLabel?: string;
  placeholder?: string;
  itemPattern?: string | null;
  keyPattern?: string | null;
  value: unknown;
  default: unknown;
  customised: boolean;
};

export type RecalcStatus = { task: string; label: string; state: "idle" | "queued" | "running" | "done" | "failed"; at: string | null; message: string | null };

export type RuleGroup = {
  id: string;
  title: string;
  description: string;
  icon: string;
  recalc: RecalcStatus[];
  lastChange: { by: string | null; at: string | null } | null;
  fields: RuleField[];
};

export type RuleSettingsData = { canEdit: boolean; groups: RuleGroup[] };

export type RuleChange = { id: number; group: string; key: string; label: string; old: unknown; new: unknown; by: string | null; at: string | null };

export class RuleSettingsError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly fieldErrors: Record<string, string> = {},
  ) {
    super(message);
    this.name = "RuleSettingsError";
  }
}

async function request<T>(path: string, method: "GET" | "PUT" | "POST" = "GET", body?: unknown): Promise<{ data: T; message: string }> {
  let res: Response;
  try {
    res = await fetch(crmModuleUrl(path), {
      method,
      headers: { Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}), ...crmModuleAuthHeaders() },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new RuleSettingsError("Couldn't reach the server. Check your connection.", 0);
  }
  if (res.status === 401) notifyModulesUnauthorized();
  const json = (await res.json().catch(() => null)) as
    | { success?: boolean; message?: string; data?: T; errors?: Record<string, string[]> }
    | null;
  if (!res.ok || !json?.success) {
    const fieldErrors = Object.fromEntries(Object.entries(json?.errors ?? {}).map(([k, v]) => [k, v[0] ?? ""]));
    const first = Object.values(fieldErrors)[0];
    throw new RuleSettingsError(
      res.status === 403 ? "Only admins can change business rules." : first || json?.message || "Request failed.",
      res.status,
      fieldErrors,
    );
  }
  return { data: json.data as T, message: json.message ?? "" };
}

export const RULE_SETTINGS_KEY = ["settings", "rules"] as const;

export function useRuleSettings() {
  return useQuery({
    queryKey: RULE_SETTINGS_KEY,
    queryFn: async () => (await request<RuleSettingsData>("/settings/rules")).data,
    staleTime: 30_000,
    // While a recalculation runs, check back so the status line updates.
    refetchInterval: (query) =>
      query.state.data?.groups.some((g) => g.recalc.some((r) => r.state === "queued" || r.state === "running")) ? 5000 : false,
  });
}

export function useRuleChanges(group: string, enabled: boolean) {
  return useQuery({
    queryKey: [...RULE_SETTINGS_KEY, "changes", group],
    queryFn: async () => (await request<RuleChange[]>(`/settings/rules/changes?group=${encodeURIComponent(group)}`)).data,
    enabled,
  });
}

function useAfterSave() {
  const qc = useQueryClient();
  return (data: RuleSettingsData) => {
    qc.setQueryData(RULE_SETTINGS_KEY, { ...data, canEdit: true });
    qc.invalidateQueries({ queryKey: [...RULE_SETTINGS_KEY, "changes"] });
    // Reports are built from these rules.
    qc.invalidateQueries({ queryKey: ["analytics"] });
    qc.invalidateQueries({ queryKey: ["executive-dashboard"] });
  };
}

export function useSaveRuleGroup() {
  const after = useAfterSave();
  return useMutation({
    mutationFn: ({ group, values }: { group: string; values: Record<string, unknown> }) =>
      request<RuleSettingsData & { changed: number }>(`/settings/rules/${group}`, "PUT", { values }),
    onSuccess: ({ data }) => after(data),
  });
}

export function useResetRuleGroup() {
  const after = useAfterSave();
  return useMutation({
    mutationFn: (group: string) => request<RuleSettingsData & { changed: number }>(`/settings/rules/${group}/reset`, "POST"),
    onSuccess: ({ data }) => after(data),
  });
}
