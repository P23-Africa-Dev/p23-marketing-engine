"use client";

import { apiRequest } from "./crm-module-request";

export type WhatsAppReachability = "unknown" | "reachable" | "not_on_whatsapp";

export type WhatsAppMessageStatus =
  | "queued"
  | "sending"
  | "sent"
  | "delivered"
  | "read"
  | "failed"
  | "received";

export type WhatsAppConversation = {
  id: number;
  wa_id: string;
  phone: string;
  name: string;
  profile_name: string | null;
  lead: { id: number; name: string; company_name: string | null; status: string } | null;
  assigned_user_id: number | null;
  assignee_name: string | null;
  reachability: WhatsAppReachability;
  opted_out: boolean;
  opt_in_source: string | null;
  window_open: boolean;
  window_closes_at: string | null;
  last_message_preview: string | null;
  last_message_at: string | null;
  unread_count: number;
  status: "open" | "closed";
};

export type WhatsAppMessage = {
  id: number;
  direction: "in" | "out";
  type: string;
  body: string | null;
  template_name: string | null;
  status: WhatsAppMessageStatus;
  error_message: string | null;
  trigger: "greeting" | "manual" | "outreach" | "system" | null;
  sender_name: string | null;
  media: {
    mime: string | null;
    filename: string | null;
    size: number | null;
    voice: boolean;
    url: string | null;
    pending: boolean;
    error: string | null;
  } | null;
  created_at: string | null;
  sent_at: string | null;
  delivered_at: string | null;
  read_at: string | null;
};

export type WhatsAppThread = {
  conversation: WhatsAppConversation;
  messages: WhatsAppMessage[];
  has_more: boolean;
};

export type WhatsAppTemplate = {
  id: number;
  name: string;
  language: string;
  category: string | null;
  status: string;
  body: string;
  buttons: string[];
  variable_count: number;
  sendable: boolean;
  rejected_reason: string | null;
};

export type WhatsAppVariableField = { key: string; label: string; sample: string };

export type WhatsAppSettings = {
  configured: boolean;
  can_manage: boolean;
  greeting_enabled: boolean;
  greeting_template_id: number | null;
  greeting_variable_map: Record<string, string>;
  greeting_sources: string[];
  notify_rep_on_reply: boolean;
  paused: boolean;
  paused_reason: string | null;
  starter_template_name: string;
  templates: WhatsAppTemplate[];
  variable_fields: WhatsAppVariableField[];
  sources: Array<{ key: string; label: string }>;
};

export type WhatsAppStatus = {
  configured: boolean;
  can_manage: boolean;
  number: {
    display_phone_number: string | null;
    verified_name: string | null;
    quality_rating: string | null;
    messaging_limit_tier: string | null;
    error: string | null;
  } | null;
  greeting_enabled: boolean;
  paused: boolean;
  paused_reason: string | null;
  stats: { welcomes_today: number; welcomes_7d: number; replies_7d: number };
  unread: number;
};

export type WhatsAppSettingsUpdate = Partial<{
  greeting_enabled: boolean;
  greeting_template_id: number | null;
  greeting_variable_map: Record<string, string>;
  greeting_sources: string[];
  notify_rep_on_reply: boolean;
  resume: boolean;
}>;

export type LeadWhatsApp = {
  configured: boolean;
  phone: string | null;
  phone_valid: boolean;
  lead_fields: Record<string, string>;
  thread: WhatsAppThread | null;
};

export type ConversationFilter = "all" | "mine" | "unread";

export type ConversationList = {
  items: WhatsAppConversation[];
  pagination: { page: number; has_more: boolean; total: number };
  unread: number;
};

export type SendWhatsAppPayload =
  | { type: "text"; body: string; reply_to_message_id?: number }
  | { type: "template"; template_id: number; variables: string[] }
  | { type: "media"; file: File; caption?: string };

export type SendWhatsAppResult = { message: WhatsAppMessage; conversation: WhatsAppConversation };

function toBody(payload: SendWhatsAppPayload): unknown {
  if (payload.type !== "media") return payload;
  const form = new FormData();
  form.append("type", "media");
  form.append("file", payload.file);
  if (payload.caption) form.append("caption", payload.caption);
  return form;
}

export const whatsappApi = {
  status: () => apiRequest<WhatsAppStatus>({ method: "GET", path: "/whatsapp/status" }).then((r) => r.data),
  settings: () => apiRequest<WhatsAppSettings>({ method: "GET", path: "/whatsapp/settings" }).then((r) => r.data),
  updateSettings: (body: WhatsAppSettingsUpdate) =>
    apiRequest<WhatsAppSettings>({ method: "PUT", path: "/whatsapp/settings", body }),
  syncTemplates: () => apiRequest<WhatsAppSettings>({ method: "POST", path: "/whatsapp/templates/sync" }),
  createStarterTemplate: () =>
    apiRequest<WhatsAppSettings>({ method: "POST", path: "/whatsapp/templates/starter" }),

  conversations: (filter: ConversationFilter, q: string) => {
    const params = new URLSearchParams({ filter });
    if (q.trim()) params.set("q", q.trim());
    return apiRequest<ConversationList>({ method: "GET", path: `/whatsapp/conversations?${params}` }).then(
      (r) => r.data,
    );
  },
  thread: (id: number) =>
    apiRequest<WhatsAppThread>({ method: "GET", path: `/whatsapp/conversations/${id}` }).then((r) => r.data),
  olderMessages: (id: number, before: number) =>
    apiRequest<WhatsAppThread>({ method: "GET", path: `/whatsapp/conversations/${id}/messages?before=${before}` }).then(
      (r) => r.data,
    ),
  send: (conversationId: number, payload: SendWhatsAppPayload) =>
    apiRequest<SendWhatsAppResult>({
      method: "POST",
      path: `/whatsapp/conversations/${conversationId}/messages`,
      body: toBody(payload),
    }).then((r) => r.data),
  markRead: (id: number) =>
    apiRequest<WhatsAppConversation>({ method: "POST", path: `/whatsapp/conversations/${id}/read` }).then((r) => r.data),
  createLead: (id: number) =>
    apiRequest<WhatsAppConversation>({ method: "POST", path: `/whatsapp/conversations/${id}/lead`, body: {} }).then(
      (r) => r.data,
    ),

  forLead: (leadId: number | string) =>
    apiRequest<LeadWhatsApp>({ method: "GET", path: `/crm/leads/${leadId}/whatsapp` }).then((r) => r.data),
  startForLead: (leadId: number | string, payload: SendWhatsAppPayload) =>
    apiRequest<SendWhatsAppResult>({ method: "POST", path: `/crm/leads/${leadId}/whatsapp`, body: toBody(payload) }).then(
      (r) => r.data,
    ),
};

/** Fill {{1}}, {{2}} ... in a template body; unfilled slots stay visible. */
export function renderTemplate(body: string, values: string[]): string {
  return body.replace(/\{\{\s*(\d+)\s*\}\}/g, (match, n: string) => {
    const value = values[Number(n) - 1];
    return value && value.trim() ? value : match;
  });
}
