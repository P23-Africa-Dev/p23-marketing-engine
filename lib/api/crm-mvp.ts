"use client";

import { ApiRequestError } from "./onboarding";
import { nativeCrmRequest } from "./native-crm";
import { updateLead } from "./crm";
import type { DuplicateCheckResponse } from "./contracts/crm-lead";
import type { ActivityEvent, CreateActivityPayload } from "./contracts/crm-activity";
import type { AutomationDashboardData, AutomationSettings } from "./contracts/crm-automation";
import type { CrmAnalyticsFilters, CrmAnalyticsResponse } from "./contracts/crm-analytics";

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

export async function checkLeadDuplicate(
  params: { email?: string; phone?: string },
  token?: string,
): Promise<DuplicateCheckResponse> {
  const qs = buildQuery({ email: params.email?.trim(), phone: params.phone?.trim() });
  const res = await nativeCrmRequest<DuplicateCheckResponse>({
    method: "GET",
    path: `/crm/leads/check-duplicate${qs}`,
    token,
  });
  return res.data;
}

export async function bulkUpdateLeads(
  payload: {
    lead_ids: Array<number | string>;
    status?: string;
    assigned_to_user_id?: number | null;
  },
  token?: string,
): Promise<{ updated_count: number }> {
  const res = await nativeCrmRequest<{ updated_count: number }>({
    method: "PATCH",
    path: "/crm/leads/bulk",
    body: payload,
    token,
  });
  return res.data;
}

export async function getLeadTimeline(
  leadId: number | string,
  token?: string,
): Promise<ActivityEvent[]> {
  const res = await nativeCrmRequest<{ items: ActivityEvent[] }>({
    method: "GET",
    path: `/crm/leads/${leadId}/timeline`,
    token,
  });
  return res.data.items;
}

export async function createLeadActivityEvent(
  leadId: number | string,
  payload: CreateActivityPayload,
  token?: string,
  actorName?: string,
): Promise<ActivityEvent> {
  const res = await nativeCrmRequest<{ event: ActivityEvent }>({
    method: "POST",
    path: `/crm/leads/${leadId}/timeline`,
    body: payload,
    token,
  });
  return res.data.event;
}

export async function getAutomationDashboard(token?: string): Promise<AutomationDashboardData> {
  const res = await nativeCrmRequest<AutomationDashboardData>({
    method: "GET",
    path: "/crm/automation/dashboard",
    token,
  });
  return res.data;
}

export async function completeFollowUpReminder(
  reminderId: string,
  token?: string,
): Promise<{ id: string; completed_at: string }> {
  const res = await nativeCrmRequest<{ id: string; completed_at: string }>({
    method: "POST",
    path: `/crm/automation/reminders/${reminderId}/complete`,
    token,
  });
  return res.data;
}

export async function rescheduleFollowUpReminder(
  reminderId: string,
  dueAt: string,
  token?: string,
): Promise<{ id: string; due_at: string }> {
  const res = await nativeCrmRequest<{ id: string; due_at: string }>({
    method: "PATCH",
    path: `/crm/automation/reminders/${reminderId}`,
    body: { due_at: dueAt },
    token,
  });
  return res.data;
}

export async function claimHotLead(
  leadId: number | string,
  ownerId: number,
  token?: string,
): Promise<{ lead_id: number; owner_id: number }> {
  const res = await nativeCrmRequest<{ lead_id: number; owner_id: number }>({
    method: "POST",
    path: `/crm/automation/hot-leads/${leadId}/claim`,
    body: { owner_id: ownerId },
    token,
  });
  return res.data;
}

export async function startLeadRecovery(
  leadId: number | string,
  token?: string,
): Promise<{ lead_id: number; recovery_status: "in_progress" }> {
  const res = await nativeCrmRequest<{ lead_id: number; recovery_status: "in_progress" }>({
    method: "POST",
    path: `/crm/automation/recovery/${leadId}/start`,
    token,
  });
  return res.data;
}

export async function getAutomationSettings(token?: string): Promise<AutomationSettings> {
  const res = await nativeCrmRequest<AutomationSettings>({
    method: "GET",
    path: "/crm/automation/settings",
    token,
  });
  return res.data;
}

export async function updateAutomationSettings(
  payload: AutomationSettings,
  token?: string,
): Promise<AutomationSettings> {
  const res = await nativeCrmRequest<AutomationSettings>({
    method: "PUT",
    path: "/crm/automation/settings",
    body: payload,
    token,
  });
  return res.data;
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
  const res = await nativeCrmRequest<CrmAnalyticsResponse>({
    method: "GET",
    path: `/crm/analytics/dashboard${qs}`,
    token,
  });
  return res.data;
}
