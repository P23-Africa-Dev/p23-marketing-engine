"use client";

import { useEffect, useMemo, useRef } from "react";
import { format, isToday, isYesterday, parseISO } from "date-fns";
import { FileText, Loader2, Mic } from "lucide-react";
import type { WhatsAppMessage } from "@/lib/api/whatsapp";
import { MessageTicks } from "./message-ticks";

function dayLabel(iso: string): string {
  const d = parseISO(iso);
  if (isToday(d)) return "Today";
  if (isYesterday(d)) return "Yesterday";
  return format(d, "d MMM yyyy");
}

function timeLabel(iso: string | null): string {
  if (!iso) return "";
  try {
    return format(parseISO(iso), "HH:mm");
  } catch {
    return "";
  }
}

function MediaBlock({ message }: { message: WhatsAppMessage }) {
  const media = message.media;
  if (!media) return null;
  if (media.error) {
    return <p className="text-[12px] italic text-gray-500">Attachment unavailable</p>;
  }
  if (media.pending || !media.url) {
    return (
      <p className="inline-flex items-center gap-1.5 text-[12px] text-gray-500">
        <Loader2 size={12} className="animate-spin" /> Loading attachment…
      </p>
    );
  }
  if (message.type === "image" || message.type === "sticker") {
    return (
      <a href={media.url} target="_blank" rel="noreferrer" className="block">
        {/* eslint-disable-next-line @next/next/no-img-element -- signed, short-lived API link */}
        <img src={media.url} alt={message.body ?? "Photo"} className="max-h-60 w-auto rounded-xl object-cover" />
      </a>
    );
  }
  if (message.type === "audio") {
    return (
      <div className="flex items-center gap-2">
        <Mic size={14} className="shrink-0 text-[#0b6b5c]" />
        <audio controls src={media.url} className="h-8 max-w-[220px]" />
      </div>
    );
  }
  if (message.type === "video") {
    return <video controls src={media.url} className="max-h-60 rounded-xl" />;
  }
  return (
    <a
      href={media.url}
      className="inline-flex items-center gap-2 rounded-xl bg-black/[0.05] px-3 py-2 text-[12px] font-semibold text-[#022228] hover:bg-black/10 transition-colors"
    >
      <FileText size={15} className="shrink-0 text-[#0d9488]" />
      <span className="truncate max-w-[200px]">{media.filename ?? "Document"}</span>
    </a>
  );
}

function Bubble({ message }: { message: WhatsAppMessage }) {
  const outbound = message.direction === "out";
  const showText = Boolean(message.body);
  const tag =
    message.trigger === "greeting" ? "Automatic welcome" : message.type === "template" ? "Template" : null;

  return (
    <div className={`flex ${outbound ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[84%] sm:max-w-[76%] rounded-2xl px-3.5 py-2.5 shadow-[0_2px_8px_-2px_rgba(9,35,45,0.09)] ${
          outbound
            ? "rounded-br-sm border border-[#16a34a]/20 bg-[linear-gradient(135deg,#d8f9ea_0%,#c6f5de_100%)] text-[#042f26]"
            : "rounded-bl-sm border border-[#09232d]/[0.07] bg-white text-[#09232d]"
        } ${message.status === "failed" ? "ring-1 ring-rose-300" : ""}`}
      >
        {tag && (
          <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-[#0d6e6e]">{tag}</p>
        )}
        {message.media && (
          <div className={showText ? "mb-1.5" : ""}>
            <MediaBlock message={message} />
          </div>
        )}
        {showText && (
          <p className="whitespace-pre-wrap break-words text-[13.5px] leading-relaxed">{message.body}</p>
        )}
        <div
          className={`mt-1 flex items-center justify-end gap-1 text-[10px] font-medium tabular-nums ${
            outbound ? "text-[#065f46]/75" : "text-[#64748b]"
          }`}
        >
          {outbound && message.sender_name && <span className="truncate max-w-[130px]">{message.sender_name} ·</span>}
          <span>{timeLabel(message.sent_at ?? message.created_at)}</span>
          {outbound && <MessageTicks status={message.status} />}
        </div>
        {message.status === "failed" && message.error_message && (
          <p className="mt-1.5 rounded-lg bg-rose-50 px-2 py-1 text-[11px] font-medium leading-snug text-rose-700">
            {message.error_message}
          </p>
        )}
      </div>
    </div>
  );
}

export function WhatsAppThreadView({
  messages,
  hasMore,
  onLoadOlder,
  loadingOlder,
  className = "",
}: {
  messages: WhatsAppMessage[];
  hasMore?: boolean;
  onLoadOlder?: () => void;
  loadingOlder?: boolean;
  className?: string;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastId = messages[messages.length - 1]?.id;

  // Follow the conversation as new messages arrive (only this box scrolls).
  useEffect(() => {
    const box = scrollRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [lastId]);

  const groups = useMemo(() => {
    const out: Array<{ day: string; items: WhatsAppMessage[] }> = [];
    for (const message of messages) {
      const iso = message.sent_at ?? message.created_at;
      const day = iso ? dayLabel(iso) : "";
      const current = out[out.length - 1];
      if (current && current.day === day) current.items.push(message);
      else out.push({ day, items: [message] });
    }
    return out;
  }, [messages]);

  return (
    <div
      ref={scrollRef}
      className={`flex flex-col gap-2 overflow-y-auto overscroll-contain bg-[#eef3f1] px-3.5 py-4 sm:px-5 ${className}`}
      style={{
        backgroundImage: "radial-gradient(rgba(9, 35, 45, 0.055) 1px, transparent 1px)",
        backgroundSize: "20px 20px",
      }}
      aria-label="WhatsApp messages"
    >
      {hasMore && onLoadOlder && (
        <button
          type="button"
          onClick={onLoadOlder}
          disabled={loadingOlder}
          className="mx-auto mb-1 rounded-full border border-[#09232d]/10 bg-white px-3.5 py-1.5 text-[11px] font-semibold text-[#09232d] shadow-xs hover:border-[#0d9488] hover:text-[#0d9488] disabled:opacity-60 transition-colors cursor-pointer"
        >
          {loadingOlder ? "Loading…" : "Load earlier messages"}
        </button>
      )}
      {groups.map((group) => (
        <div key={group.day + group.items[0].id} className="flex flex-col gap-2">
          {group.day && (
            <span className="mx-auto my-1.5 rounded-full bg-[#09232d]/75 px-3 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white/95 shadow-xs backdrop-blur-sm">
              {group.day}
            </span>
          )}
          {group.items.map((message) => (
            <Bubble key={message.id} message={message} />
          ))}
        </div>
      ))}
    </div>
  );
}
