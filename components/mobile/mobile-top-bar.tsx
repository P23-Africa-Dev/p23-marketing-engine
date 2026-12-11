"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bell, ChevronLeft } from "lucide-react";
import { NotificationPanel } from "@/components/notifications/notification-panel";
import { useUnreadCount } from "@/hooks/use-notifications";
import { useAuthStore } from "@/store/auth";
import { getActiveCompanyContext } from "@/lib/company-context";

const NAV_STACK_KEY = "p23:mobile:nav-stack";
const MAX_STACK_LENGTH = 30;

/** Where "back" goes when there is no in-app history (deep link / cold start). */
function parentOf(path: string): string {
  if (path.startsWith("/crm/leads/")) return "/crm/leads";
  if (path.startsWith("/crm/")) return "/crm/leads";
  if (path.startsWith("/legacy/")) return "/legacy";
  if (path.startsWith("/sales-engine/")) return "/sales-engine/outreach";
  return "/dashboard";
}

function readNavStack(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(NAV_STACK_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

function writeNavStack(stack: string[]) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(NAV_STACK_KEY, JSON.stringify(stack.slice(-MAX_STACK_LENGTH)));
  } catch {
    // ignore storage errors
  }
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
 * Phone app top bar: hidden on the dashboard home screen (where notifications
 * sit in the greeting header), and shows a Back button + notification bell on
 * every other PWA screen so users can always return to where they came from.
 */
export function MobileTopBar() {
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const path = pathname.replace(/^\/m(?=\/|$)/, "") || "/";
  const isPoppingRef = useRef(false);

  // Track in-app navigation history across client-side App Router transitions.
  useEffect(() => {
    const stack = readNavStack();
    if (isPoppingRef.current) {
      isPoppingRef.current = false;
      if (stack.length > 1 && stack[stack.length - 2] === path) {
        stack.pop();
        writeNavStack(stack);
        return;
      }
    }
    if (stack[stack.length - 1] !== path) {
      stack.push(path);
      writeNavStack(stack);
    }
  }, [path]);

  if (path === "/dashboard" || path === "/") {
    return null;
  }

  function goBack() {
    const stack = readNavStack();
    if (stack.length > 1) {
      isPoppingRef.current = true;
      router.back();
      return;
    }
    const cameFromApp = typeof document !== "undefined" && document.referrer.startsWith(window.location.origin);
    if (cameFromApp && window.history.length > 1) {
      router.back();
      return;
    }
    router.push(parentOf(path));
  }

  return (
    <div className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#061a20]/85 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div className="flex h-14 items-center justify-between gap-3 px-4">
        <button
          type="button"
          onClick={goBack}
          aria-label="Go back"
          className="inline-flex h-10 items-center gap-1 rounded-full border border-[#294f5d]/80 bg-[#0c2a32]/90 pl-2.5 pr-3.5 text-[13px] font-semibold text-white transition-colors hover:border-[#2ae9c9]/60 active:scale-95"
        >
          <ChevronLeft size={18} />
          <span>Back</span>
        </button>

        <MobileNotificationButton />
      </div>
    </div>
  );
}
