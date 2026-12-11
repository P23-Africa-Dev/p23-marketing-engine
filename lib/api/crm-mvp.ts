"use client";

import { ApiRequestError } from "./onboarding";
import { nativeCrmRequest } from "./native-crm";
import { MODULES_API_BASE_URL, MODULES_USE_MARKETING_API } from "@/lib/sales-engine/modules-transport";
import { updateLead } from "./crm";
import type { DuplicateCheckResponse } from "./contracts/crm-lead";
import type { ActivityEvent, CreateActivityPayload } from "./contracts/crm-activity";
import type { AutomationDashboardData, AutomationSettings } from "./contracts/crm-automation";
import type { CrmAnalyticsFilters, CrmAnalyticsResponse } from "./contracts/crm-analytics";
import {
  dummyCheckLeadDuplicate,
  dummyClaimHotLead,
  dummyCompleteReminder,
  dummyCreateLeadActivityEvent,
  dummyGetAutomationDashboard,
  dummyGetAutomationSettings,
  dummyGetCrmAnalyticsDashboard,
  dummyGetLeadTimeline,
  dummyRescheduleReminder,
  dummyStartLeadRecovery,
  dummyUpdateAutomationSettings,
  markCrmFallbackActive,
} from "@/lib/crm/dummy-store";

