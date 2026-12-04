"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getAuthTokenFromDocument } from "@/lib/auth/session";
import { hasActiveApiSession } from "@/lib/auth/support-session";
import { invalidateCrmAfterMutation, queryKeys } from "@/lib/query-keys";
import {
  claimHotLead,
  completeFollowUpReminder,
  getAutomationDashboard,
  getAutomationSettings,
  rescheduleFollowUpReminder,
  startLeadRecovery,
  updateAutomationSettings,
} from "@/lib/api/crm-mvp";
import type {
  AutomationDashboardData,
  AutomationSettings,
} from "@/lib/api/contracts/crm-automation";

export function useCrmAutomationDashboard() {
  const token = typeof window !== "undefined" ? getAuthTokenFromDocument() : "";

  return useQuery({
    queryKey: queryKeys.crm.automation.dashboard(),
    queryFn: () => getAutomationDashboard(token),
    enabled: hasActiveApiSession(token),
    refetchInterval: 30_000,
    staleTime: 15_000,
  });
}

export function useCompleteReminder() {
  const queryClient = useQueryClient();
  const token = typeof window !== "undefined" ? getAuthTokenFromDocument() : "";

  return useMutation({
    mutationFn: (reminderId: string) => completeFollowUpReminder(reminderId, token),
    onMutate: async (reminderId) => {
      const key = queryKeys.crm.automation.dashboard();
      await queryClient.cancelQueries({ queryKey: key });
      const prev = queryClient.getQueryData<AutomationDashboardData>(key);
      if (prev) {
        const nextReminders = prev.reminders.filter((r) => r.id !== reminderId);
        queryClient.setQueryData<AutomationDashboardData>(key, {
          ...prev,
          reminders: nextReminders,
          counts: {
            ...prev.counts,
            overdue_reminders: nextReminders.filter((r) => r.bucket === "overdue").length,
            due_today_reminders: nextReminders.filter((r) => r.bucket === "due_today").length,
          },
        });
      }
      return { prev };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(queryKeys.crm.automation.dashboard(), ctx.prev);
      }
    },
    onSettled: () => {
      invalidateCrmAfterMutation(queryClient, {
        affectsAutomation: true,
        affectsAnalytics: true,
      });
    },
  });
}

export function useRescheduleReminder() {
  const queryClient = useQueryClient();
  const token = typeof window !== "undefined" ? getAuthTokenFromDocument() : "";

  return useMutation({
    mutationFn: ({ reminderId, dueAt }: { reminderId: string; dueAt: string }) =>
      rescheduleFollowUpReminder(reminderId, dueAt, token),
    onSettled: () => {
      invalidateCrmAfterMutation(queryClient, { affectsAutomation: true });
    },
  });
}

export function useClaimHotLead() {
  const queryClient = useQueryClient();
  const token = typeof window !== "undefined" ? getAuthTokenFromDocument() : "";

  return useMutation({
    mutationFn: ({ leadId, ownerId }: { leadId: number | string; ownerId: number }) =>
      claimHotLead(leadId, ownerId, token),
    onSettled: (_data, _err, vars) => {
      invalidateCrmAfterMutation(queryClient, {
        leadId: vars.leadId,
        affectsAutomation: true,
      });
    },
  });
}

export function useStartLeadRecovery() {
  const queryClient = useQueryClient();
  const token = typeof window !== "undefined" ? getAuthTokenFromDocument() : "";

  return useMutation({
    mutationFn: (leadId: number | string) => startLeadRecovery(leadId, token),
    onMutate: async (leadId) => {
      const key = queryKeys.crm.automation.dashboard();
      await queryClient.cancelQueries({ queryKey: key });
      const prev = queryClient.getQueryData<AutomationDashboardData>(key);
      if (prev) {
        const nextQueue = prev.recovery_queue.map((item) =>
          String(item.lead_id) === String(leadId)
            ? { ...item, recovery_status: "in_progress" as const }
            : item,
        );
        queryClient.setQueryData<AutomationDashboardData>(key, {
          ...prev,
          recovery_queue: nextQueue,
          counts: {
            ...prev.counts,
            eligible_recovery: nextQueue.filter((i) => i.recovery_status === "eligible").length,
          },
        });
      }
      return { prev };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(queryKeys.crm.automation.dashboard(), ctx.prev);
      }
    },
    onSettled: (_data, _err, leadId) => {
      invalidateCrmAfterMutation(queryClient, {
        leadId,
        affectsTimeline: true,
        affectsAutomation: true,
        affectsAnalytics: true,
      });
    },
  });
}

export function useCrmAutomationSettings(enabled = true) {
  const token = typeof window !== "undefined" ? getAuthTokenFromDocument() : "";

  return useQuery({
    queryKey: queryKeys.crm.automation.settings(),
    queryFn: () => getAutomationSettings(token),
    enabled: enabled && hasActiveApiSession(token),
    staleTime: 1000 * 60 * 5,
  });
}

export function useUpdateCrmAutomationSettings() {
  const queryClient = useQueryClient();
  const token = typeof window !== "undefined" ? getAuthTokenFromDocument() : "";

  return useMutation({
    mutationFn: (payload: AutomationSettings) => updateAutomationSettings(payload, token),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.crm.automation.settings(), updated);
      invalidateCrmAfterMutation(queryClient, { affectsAutomation: true });
    },
  });
}
