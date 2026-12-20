"use client";

import { SafeItem } from "@/components/ui/safe-boundary";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import { toast } from "sonner";
import { OutreachPreviewModal } from "./outreach-preview-modal";
import { useSalesEngineOutreach, useDeleteOutreachActivity } from "@/hooks/use-sales-engine-outreach";
import { getApiErrorMessage } from "@/lib/api/errors";
import {
  fetchOutreachActivity,
  formatRelativeTime,
  normalizeOutreachSubjectBody,
  outreachActivitySortTime,
  type OutreachActivity,
} from "@/lib/api/sales-engine";
import { Eye, Loader2, MoreVertical, Settings, Trash2 } from "lucide-react";
import { DELIVERY_STATUS_BADGES } from "./chat-workspace";
import { OutreachPreviewState } from "./sales-engine-shared";

function OutreachActionMenu({
  onView,
  onDelete,
  isDeleting = false,
}: {
  onView: () => void;
  onDelete: () => void;
  isDeleting?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  const updatePosition = () => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const menuWidth = 150;
    const menuHeight = 96;
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow < menuHeight ? rect.top - menuHeight : rect.bottom + 4;
    const left = Math.max(12, rect.right - menuWidth);
    setPosition({ top, left });
  };

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        buttonRef.current &&
        !buttonRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    }
    function handleScroll() {
      setIsOpen(false);
    }
    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", handleScroll);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleScroll);
    };
  }, [isOpen]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label="Outreach actions"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen((prev) => !prev);
        }}
        className={`grid size-6 shrink-0 place-items-center rounded-full text-[#09232d] transition hover:bg-black/10 cursor-pointer ${
          isOpen ? "bg-black/10" : ""
        }`}
      >
        <MoreVertical size={16} />
      </button>

      {isOpen &&
        position &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{ top: position.top, left: position.left }}
            className="fixed z-50 w-[150px] rounded-[14px] border border-black/10 bg-white p-1.5 text-[#09232d] shadow-[0_12px_28px_rgba(9,35,45,0.18)]"
          >
            <button
              type="button"
              role="menuitem"
              onClick={(e) => {
                e.stopPropagation();
                setIsOpen(false);
                onView();
              }}
              className="flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-left text-[11px] font-medium text-[#09232d] transition hover:bg-gray-100 cursor-pointer"
            >
              <Eye size={13} className="shrink-0 text-[#09232d]" />
              <span>Open draft</span>
            </button>
            <div className="my-1 border-t border-gray-100" />
            <button
              type="button"
              role="menuitem"
              disabled={isDeleting}
              onClick={(e) => {
                e.stopPropagation();
                setIsOpen(false);
                onDelete();
              }}
              className="flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-left text-[11px] font-medium text-red-600 transition hover:bg-red-50 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Trash2 size={13} className="shrink-0 text-red-500" />
              <span>{isDeleting ? "Deleting…" : "Delete"}</span>
            </button>
          </div>,
          document.body
        )}
    </>
  );
}

function OutreachCard({
  color,
  iconSrc,
  name,
  channel,
  preview,
  time,
  deliveryStatus,
  bounceReason,
  onView,
  onDelete,
  isDeleting = false,
}: {
  color: string;
  iconSrc: string;
  name: string;
  channel: string;
  preview: string;
  time: string;
  deliveryStatus?: string | null;
  bounceReason?: string | null;
  onView: () => void;
  onDelete: () => void;
  isDeleting?: boolean;
}) {
  const badge = deliveryStatus ? DELIVERY_STATUS_BADGES[deliveryStatus] : null;

  return (
    <article
      className={`${color} relative h-[108px] w-full shrink-0 overflow-hidden rounded-[20px] p-5 shadow-[0_6px_5px_rgba(0,0,0,0.15),0_2px_1.5px_rgba(0,0,0,0.3)]`}
      style={color.startsWith("#") ? { backgroundColor: color } : undefined}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-start gap-2">
          <div className="grid size-10 shrink-0 place-items-center rounded-full bg-white">
            <Image
              src={iconSrc}
              alt=""
              width={22}
              height={22}
              className="size-[22px] object-contain"
              aria-hidden
            />
          </div>
          <div className="min-w-0 flex-1 text-[#09232d]">
            <p className="truncate text-[14px] font-bold leading-[18px]" title={name}>
              {name}
            </p>
            <p className="mt-1 line-clamp-2 break-words text-[8px] font-normal leading-[10px]">
              {channel}: {preview}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <OutreachActionMenu onView={onView} onDelete={onDelete} isDeleting={isDeleting} />
          {badge ? (
            <span
              className={`rounded-full px-1.5 py-0.5 text-[6px] font-bold uppercase tracking-wide ${badge.className}`}
              title={bounceReason ?? undefined}
            >
              {badge.label}
            </span>
          ) : null}
        </div>
      </div>
      <p className="ml-[48px] mt-1.5 text-[7px] font-normal leading-[9px] text-[#09232d]/80">{time}</p>
    </article>
  );
}

