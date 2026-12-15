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
        <img src={media.url} alt={message.body ?? "Photo"} className="max-h-60 w-auto rounded-lg object-cover" />
      </a>
    );
  }
  if (message.type === "audio") {
    return (
      <div className="flex items-center gap-2">
        <Mic size={14} className="shrink-0 text-gray-500" />
        <audio controls src={media.url} className="h-8 max-w-[220px]" />
      </div>
    );
  }
  if (message.type === "video") {
    return <video controls src={media.url} className="max-h-60 rounded-lg" />;
  }
  return (
    <a
      href={media.url}
      className="inline-flex items-center gap-2 rounded-lg bg-black/5 px-2.5 py-2 text-[12px] font-medium text-[#022228] hover:bg-black/10"
    >
      <FileText size={15} className="shrink-0" />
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
        className={`max-w-[80%] rounded-2xl px-3 py-2 shadow-[0_1px_0.5px_rgba(0,0,0,0.08)] ${
          outbound ? "rounded-br-md bg-[#DCF8C6]" : "rounded-bl-md bg-white"
        } ${message.status === "failed" ? "ring-1 ring-red-200" : ""}`}
      >
        {tag && (
          <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#128C7E]">{tag}</p>
        )}
        {message.media && <div className={showText ? "mb-1.5" : ""}><MediaBlock message={message} /></div>}
        {showText && (
          <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-[#0B1215]">{message.body}</p>
        )}
        <div className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-gray-500">
          {outbound && message.sender_name && <span className="truncate max-w-[120px]">{message.sender_name} ·</span>}
          <span>{timeLabel(message.sent_at ?? message.created_at)}</span>
          {outbound && <MessageTicks status={message.status} />}
        </div>
        {message.status === "failed" && message.error_message && (
          <p className="mt-1 text-[11px] leading-snug text-red-600">{message.error_message}</p>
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
      className={`flex flex-col gap-1.5 overflow-y-auto bg-[#EFEAE2] px-3 py-3 ${className}`}
      aria-label="WhatsApp messages"
    >
      {hasMore && onLoadOlder && (
        <button
          type="button"
          onClick={onLoadOlder}
          disabled={loadingOlder}
          className="mx-auto mb-1 rounded-full bg-white px-3 py-1 text-[11px] font-medium text-gray-600 shadow-sm hover:text-[#022228] disabled:opacity-60 cursor-pointer"
        >
          {loadingOlder ? "Loading…" : "Load earlier messages"}
        </button>
      )}
      {groups.map((group) => (
        <div key={group.day + group.items[0].id} className="flex flex-col gap-1.5">
          {group.day && (
            <span className="mx-auto my-1 rounded-md bg-white/90 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-gray-500 shadow-sm">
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
