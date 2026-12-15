"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getModulesToken } from "@/lib/sales-engine/modules-transport";
import { getAuthTokenFromDocument } from "@/lib/auth/session";
import {
  whatsappApi,
  type ConversationFilter,
  type SendWhatsAppPayload,
  type WhatsAppSettingsUpdate,
} from "@/lib/api/whatsapp";

/** An open chat checks for replies this often. */
export const WHATSAPP_THREAD_POLL_MS = 5_000;
/** The inbox list and unread badge refresh this often. */
export const WHATSAPP_LIST_POLL_MS = 20_000;

export const WHATSAPP_KEYS = {
  all: ["whatsapp"] as const,
  status: ["whatsapp", "status"] as const,
  settings: ["whatsapp", "settings"] as const,
  conversations: (filter: ConversationFilter, q: string) => ["whatsapp", "conversations", filter, q] as const,
  thread: (id: number) => ["whatsapp", "thread", id] as const,
  lead: (leadId: number | string) => ["whatsapp", "lead", String(leadId)] as const,
};

function signedIn(): boolean {
  return Boolean(getModulesToken() || getAuthTokenFromDocument());
}

export function useWhatsAppStatus(options?: { poll?: boolean }) {
  return useQuery({
    queryKey: WHATSAPP_KEYS.status,
    queryFn: whatsappApi.status,
    enabled: signedIn(),
    refetchInterval: options?.poll ? WHATSAPP_LIST_POLL_MS : false,
    staleTime: 15_000,
  });
}

export function useWhatsAppSettings() {
  return useQuery({ queryKey: WHATSAPP_KEYS.settings, queryFn: whatsappApi.settings, enabled: signedIn() });
}

export function useUpdateWhatsAppSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: WhatsAppSettingsUpdate) => whatsappApi.updateSettings(body),
    onSuccess: (response) => {
      queryClient.setQueryData(WHATSAPP_KEYS.settings, response.data);
      void queryClient.invalidateQueries({ queryKey: WHATSAPP_KEYS.status });
    },
  });
}

export function useWhatsAppTemplateActions() {
  const queryClient = useQueryClient();
  const onSuccess = (response: { data: unknown }) => {
    queryClient.setQueryData(WHATSAPP_KEYS.settings, response.data);
  };
  return {
    sync: useMutation({ mutationFn: whatsappApi.syncTemplates, onSuccess }),
    createStarter: useMutation({ mutationFn: whatsappApi.createStarterTemplate, onSuccess }),
  };
}

export function useWhatsAppConversations(filter: ConversationFilter, q: string) {
  return useQuery({
    queryKey: WHATSAPP_KEYS.conversations(filter, q),
    queryFn: () => whatsappApi.conversations(filter, q),
    enabled: signedIn(),
    refetchInterval: WHATSAPP_LIST_POLL_MS,
    placeholderData: (previous) => previous,
  });
}

export function useWhatsAppThread(id: number | null) {
  return useQuery({
    queryKey: WHATSAPP_KEYS.thread(id ?? 0),
    queryFn: () => whatsappApi.thread(id!),
    enabled: signedIn() && Boolean(id),
    refetchInterval: id ? WHATSAPP_THREAD_POLL_MS : false,
  });
}

export function useLeadWhatsApp(leadId: number | string | null | undefined) {
  return useQuery({
    queryKey: WHATSAPP_KEYS.lead(leadId ?? ""),
    queryFn: () => whatsappApi.forLead(leadId!),
    enabled: signedIn() && Boolean(leadId),
    refetchInterval: leadId ? WHATSAPP_THREAD_POLL_MS : false,
  });
}

/** Send in an existing chat, or start one from a lead (template). */
export function useSendWhatsApp(target: { conversationId?: number | null; leadId?: number | string | null }) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: SendWhatsAppPayload) =>
      target.conversationId
        ? whatsappApi.send(target.conversationId, payload)
        : whatsappApi.startForLead(target.leadId!, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: WHATSAPP_KEYS.all });
    },
  });
}

export function useMarkWhatsAppRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => whatsappApi.markRead(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["whatsapp", "conversations"] });
      void queryClient.invalidateQueries({ queryKey: WHATSAPP_KEYS.status });
    },
  });
}

export function useCreateLeadFromWhatsApp() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => whatsappApi.createLead(id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: WHATSAPP_KEYS.all }),
  });
}
