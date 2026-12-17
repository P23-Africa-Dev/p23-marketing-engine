import type { QueryClient } from "@tanstack/react-query";

export const queryKeys = {
  members: {
    all: ["members"] as const,
    list: () => [...queryKeys.members.all, "list"] as const,
  },
  invitations: {
    all: ["invitations"] as const,
    list: () => [...queryKeys.invitations.all, "list"] as const,
  },
  analytics: {
    all: ["analytics"] as const,
    overview: () => [...queryKeys.analytics.all, "overview"] as const,
    sources: (range?: { from: string; to: string }, touch: string = "first") =>
      [...queryKeys.analytics.all, "sources", range, touch] as const,
  },
  duplicates: {
    all: ["duplicates"] as const,
    list: () => [...queryKeys.duplicates.all, "list"] as const,
  },
  customers: {
    all: ["customers"] as const,
    list: (filters?: Record<string, unknown>) => ["customers", "list", filters] as const,
    overview: (periodDays?: number) => ["customers", "overview", periodDays] as const,
    detail: (id: number | string) => ["customers", "detail", String(id)] as const,
    timeline: (id: number | string) => ["customers", "timeline", String(id)] as const,
    owners: () => ["customers", "owners"] as const,
  },
  crm: {
    all: ["crm"] as const,
    leads: (filters?: Record<string, unknown>) =>
      [...queryKeys.crm.all, "leads", filters] as const,
    lead: (id: number | string) =>
      [...queryKeys.crm.all, "lead", String(id)] as const,
    timeline: (leadId: number | string) =>
      [...queryKeys.crm.all, "timeline", String(leadId)] as const,
    pipeline: (filters?: Record<string, unknown>) =>
      [...queryKeys.crm.all, "pipeline", filters] as const,
    pipelines: (companyId?: number | string) =>
      [...queryKeys.crm.all, "pipelines", companyId] as const,
    assignees: (companyId?: number | string) =>
      [...queryKeys.crm.all, "assignees", companyId] as const,
    duplicateCheck: (email?: string, phone?: string) =>
      [...queryKeys.crm.all, "duplicate-check", email ?? "", phone ?? ""] as const,
    automation: {
      all: ["crm", "automation"] as const,
      dashboard: () => ["crm", "automation", "dashboard"] as const,
      settings: () => ["crm", "automation", "settings"] as const,
    },
    analytics: (filters?: Record<string, unknown>) =>
      [...queryKeys.crm.all, "analytics", filters] as const,
  },
};

export function invalidateCrmAfterMutation(
  queryClient: QueryClient,
  options?: {
    leadId?: number | string;
    affectsTimeline?: boolean;
    affectsAutomation?: boolean;
    affectsAnalytics?: boolean;
  },
) {
  void queryClient.invalidateQueries({ queryKey: ["crm", "leads"] });
  void queryClient.invalidateQueries({ queryKey: ["crm", "pipeline"] });

  if (options?.leadId != null) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.crm.lead(options.leadId) });
    if (options.affectsTimeline) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.crm.timeline(options.leadId) });
    }
  }
  if (options?.affectsAutomation !== false) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.crm.automation.all });
  }
  if (options?.affectsAnalytics !== false) {
    void queryClient.invalidateQueries({ queryKey: ["crm", "analytics"] });
    // The CRM page's stat cards.
    void queryClient.invalidateQueries({ queryKey: ["crm", "leads-analytics"] });
    void queryClient.invalidateQueries({ queryKey: ["crm", "leads-trend"] });
  }
}
