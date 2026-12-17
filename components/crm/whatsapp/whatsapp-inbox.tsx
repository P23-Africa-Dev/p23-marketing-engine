"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Loader2, MessageCircle, Search, UserPlus, UserRound } from "lucide-react";
import { toast } from "sonner";
import type { ConversationFilter, WhatsAppConversation } from "@/lib/api/whatsapp";
import {
  useCreateLeadFromWhatsApp,
  useSendWhatsApp,
  useWhatsAppConversations,
  useWhatsAppSettings,
  useWhatsAppThread,
} from "@/hooks/use-whatsapp";
import { useCrmUrlFilters } from "@/hooks/use-crm-url-filters";
import { WhatsAppConversationView } from "./whatsapp-conversation";

const FILTERS: Array<{ key: ConversationFilter; label: string }> = [
  { key: "mine", label: "Mine" },
  { key: "unread", label: "Unread" },
  { key: "all", label: "All" },
];

export function listTime(iso: string | null, now = new Date()): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  const days = (now.getTime() - date.getTime()) / 86_400_000;
  if (days < 7) return date.toLocaleDateString([], { weekday: "short" });
  return date.toLocaleDateString([], { day: "numeric", month: "short" });
}

function ConversationRow({
  conversation,
  active,
  onSelect,
}: {
  conversation: WhatsAppConversation;
  active: boolean;
  onSelect: () => void;
}) {
  const unread = conversation.unread_count > 0;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active ? "true" : undefined}
      className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors cursor-pointer ${
        active ? "bg-[#F0FDF4]" : "hover:bg-gray-50"
      }`}
    >
      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-100 text-[13px] font-semibold text-gray-600">
        {conversation.name.trim().charAt(0).toUpperCase() || "#"}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className={`truncate text-[13px] ${unread ? "font-bold text-[#0B1215]" : "font-semibold text-gray-800"}`}>
            {conversation.name}
          </span>
          <span className={`shrink-0 text-[10.5px] ${unread ? "font-semibold text-[#16A34A]" : "text-gray-400"}`}>
            {listTime(conversation.last_message_at)}
          </span>
        </span>
        <span className="mt-0.5 flex items-center justify-between gap-2">
          <span className={`truncate text-[12px] ${unread ? "text-gray-800" : "text-gray-500"}`}>
            {conversation.last_message_preview ?? conversation.phone}
          </span>
          {unread && (
            <span className="shrink-0 rounded-full bg-[#16A34A] px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
              {conversation.unread_count}
            </span>
          )}
        </span>
      </span>
    </button>
  );
}

export function WhatsAppInbox() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { openLeadDrawer } = useCrmUrlFilters();
  const [filter, setFilter] = useState<ConversationFilter>("all");
  const [query, setQuery] = useState("");

  const selectedId = Number(searchParams.get("conversation")) || null;
  const list = useWhatsAppConversations(filter, query);
  const thread = useWhatsAppThread(selectedId);
  const { data: settings } = useWhatsAppSettings();
  const send = useSendWhatsApp({ conversationId: selectedId });
  const createLead = useCreateLeadFromWhatsApp();

  function select(id: number | null) {
    const next = new URLSearchParams(searchParams.toString());
    if (id) next.set("conversation", String(id));
    else next.delete("conversation");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  const items = list.data?.items ?? [];
  const conversation = thread.data?.conversation;

  return (
    <div className="mx-auto max-w-350 px-4 py-6 md:px-6 lg:px-8">
      <div className="exec-light-card-shadow grid h-[calc(100vh-190px)] min-h-[520px] overflow-hidden rounded-2xl border border-gray-200 bg-white md:grid-cols-[340px_1fr]">
        {/* List */}
        <aside className={`flex min-h-0 flex-col border-r border-gray-100 ${selectedId ? "hidden md:flex" : "flex"}`}>
          <div className="space-y-3 border-b border-gray-100 p-4">
            <h1 className="text-[16px] font-semibold text-[#0B1215]">WhatsApp</h1>
            <label className="flex items-center gap-2 rounded-full bg-gray-100 px-3 py-1.5">
              <Search size={14} className="text-gray-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name or number"
                aria-label="Search chats"
                className="min-w-0 flex-1 bg-transparent text-[12.5px] focus:outline-none"
              />
            </label>
            <div className="inline-flex gap-1 rounded-full bg-gray-100 p-1" role="tablist">
              {FILTERS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  role="tab"
                  aria-selected={filter === f.key}
                  onClick={() => setFilter(f.key)}
                  className={`rounded-full px-3 py-1 text-[11.5px] font-semibold cursor-pointer ${
                    filter === f.key ? "bg-[#022228] text-white" : "text-gray-600 hover:text-[#022228]"
                  }`}
                >
                  {f.label}
                  {f.key === "unread" && (list.data?.unread ?? 0) > 0 ? ` (${list.data?.unread})` : ""}
                </button>
              ))}
            </div>
          </div>
          <div className="min-h-0 flex-1 divide-y divide-gray-50 overflow-y-auto">
            {list.isPending ? (
              <div className="flex justify-center py-10 text-gray-400">
                <Loader2 size={18} className="animate-spin" />
              </div>
            ) : list.isError ? (
              <p className="px-4 py-8 text-center text-[12px] text-gray-500">Chats couldn&apos;t be loaded.</p>
            ) : items.length === 0 ? (
              <p className="px-4 py-10 text-center text-[12px] text-gray-500">
                {query ? "No chats match your search." : filter === "all" ? "No WhatsApp chats yet." : "Nothing here."}
              </p>
            ) : (
              items.map((c) => (
                <ConversationRow key={c.id} conversation={c} active={c.id === selectedId} onSelect={() => select(c.id)} />
              ))
            )}
          </div>
        </aside>

        {/* Chat */}
        <section className={`min-h-0 flex-col ${selectedId ? "flex" : "hidden md:flex"}`}>
          {!selectedId ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-gray-400">
              <MessageCircle size={28} />
              <p className="text-[12.5px]">Pick a chat to read and reply.</p>
            </div>
          ) : thread.isPending ? (
            <div className="flex flex-1 items-center justify-center text-gray-400">
              <Loader2 size={18} className="animate-spin" />
            </div>
          ) : !thread.data || !conversation ? (
            <p className="m-auto text-[12px] text-gray-500">This chat couldn&apos;t be opened.</p>
          ) : (
            <>
              <header className="flex items-center gap-3 border-b border-gray-100 px-4 py-3">
                <button
                  type="button"
                  aria-label="Back to chats"
                  onClick={() => select(null)}
                  className="rounded-full p-1 text-gray-500 hover:bg-gray-100 md:hidden cursor-pointer"
                >
                  <ArrowLeft size={16} />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-semibold text-[#0B1215]">{conversation.name}</p>
                  <p className="truncate text-[11.5px] text-gray-500">
                    {conversation.phone}
                    {conversation.assignee_name ? ` · ${conversation.assignee_name}` : ""}
                  </p>
                </div>
                {conversation.lead ? (
                  <button
                    type="button"
                    onClick={() => openLeadDrawer(conversation.lead!.id)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 px-3 py-1.5 text-[11.5px] font-semibold text-gray-700 hover:border-[#022228] cursor-pointer"
                  >
                    <UserRound size={13} />
                    Open lead
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={createLead.isPending}
                    onClick={() =>
                      createLead.mutate(conversation.id, {
                        onSuccess: (c) => {
                          toast.success("Lead created");
                          if (c.lead) openLeadDrawer(c.lead.id);
                        },
                        onError: (error) =>
                          toast.error(error instanceof Error ? error.message : "Couldn't create the lead"),
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#022228] px-3 py-1.5 text-[11.5px] font-semibold text-white disabled:opacity-60 cursor-pointer"
                  >
                    {createLead.isPending ? <Loader2 size={13} className="animate-spin" /> : <UserPlus size={13} />}
                    Create lead
                  </button>
                )}
              </header>
              <WhatsAppConversationView
                key={conversation.id}
                conversation={conversation}
                messages={thread.data.messages}
                hasMore={thread.data.has_more}
                templates={settings?.templates ?? []}
                leadFields={{ first_name: conversation.name.split(" ")[0] ?? "" }}
                sending={send.isPending}
                onSend={(payload) => send.mutateAsync(payload)}
                className="flex-1 rounded-none border-0"
              />
            </>
          )}
        </section>
      </div>
    </div>
  );
}
