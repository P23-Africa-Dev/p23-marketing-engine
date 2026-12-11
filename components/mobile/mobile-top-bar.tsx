"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, ChevronLeft } from "lucide-react";
import { P23BrandMark } from "@/components/brand/p23-brand-mark";
import { NotificationPanel } from "@/components/notifications/notification-panel";
import { useUnreadCount } from "@/hooks/use-notifications";
import { useAuthStore } from "@/store/auth";
import { getActiveCompanyContext } from "@/lib/company-context";
import { MOBILE_TABS } from "@/components/mobile/bottom-nav";

/** Bottom-nav roots: these show the P23 logo instead of a back button. */
const TAB_ROOTS = new Set(MOBILE_TABS.map((tab) => tab.href));

/** Where "back" goes when there is no in-app history (deep link / cold start). */
function parentOf(path: string): string {
  if (path.startsWith("/crm/leads/")) return "/crm/leads";
  if (path.startsWith("/legacy/")) return "/legacy";
  if (path.startsWith("/sales-engine/")) return "/sales-engine/outreach";
  return "/more";
}

/** Reusable notification bell trigger + slide-over panel for the mobile PWA. */
export function MobileNotificationButton({ className = "" }: { className?: string }) {
  const user = useAuthStore((s) => s.user);
  const { apiCompanyId } = getActiveCompanyContext(user);
  const { data: unread } = useUnreadCount(apiCompanyId ?? undefined);
  const unreadCount = unread?.unread_count ?? 0;
  const [notifOpen, setNotifOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setNotifOpen(true)}
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
        className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#294f5d]/80 bg-[#0c2a32]/90 text-white transition-colors hover:border-[#2ae9c9]/60 active:scale-95 ${className}`}
      >
        <Bell size={18} />
        {unreadCount > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white ring-2 ring-[#061a20]">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        ) : null}
      </button>
      <NotificationPanel open={notifOpen} onClose={() => setNotifOpen(false)} />
    </>
  );
}

/**
 * Phone app top bar (Factory PWA pattern): back button on every inner page,
 * P23 logo on the tab roots, notification bell (with unread badge) on the right
 * that opens the notifications panel. Hidden on the dashboard home screen where
 * the notification bell is integrated directly into the greeting header.
 */
export function MobileTopBar() {
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const path = pathname.replace(/^\/m(?=\/|$)/, "") || "/";

  if (path === "/dashboard" || path === "/") {
    return null;
  }

  const isRoot = TAB_ROOTS.has(path);

  function goBack() {
    // Same-origin history entry → real back; otherwise go to the logical parent.
    const cameFromApp = typeof document !== "undefined" && document.referrer.startsWith(window.location.origin);
    if (cameFromApp && window.history.length > 1) {
      router.back();
    } else {
      router.push(parentOf(path));
    }
  }

  return (
    <div className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#061a20]/85 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div className="flex h-14 items-center justify-between gap-3 px-4">
        {isRoot ? (
          <Link href="/dashboard" aria-label="P23 Africa Dashboard" className="flex items-center">
            <P23BrandMark height={26} />
          </Link>
        ) : (
          <button
            type="button"
            onClick={goBack}
            aria-label="Go back"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-[#294f5d] bg-[#0c2a32] text-white transition-colors hover:border-[#2ae9c9]/60 active:scale-95"
          >
            <ChevronLeft size={20} />
          </button>
        )}

        <MobileNotificationButton />
      </div>
    </div>
  );
}
