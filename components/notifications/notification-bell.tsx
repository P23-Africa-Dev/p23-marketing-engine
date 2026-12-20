"use client";

import { useState } from "react";
import { Bell } from "lucide-react";
import { useUnreadCount } from "@/hooks/use-notifications";
import { NotificationPanel } from "./notification-panel";

/** Bell button with the unread count; opens the notification panel. Used on desktop and mobile. */
export function NotificationBell({ className = "", iconSize = 18 }: { className?: string; iconSize?: number }) {
  const { data } = useUnreadCount();
  const unreadCount = data?.unread_count ?? 0;
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
        className={`relative flex shrink-0 items-center justify-center rounded-full border border-[#294f5d]/80 bg-[#0c2a32]/90 text-white transition-colors hover:border-[#2ae9c9]/60 active:scale-95 cursor-pointer ${className}`}
      >
        <Bell size={iconSize} />
        {unreadCount > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white ring-2 ring-[#061a20]">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        ) : null}
      </button>
      <NotificationPanel open={open} onClose={() => setOpen(false)} />
    </>
  );
}
