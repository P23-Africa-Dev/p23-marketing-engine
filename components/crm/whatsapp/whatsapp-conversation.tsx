"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Ban, Clock3, MessageCircle, PhoneOff } from "lucide-react";
import { toast } from "sonner";
import {
  whatsappApi,
  type SendWhatsAppPayload,
  type WhatsAppConversation,
  type WhatsAppMessage,
  type WhatsAppTemplate,
} from "@/lib/api/whatsapp";
import { useMarkWhatsAppRead } from "@/hooks/use-whatsapp";
import { WhatsAppThreadView } from "./whatsapp-thread";
import { WhatsAppComposer } from "./whatsapp-composer";
import { TemplatePicker } from "./template-picker";

export function hoursLeft(iso: string | null, now = Date.now()): number | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - now;
  return ms > 0 ? Math.max(1, Math.round(ms / 3_600_000)) : null;
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "Could not send the WhatsApp message";
}

export function MutedNote({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-xl bg-gray-50 px-3 py-2.5 text-[12px] leading-relaxed text-gray-600">
      <span className="mt-0.5 shrink-0 text-gray-400">{icon}</span>
      <span>{children}</span>
    </div>
  );
}

/**
 * Thread plus the right footer for the chat's state: reply box while the
 * 24-hour window is open, otherwise an approved template, or a short note
 * when WhatsApp can't be used for this number.
 */
export function WhatsAppConversationView({
  conversation,
  messages,
  hasMore,
  templates,
  leadFields,
  sending,
  onSend,
  className = "",
}: {
  conversation: WhatsAppConversation;
  messages: WhatsAppMessage[];
  hasMore: boolean;
  templates: WhatsAppTemplate[];
  leadFields?: Record<string, string>;
  sending: boolean;
  onSend: (payload: SendWhatsAppPayload) => Promise<unknown>;
  className?: string;
}) {
  const [older, setOlder] = useState<{ id: number; items: WhatsAppMessage[]; hasMore: boolean }>({
    id: conversation.id,
    items: [],
    hasMore,
  });
  const [loadingOlder, setLoadingOlder] = useState(false);
  const { mutate: markRead } = useMarkWhatsAppRead();
  const markedFor = useRef<string | null>(null);

  // Earlier pages belong to one chat; forget them when the chat changes.
  const olderItems = useMemo(() => (older.id === conversation.id ? older.items : []), [older, conversation.id]);
  const moreAvailable = older.id === conversation.id && older.items.length > 0 ? older.hasMore : hasMore;

  const allMessages = useMemo(() => {
    const seen = new Set(messages.map((m) => m.id));
    return [...olderItems.filter((m) => !seen.has(m.id)), ...messages];
  }, [olderItems, messages]);

  useEffect(() => {
    const key = `${conversation.id}:${conversation.unread_count}:${conversation.last_message_at}`;
    if (conversation.unread_count > 0 && markedFor.current !== key) {
      markedFor.current = key;
      markRead(conversation.id);
    }
  }, [conversation.id, conversation.unread_count, conversation.last_message_at, markRead]);

  async function loadOlder() {
    const first = allMessages[0];
    if (!first || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await whatsappApi.olderMessages(conversation.id, first.id);
      setOlder({ id: conversation.id, items: [...page.messages, ...olderItems], hasMore: page.has_more });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setLoadingOlder(false);
    }
  }

  async function send(payload: SendWhatsAppPayload) {
    try {
      await onSend(payload);
    } catch (error) {
      toast.error(errorMessage(error));
      throw error;
    }
  }

  return (
    <div className={`flex min-h-0 flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white ${className}`}>
      <WhatsAppThreadView
        messages={allMessages}
        hasMore={moreAvailable}
        onLoadOlder={() => void loadOlder()}
        loadingOlder={loadingOlder}
        className="min-h-[200px] flex-1"
      />
      <div className="border-t border-gray-100 p-3">
        <ConversationFooter
          conversation={conversation}
          templates={templates}
          leadFields={leadFields}
          sending={sending}
          onSend={send}
        />
      </div>
    </div>
  );
}

function ConversationFooter({
  conversation,
  templates,
  leadFields,
  sending,
  onSend,
}: {
  conversation: WhatsAppConversation;
  templates: WhatsAppTemplate[];
  leadFields?: Record<string, string>;
  sending: boolean;
  onSend: (payload: SendWhatsAppPayload) => Promise<unknown>;
}) {
  if (conversation.reachability === "not_on_whatsapp") {
    return (
      <MutedNote icon={<PhoneOff size={14} />}>
        This number isn&apos;t on WhatsApp, so messages can&apos;t be delivered. Try email or a call.
      </MutedNote>
    );
  }
  if (conversation.opted_out) {
    return (
      <MutedNote icon={<Ban size={14} />}>
        They asked not to be messaged on WhatsApp. If they write again, the chat reopens.
      </MutedNote>
    );
  }
  if (conversation.window_open) {
    const left = hoursLeft(conversation.window_closes_at);
    return (
      <div className="flex flex-col gap-1.5">
        <WhatsAppComposer
          sending={sending}
          onSendText={(body) => onSend({ type: "text", body })}
          onSendFile={(file, caption) => onSend({ type: "media", file, caption: caption || undefined })}
        />
        {left !== null && (
          <span className="pl-11 text-[10.5px] text-gray-400">
            You can reply freely for {left === 1 ? "about an hour" : `${left} more hours`}.
          </span>
        )}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2.5">
      <MutedNote icon={<Clock3 size={14} />}>
        No reply from them in the last 24 hours, so WhatsApp only allows an approved template. Once they reply you
        can chat freely.
      </MutedNote>
      <TemplatePicker
        templates={templates}
        leadFields={leadFields}
        sending={sending}
        onSend={(templateId, variables) => void onSend({ type: "template", template_id: templateId, variables }).catch(() => {})}
      />
    </div>
  );
}

/** Lead has no chat yet: one button, then the template picker. */
export function StartWhatsAppChat({
  templates,
  leadFields,
  sending,
  onStart,
}: {
  templates: WhatsAppTemplate[];
  leadFields?: Record<string, string>;
  sending: boolean;
  onStart: (templateId: number, variables: string[]) => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-gray-200 px-4 py-8 text-center">
        <MessageCircle size={22} className="text-[#16A34A]" />
        <p className="max-w-xs text-[12.5px] text-gray-600">
          No WhatsApp chat with this lead yet. Start with an approved template; once they reply you can chat freely.
        </p>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-full bg-[#16A34A] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#128C3E] cursor-pointer"
        >
          Start WhatsApp chat
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-gray-200 p-3">
      <TemplatePicker
        templates={templates}
        leadFields={leadFields}
        sending={sending}
        submitLabel="Start chat"
        onSend={(templateId, variables) =>
          void onStart(templateId, variables).catch((error) => toast.error(errorMessage(error)))
        }
      />
    </div>
  );
}