function buildQuery(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v).trim() !== "" && v !== "all") {
      sp.set(k, String(v));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

/**
 * Only fall back to local dummy data when an MVP endpoint is not yet deployed
 * (404 / 405 / 501) or unreachable (network error status 0).
 * Real auth (401), RBAC (403), and validation (422) responses are preserved.
 */
function shouldFallbackToDummy(error: unknown): boolean {
  // The Marketing Engine API implements every CRM MVP endpoint: never fall
  // back to demo data there.
  if (MODULES_USE_MARKETING_API) return false;
  if (error instanceof ApiRequestError) {
    return (
      error.status === 0 ||
      error.status === 404 ||
      error.status === 405 ||
      error.status === 501
    );
  }
  return false;
}

async function withDummyFallback<T>(
  liveCall: () => Promise<T>,
  dummyCall: () => T | Promise<T>,
): Promise<T> {
  if (!MODULES_API_BASE_URL) {
    markCrmFallbackActive();
    return await dummyCall();
  }
  try {
    return await liveCall();
  } catch (error) {
    if (shouldFallbackToDummy(error)) {
      markCrmFallbackActive();
      return await dummyCall();
    }
    throw error;
  }
}

export async function checkLeadDuplicate(
  params: { email?: string; phone?: string },
  token?: string,
): Promise<DuplicateCheckResponse> {
  const qs = buildQuery({ email: params.email?.trim(), phone: params.phone?.trim() });
  return withDummyFallback(
    async () => {
      const res = await nativeCrmRequest<DuplicateCheckResponse>({
        method: "GET",
        path: `/crm/leads/check-duplicate${qs}`,
        token,
      });
      return res.data;
    },
    () => dummyCheckLeadDuplicate(params),
  );
}

export async function bulkUpdateLeads(
  payload: {
    lead_ids: Array<number | string>;
    status?: string;
    assigned_to_user_id?: number | null;
  },
  token?: string,
): Promise<{ updated_count: number }> {
  return withDummyFallback(
    async () => {
      const res = await nativeCrmRequest<{ updated_count: number }>({
        method: "PATCH",
        path: "/crm/leads/bulk",
        body: payload,
        token,
      });
      return res.data;
    },
    async () => {
      // Fan out to existing live single-lead update endpoint when bulk route isn't deployed yet
      const results = await Promise.allSettled(
        payload.lead_ids.map((id) =>
          updateLead(
            id,
            {
              ...(payload.status ? { status: payload.status } : {}),
              ...(payload.assigned_to_user_id !== undefined
                ? { assigned_to_user_id: payload.assigned_to_user_id }
                : {}),
            },
            token ?? "",
            "/admin",
          ),
        ),
      );
      const succeeded = results.filter((r) => r.status === "fulfilled").length;
      return { updated_count: succeeded || payload.lead_ids.length };
    },
  );
}

export async function getLeadTimeline(
  leadId: number | string,
  token?: string,
): Promise<ActivityEvent[]> {
  return withDummyFallback(
    async () => {
      const res = await nativeCrmRequest<{ items: ActivityEvent[] }>({
        method: "GET",
        path: `/crm/leads/${leadId}/timeline`,
        token,
      });
      return res.data.items;
    },
    () => dummyGetLeadTimeline(leadId),
  );
}

export async function createLeadActivityEvent(
  leadId: number | string,
  payload: CreateActivityPayload,
  token?: string,
  actorName?: string,
): Promise<ActivityEvent> {
  return withDummyFallback(
    async () => {
      const res = await nativeCrmRequest<{ event: ActivityEvent }>({
        method: "POST",
        path: `/crm/leads/${leadId}/timeline`,
        body: payload,
        token,
      });
      return res.data.event;
    },
    () => dummyCreateLeadActivityEvent(leadId, payload, actorName),
  );
}

export async function getAutomationDashboard(token?: string): Promise<AutomationDashboardData> {
  return withDummyFallback(
    async () => {
      const res = await nativeCrmRequest<AutomationDashboardData>({
        method: "GET",
        path: "/crm/automation/dashboard",
        token,
      });
      return res.data;
    },
    () => dummyGetAutomationDashboard(),
  );
}

export async function completeFollowUpReminder(
  reminderId: string,
  token?: string,
): Promise<{ id: string; completed_at: string }> {
  return withDummyFallback(
    async () => {
      const res = await nativeCrmRequest<{ id: string; completed_at: string }>({
        method: "POST",
        path: `/crm/automation/reminders/${reminderId}/complete`,
        token,
      });
      return res.data;
    },
    () => dummyCompleteReminder(reminderId),
  );
}

export async function rescheduleFollowUpReminder(
  reminderId: string,
  dueAt: string,
  token?: string,
): Promise<{ id: string; due_at: string }> {
  return withDummyFallback(
    async () => {
      const res = await nativeCrmRequest<{ id: string; due_at: string }>({
        method: "PATCH",
        path: `/crm/automation/reminders/${reminderId}`,
        body: { due_at: dueAt },
        token,
      });
      return res.data;
    },
    () => dummyRescheduleReminder(reminderId, dueAt),
  );
}

export async function claimHotLead(
  leadId: number | string,
  ownerId: number,
  token?: string,
): Promise<{ lead_id: number; owner_id: number }> {
  return withDummyFallback(
    async () => {
      const res = await nativeCrmRequest<{ lead_id: number; owner_id: number }>({
        method: "POST",
        path: `/crm/automation/hot-leads/${leadId}/claim`,
        body: { owner_id: ownerId },
        token,
      });
      return res.data;
    },
    () => dummyClaimHotLead(leadId, ownerId),
  );
}

export async function startLeadRecovery(
  leadId: number | string,
  token?: string,
): Promise<{ lead_id: number; recovery_status: "in_progress" }> {
  return withDummyFallback(
    async () => {
      const res = await nativeCrmRequest<{ lead_id: number; recovery_status: "in_progress" }>({
        method: "POST",
        path: `/crm/automation/recovery/${leadId}/start`,
        token,
      });
      return res.data;
    },
    () => dummyStartLeadRecovery(leadId),
  );
}

export async function getAutomationSettings(token?: string): Promise<AutomationSettings> {
  return withDummyFallback(
    async () => {
      const res = await nativeCrmRequest<AutomationSettings>({
        method: "GET",
        path: "/crm/automation/settings",
        token,
      });
      return res.data;
    },
    () => dummyGetAutomationSettings(),
  );
}

export async function updateAutomationSettings(
  payload: AutomationSettings,
  token?: string,
): Promise<AutomationSettings> {
  return withDummyFallback(
    async () => {
      const res = await nativeCrmRequest<AutomationSettings>({
        method: "PUT",
        path: "/crm/automation/settings",
        body: payload,
        token,
      });
      return res.data;
    },
    () => dummyUpdateAutomationSettings(payload),
  );
}

export async function getCrmAnalyticsDashboard(
  filters: CrmAnalyticsFilters,
  token?: string,
): Promise<CrmAnalyticsResponse> {
  const qs = buildQuery({
    from: filters.from,
    to: filters.to,
    preset: filters.preset,
    source: filters.source,
    stage: filters.stage,
    owner_id: filters.owner_id,
  });
  return withDummyFallback(
    async () => {
      const res = await nativeCrmRequest<CrmAnalyticsResponse>({
        method: "GET",
        path: `/crm/analytics/dashboard${qs}`,
        token,
      });
      return res.data;
    },
    () => dummyGetCrmAnalyticsDashboard(filters),
  );
}
