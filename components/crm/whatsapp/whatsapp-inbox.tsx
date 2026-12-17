"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ChevronRight,
  Clock3,
  Loader2,
  MessageCircle,
  Phone,
  Search,
  UserPlus,
  UserRound,
  X,
} from "lucide-react";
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
import { WhatsAppConversationView, hoursLeft } from "./whatsapp-conversation";

const FILTERS: Array<{ key: ConversationFilter; label: string }> = [
  { key: "mine", label: "Mine" },
  { key: "unread", label: "Unread" },
  { key: "all", label: "All" },
];

const AVATAR_TONES = [
  "bg-[#e0f9f3] text-[#0b6b5c] ring-[#2ae9c9]/35",
  "bg-[#f3e8ff] text-[#6d28d9] ring-violet-300/45",
  "bg-[#fef3c7] text-[#b45309] ring-amber-300/50",
  "bg-[#e0f2fe] text-[#0369a1] ring-sky-300/45",
  "bg-[#fce7f3] text-[#be185d] ring-pink-300/45",
  "bg-[#dcfce7] text-[#15803d] ring-emerald-300/45",
] as const;

function avatarToneFor(seed: string | number): string {
  const str = String(seed);
  let hash = 0;
  for (let i = 0; i < str.length; i++) hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return "#";
  const parts = cleaned.split(/[\s.]+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return cleaned.slice(0, 2).toUpperCase();
}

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

function ContactAvatar({
  conversation,
  size = "md",
  onDark = false,
}: {
  conversation: WhatsAppConversation;
  size?: "sm" | "md";
  onDark?: boolean;
}) {
  const dims = size === "sm" ? "h-9 w-9 text-[12px]" : "h-11 w-11 text-[13px]";
  const dotColor = conversation.opted_out
    ? "bg-rose-400"
    : conversation.window_open
    ? "bg-[#22c55e]"
    : "bg-slate-400";
  const dotRing = onDark ? "ring-[#09232d]" : "ring-white";

  return (
    <span
      className={`relative inline-flex ${dims} shrink-0 items-center justify-center rounded-2xl font-bold ring-1 ${avatarToneFor(
        conversation.id || conversation.name,
      )}`}
    >
      {getInitials(conversation.name)}
      <span
        aria-hidden="true"
        className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ${dotColor} ${dotRing}`}
        title={
          conversation.opted_out
            ? "Opted out"
            : conversation.window_open
            ? "24h reply window open"
            : "Template reply only"
        }
      />
    </span>
  );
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
  const left = conversation.window_open ? hoursLeft(conversation.window_closes_at) : null;

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active ? "true" : undefined}
      className={`group flex w-full items-center gap-3 px-4 py-3.5 text-left transition-all cursor-pointer active:bg-[#e6fbf7]/80 ${
        active
          ? "bg-[#e6fbf7]/75 md:border-l-[3px] md:border-l-[#0d9488]"
          : unread
          ? "bg-[#f4fcf9] hover:bg-[#eaf9f4]"
          : "bg-white hover:bg-[#f6f9fa]"
      }`}
    >
      <ContactAvatar conversation={conversation} />

      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span
            className={`truncate text-[13.5px] leading-snug ${
              unread ? "font-bold text-[#09232d]" : "font-semibold text-[#09232d]"
            }`}
          >
            {conversation.name}
          </span>
          <span
            className={`shrink-0 text-[11px] tabular-nums ${
              unread ? "font-bold text-[#0d9488]" : "font-medium text-[#64748b]"
            }`}
          >
            {listTime(conversation.last_message_at)}
          </span>
        </span>

        <span className="mt-0.5 flex items-center justify-between gap-2">
          <span
            className={`truncate text-[12.5px] leading-snug ${
              unread ? "font-semibold text-[#09232d]/85" : "text-[#64748b]"
            }`}
          >
            {conversation.last_message_preview ?? conversation.phone}
          </span>
          {unread && (
            <span className="inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-[#16a34a] px-1.5 text-[10px] font-bold leading-none text-white shadow-xs tabular-nums">
              {conversation.unread_count}
            </span>
          )}
        </span>

        <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {conversation.lead ? (
            <span className="inline-flex max-w-[160px] items-center gap-1 truncate rounded-full bg-[#e6fbf7] border border-[#2ae9c9]/40 px-2 py-0.5 text-[10px] font-semibold text-[#0b6b5c]">
              <UserRound size={9.5} className="shrink-0" />
              <span className="truncate">
                {conversation.lead.company_name || `Lead · ${conversation.lead.status}`}
              </span>
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full bg-amber-50 border border-amber-200/80 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
              New contact
            </span>
          )}

          {conversation.opted_out ? (
            <span className="inline-flex items-center rounded-full bg-rose-50 border border-rose-200/80 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
              Opted out
            </span>
          ) : conversation.window_open && left !== null ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
              <Clock3 size={9.5} />
              {left}h window
            </span>
          ) : !conversation.window_open ? (
            <span className="inline-flex items-center rounded-full bg-slate-100 border border-slate-200/80 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
              Template only
            </span>
          ) : null}
        </span>
      </span>

      <ChevronRight
        size={15}
        className="shrink-0 text-[#94a3b8] transition-transform group-hover:translate-x-0.5 md:hidden"
        aria-hidden="true"
      />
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
  const unreadTotal = list.data?.unread ?? 0;
  const conversation = thread.data?.conversation;

  return (
    <div className="mx-auto max-w-350 px-2.5 pt-2 pb-1 md:px-6 md:py-5 lg:px-8">
      <div className="grid h-[calc(100dvh-238px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] min-h-[380px] overflow-hidden rounded-[22px] border border-[#09232d]/12 bg-white shadow-[0_18px_44px_-12px_rgba(2,24,30,0.28)] md:h-[calc(100vh-190px)] md:min-h-[540px] md:rounded-[24px] md:grid-cols-[360px_1fr]">
        {/* Conversation List */}
        <aside
          className={`flex min-h-0 flex-col border-r border-[#09232d]/[0.08] bg-white ${
            selectedId ? "hidden md:flex" : "flex"
          }`}
        >
          {/* Deep P23 teal header */}
          <div
            className="shrink-0 space-y-3 border-b border-white/10 px-4 py-4 text-white"
            style={{
              background:
                "radial-gradient(70% 130% at 92% 0%, rgba(42, 233, 201, 0.18) 0%, transparent 65%), linear-gradient(135deg, #071e24 0%, #09232d 58%, #123e4c 100%)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#25D366]/35 bg-[#25D366]/15 text-[#25D366]">
                  <MessageCircle size={18} />
                </span>
                <div>
                  <h1 className="text-[16px] font-bold leading-tight text-white">WhatsApp</h1>
                  <p className="text-[11px] font-medium text-white/65 tabular-nums">
                    {list.isPending
                      ? "Loading chats…"
                      : `${items.length} ${items.length === 1 ? "conversation" : "conversations"}`}
                  </p>
                </div>
              </div>
              {unreadTotal > 0 && (
                <span className="inline-flex items-center rounded-full bg-[#25D366] px-2.5 py-1 text-[10.5px] font-bold text-[#022228] shadow-xs tabular-nums">
                  {unreadTotal} unread
                </span>
              )}
            </div>

            <label className="flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.09] px-3.5 py-2 backdrop-blur-sm transition-colors focus-within:border-[#2ae9c9]/65 focus-within:bg-white/[0.13]">
              <Search size={14} className="shrink-0 text-white/60" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name or number"
                aria-label="Search chats"
                className="min-w-0 flex-1 bg-transparent text-[13px] text-white placeholder:text-white/50 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setQuery("")}
                  className="flex h-5 w-5 items-center justify-center rounded-full bg-white/15 text-white/80 hover:bg-white/25 cursor-pointer"
                >
                  <X size={11} />
                </button>
              )}
            </label>

            <div
              className="grid grid-cols-3 gap-1 rounded-full border border-white/12 bg-white/[0.07] p-1"
              role="tablist"
            >
              {FILTERS.map((f) => {
                const isActive = filter === f.key;
                return (
                  <button
                    key={f.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setFilter(f.key)}
                    className={`rounded-full px-2.5 py-1.5 text-[11.5px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      isActive
                        ? "bg-[#2ae9c9] text-[#022228] font-bold shadow-xs"
                        : "text-white/75 hover:bg-white/[0.08] hover:text-white"
                    }`}
                  >
                    {f.label}
                    {f.key === "unread" && unreadTotal > 0 ? ` (${unreadTotal})` : ""}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="min-h-0 flex-1 divide-y divide-[#09232d]/[0.06] overflow-y-auto overscroll-contain bg-[#f8fafb]">
            {list.isPending ? (
              <div className="space-y-2 p-3">
                {Array.from({ length: 5 }).map((_, idx) => (
                  <div key={idx} className="flex items-center gap-3 rounded-2xl bg-white p-3.5 shadow-2xs">
                    <div className="h-11 w-11 shrink-0 rounded-2xl bg-slate-200/80 animate-pulse" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 w-2/3 rounded-full bg-slate-200/80 animate-pulse" />
                      <div className="h-3 w-4/5 rounded-full bg-slate-100 animate-pulse" />
                    </div>
                  </div>
                ))}
              </div>
            ) : list.isError ? (
              <div className="flex h-full flex-col items-center justify-center px-6 py-10 text-center">
                <p className="text-[13px] font-semibold text-[#09232d]">Chats couldn&apos;t be loaded.</p>
                <p className="mt-1 text-[12px] text-[#64748b]">Pull to refresh or check your connection.</p>
              </div>
            ) : items.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2.5 px-6 py-12 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#e6fbf7] text-[#0d9488]">
                  <MessageCircle size={22} />
                </span>
                <p className="text-[13.5px] font-bold text-[#09232d]">
                  {query
                    ? "No matching chats"
                    : filter === "unread"
                    ? "You're all caught up"
                    : "No WhatsApp chats yet"}
                </p>
                <p className="max-w-[220px] text-[12px] text-[#64748b]">
                  {query
                    ? "Try searching with a different name or phone number."
                    : "New incoming WhatsApp messages will show up here."}
                </p>
              </div>
            ) : (
              items.map((c) => (
                <ConversationRow
                  key={c.id}
                  conversation={c}
                  active={c.id === selectedId}
                  onSelect={() => select(c.id)}
                />
              ))
            )}
          </div>
        </aside>

        {/* Active Conversation */}
        <section className={`min-h-0 flex-col bg-[#eef2f0] ${selectedId ? "flex" : "hidden md:flex"}`}>
          {!selectedId ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
              <span
                className="flex h-14 w-14 items-center justify-center rounded-2xl text-[#2ae9c9] shadow-lg"
                style={{ background: "linear-gradient(135deg, #071e24 0%, #123e4c 100%)" }}
              >
                <MessageCircle size={26} />
              </span>
              <div>
                <p className="text-[15px] font-bold text-[#09232d]">Pick a chat to read and reply</p>
                <p className="mt-1 max-w-xs text-[12.5px] text-[#64748b]">
                  Select any conversation on the left to view messages, reply inside the 24-hour window, or send an
                  approved template.
                </p>
              </div>
            </div>
          ) : thread.isPending ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 text-[#64748b]">
              <Loader2 size={20} className="animate-spin text-[#0d9488]" />
              <span className="text-[12px] font-medium">Opening conversation…</span>
            </div>
          ) : !thread.data || !conversation ? (
            <div className="m-auto flex flex-col items-center gap-3 px-6 text-center">
              <p className="text-[13px] font-semibold text-[#09232d]">This chat couldn&apos;t be opened.</p>
              <button
                type="button"
                onClick={() => select(null)}
                className="rounded-full bg-[#09232d] px-4 py-1.5 text-[12px] font-semibold text-white cursor-pointer md:hidden"
              >
                Back to chats
              </button>
            </div>
          ) : (
            <>
              <header
                className="shrink-0 flex items-center gap-2.5 border-b border-white/10 px-3 py-3 text-white sm:px-4"
                style={{
                  background:
                    "radial-gradient(65% 140% at 90% 0%, rgba(42, 233, 201, 0.16) 0%, transparent 65%), linear-gradient(135deg, #071e24 0%, #09232d 60%, #123e4c 100%)",
                }}
              >
                <button
                  type="button"
                  aria-label="Back to chats"
                  onClick={() => select(null)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white hover:bg-white/20 active:scale-95 transition-all md:hidden cursor-pointer"
                >
                  <ArrowLeft size={16} />
                </button>

                <ContactAvatar conversation={conversation} size="sm" onDark />

                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-bold leading-tight text-white">{conversation.name}</p>
                  <p className="mt-0.5 truncate text-[11px] font-medium text-white/70">
                    {conversation.phone}
                    {conversation.assignee_name ? ` · ${conversation.assignee_name}` : ""}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {conversation.phone && (
                    <a
                      href={`tel:${conversation.phone}`}
                      aria-label={`Call ${conversation.name}`}
                      className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white/90 hover:bg-white/20 transition-colors"
                    >
                      <Phone size={14} />
                    </a>
                  )}
                  {conversation.lead ? (
                    <button
                      type="button"
                      onClick={() => openLeadDrawer(conversation.lead!.id)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#2ae9c9] px-3 py-1.5 text-[11.5px] font-bold text-[#022228] shadow-xs hover:bg-[#55f0d6] transition-colors cursor-pointer"
                    >
                      <UserRound size={13} />
                      <span className="hidden sm:inline">Open lead</span>
                      <span className="sm:hidden">Lead</span>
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
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#2ae9c9] px-3 py-1.5 text-[11.5px] font-bold text-[#022228] shadow-xs hover:bg-[#55f0d6] disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      {createLead.isPending ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <UserPlus size={13} />
                      )}
                      <span className="hidden sm:inline">Create lead</span>
                      <span className="sm:hidden">Add</span>
                    </button>
                  )}
                </div>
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
