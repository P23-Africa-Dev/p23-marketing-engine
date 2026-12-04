"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getAuthTokenFromDocument } from "@/lib/auth/session";
import { hasActiveApiSession } from "@/lib/auth/support-session";
import { invalidateCrmAfterMutation, queryKeys } from "@/lib/query-keys";
import {
  bulkUpdateLeads,
  checkLeadDuplicate,
  createLeadActivityEvent,
  getLeadTimeline,
} from "@/lib/api/crm-mvp";
import type { ActivityEvent, CreateActivityPayload } from "@/lib/api/contracts/crm-activity";

export function useLeadDuplicateCheck(email?: string, phone?: string, enabled = true) {
  const token = typeof window !== "undefined" ? getAuthTokenFromDocument() : "";
  const trimmedEmail = email?.trim() ?? "";
  const trimmedPhone = phone?.trim() ?? "";
  const hasInput = Boolean(trimmedEmail.length >= 5 || trimmedPhone.replace(/\D+/g, "").length >= 7);

  return useQuery({
    queryKey: queryKeys.crm.duplicateCheck(trimmedEmail, trimmedPhone),
    queryFn: () => checkLeadDuplicate({ email: trimmedEmail, phone: trimmedPhone }, token),
    enabled: enabled && hasActiveApiSession(token) && hasInput,
    staleTime: 1000 * 30,
  });
}

export function useLeadTimeline(leadId: number | string | null | undefined) {
  const token = typeof window !== "undefined" ? getAuthTokenFromDocument() : "";

  return useQuery({
    queryKey: queryKeys.crm.timeline(leadId ?? "none"),
    queryFn: () => getLeadTimeline(leadId!, token),
    enabled: hasActiveApiSession(token) && Boolean(leadId),
    staleTime: 1000 * 30,
  });
}

export function useCreateLeadActivityEvent(leadId: number | string, actorName = "You") {
  const queryClient = useQueryClient();
  const token = typeof window !== "undefined" ? getAuthTokenFromDocument() : "";

  return useMutation({
    mutationFn: (payload: CreateActivityPayload) =>
      createLeadActivityEvent(leadId, payload, token, actorName),
    onMutate: async (payload) => {
      const timelineKey = queryKeys.crm.timeline(leadId);
      await queryClient.cancelQueries({ queryKey: timelineKey });

      const previousTimeline = queryClient.getQueryData<ActivityEvent[]>(timelineKey);
      const now = new Date().toISOString();
      const optimisticEvent: ActivityEvent = {
        id: `optimistic-${Date.now()}`,
        lead_id: Number(leadId),
        type: payload.type,
        actor_name: actorName,
        summary: payload.summary,
        due_at: payload.due_at ?? null,
        metadata: payload.metadata ?? null,
        created_at: now,
      };

      queryClient.setQueryData<ActivityEvent[]>(timelineKey, (old = []) => [
        optimisticEvent,
        ...old,
      ]);

      // Optimistically clear is_inactive and bump last_activity_at on cached lead detail
      queryClient.setQueriesData<Record<string, unknown>>(
        { queryKey: ["crm", "lead"] },
        (old) => {
          if (!old || String(old.id) !== String(leadId)) return old;
          return {
            ...old,
            last_activity_at: now,
            updated_at: now,
            is_inactive: false,
          };
        },
      );

      return { previousTimeline };
    },
    onError: (_err, _payload, context) => {
      if (context?.previousTimeline !== undefined) {
        queryClient.setQueryData(queryKeys.crm.timeline(leadId), context.previousTimeline);
      }
    },
    onSettled: () => {
      invalidateCrmAfterMutation(queryClient, {
        leadId,
        affectsTimeline: true,
        affectsAutomation: true,
        affectsAnalytics: true,
      });
    },
  });
}

export function useBulkUpdateLeads() {
  const queryClient = useQueryClient();
  const token = typeof window !== "undefined" ? getAuthTokenFromDocument() : "";

  return useMutation({
    mutationFn: (payload: {
      lead_ids: Array<number | string>;
      status?: string;
      assigned_to_user_id?: number | null;
    }) => bulkUpdateLeads(payload, token),
    onSuccess: () => {
      invalidateCrmAfterMutation(queryClient, {
        affectsAutomation: true,
        affectsAnalytics: true,
      });
    },
  });
}