const OUTREACH_CARD_PALETTE = [
  { bg: "#E3A5E9", iconSrc: "/message-01-purple.png" },
  { bg: "#7BB6B8", iconSrc: "/message-01-teal.png" },
  { bg: "#DBDBDB", iconSrc: "/message-01-gray.png" },
] as const;

export function OutreachPanel({ onOpenSettings }: { onOpenSettings: () => void }) {
  const { data: items = [] } = useSalesEngineOutreach();
  const deleteOutreach = useDeleteOutreachActivity();
  const [preview, setPreview] = useState<OutreachPreviewState | null>(null);
  const [openingId, setOpeningId] = useState<number | null>(null);

  const handleView = async (item: OutreachActivity) => {
    setOpeningId(item.id);
    try {
      const draft = await fetchOutreachActivity(item.id);
      const normalized = normalizeOutreachSubjectBody(draft.body || item.preview, draft.subject);
      setPreview({
        activityId: draft.activity_id ?? item.id,
        channel: draft.channel === "whatsapp" ? "whatsapp" : draft.channel === "sms" ? "sms" : "email",
        subject: normalized.subject,
        body: normalized.body,
        toEmail: draft.to_email ?? "",
        contextLabel: item.name,
      });
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Could not open outreach draft."));
    } finally {
      setOpeningId(null);
    }
  };

  const handleDelete = (item: OutreachActivity) => {
    deleteOutreach.mutate(item.id, {
      onSuccess: () => {
        if (preview?.activityId === item.id) setPreview(null);
        toast.success(`Removed outreach for ${item.name}.`);
      },
      onError: (error) =>
        toast.error(getApiErrorMessage(error, "Could not delete outreach activity.")),
    });
  };

  return (
    <div className="se-outreach-frame">
    <aside className="se-dark-surface ticket-cutout relative h-[600px] overflow-hidden rounded-[20px] bg-[#09232d] px-[44px] py-[33px] text-white shadow-sm max-xl:h-[520px] max-sm:px-6">
      <header className="mb-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center justify-center gap-2">
          <h2 className="text-[13px] font-bold">Recent Outreach Activities</h2>
        </div>
        <button
          type="button"
          onClick={onOpenSettings}
          className="grid size-8 shrink-0 place-items-center rounded-full bg-white/10 text-white/80 transition hover:bg-white/15 hover:text-white"
          aria-label="Open email settings"
          title="Email settings"
        >
          <Settings size={15} />
        </button>
      </header>
      <p className="mb-6 text-center text-[10px] text-white/70">
        <Link
          href="/sales-engine/outreach"
          className="font-bold italic underline underline-offset-2 text-white hover:text-white/80 transition-colors"
        >
          Click here
        </Link>{" "}
        to view all outreach
      </p>
      {items.length > 0 ? (
        <div className="mx-auto flex h-[440px] w-full max-w-[285px] flex-col gap-4 overflow-y-auto overflow-x-hidden pr-1 max-xl:h-[360px] [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.28)_transparent] [&::-webkit-scrollbar]:h-0 [&::-webkit-scrollbar]:w-[3px] [&::-webkit-scrollbar-button]:hidden [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-white/25 hover:[&::-webkit-scrollbar-thumb]:bg-white/40">
          {items.map((item, index) => (<SafeItem key={item.id ?? index} name="outreach item">{() => {
            const cardTheme = OUTREACH_CARD_PALETTE[index % OUTREACH_CARD_PALETTE.length];
            return (
              <OutreachCard
                key={item.id}
                color={cardTheme.bg}
                iconSrc={cardTheme.iconSrc}
                name={item.name}
                channel={item.channel}
                preview={item.preview}
                time={formatRelativeTime(new Date(outreachActivitySortTime(item)).toISOString())}
                deliveryStatus={item.delivery_status}
                bounceReason={item.bounce_reason}
                onView={() => void handleView(item)}
                onDelete={() => handleDelete(item)}
                isDeleting={deleteOutreach.isPending && deleteOutreach.variables === item.id}
              />
            );
          }}</SafeItem>))}
        </div>
      ) : (
        <div className="flex h-[420px] flex-col items-center justify-center max-xl:h-[340px]">
          <Image
            src="/message_empty.png"
            alt="No recent outreach activities"
            width={209}
            height={201}
            className="h-auto w-[180px] max-w-full select-none object-contain"
            priority
          />
        </div>
      )}

      {openingId != null &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-[9998] grid place-items-center bg-black/40 backdrop-blur-[2px]">
            <div className="flex items-center gap-2 rounded-full bg-white px-4 py-2.5 text-[#09232d] shadow-lg">
              <Loader2 size={16} className="animate-spin" />
              <span className="text-[12px] font-medium">Opening draft…</span>
            </div>
          </div>,
          document.body
        )}

      <OutreachPreviewModal
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        activityId={preview?.activityId ?? null}
        channel={preview?.channel ?? "email"}
        initialSubject={preview?.subject}
        initialBody={preview?.body ?? ""}
        initialToEmail={preview?.toEmail}
        contextLabel={preview?.contextLabel}
        onSent={() => {
          setPreview(null);
        }}
        onConfigureSender={onOpenSettings}
      />
    </aside>
    </div>
  );
}