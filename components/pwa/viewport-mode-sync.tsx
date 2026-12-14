"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { MOBILE_MAX_WIDTH, VIEWPORT_COOKIE, classifyDevice, type ViewportClass } from "@/lib/pwa/device";
import { hasMobileScreen, stripMobilePrefix } from "@/lib/pwa/mobile-routes";
import { readViewPreference } from "@/lib/pwa/view-preference";

const QUERY = `(max-width: ${MOBILE_MAX_WIDTH}px)`;

function readViewportCookie(): ViewportClass | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${VIEWPORT_COOKIE}=(narrow|wide)`));
  return (match?.[1] as ViewportClass | undefined) ?? null;
}

function writeViewportCookie(value: ViewportClass) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${VIEWPORT_COOKIE}=${value}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}

const SWITCH_KEY = "p23-vp-switch";

/** Loop guard: at most one automatic switch per page every few seconds. */
function recentlySwitched(route: string): boolean {
  try {
    const raw = sessionStorage.getItem(SWITCH_KEY);
    if (!raw) return false;
    const { route: last, at } = JSON.parse(raw) as { route: string; at: number };
    return last === route && Date.now() - at < 4000;
  } catch {
    return false;
  }
}

function markSwitched(route: string) {
  try {
    sessionStorage.setItem(SWITCH_KEY, JSON.stringify({ route, at: Date.now() }));
  } catch {
    // ignore
  }
}

/**
 * Keeps the phone app / web app in step with the window width on desktops and
 * tablets: shrinking a window to phone width switches to the phone app, and
 * widening it switches back — no manual refresh. Phones are left to the server
 * (they always get the app). Mounted once in the root layout.
 */
export function ViewportModeSync() {
  const pathname = usePathname() ?? "/";

  useEffect(() => {
    if (classifyDevice(navigator.userAgent) === "phone") return;

    const mq = window.matchMedia(QUERY);
    let timer: number | undefined;

    const sync = () => {
      const next: ViewportClass = mq.matches ? "narrow" : "wide";
      const changed = readViewportCookie() !== next;
      if (changed) writeViewportCookie(next);

      // Which tree is on screen now, and which one should be?
      const showingMobile = document.documentElement.classList.contains("p23-has-bottom-nav");
      const route = stripMobilePrefix(window.location.pathname);
      const wantMobile = next === "narrow" && readViewPreference() !== "web" && hasMobileScreen(route);
      if (showingMobile !== wantMobile && !recentlySwitched(route)) {
        markSwitched(route);
        window.location.replace(window.location.pathname + window.location.search + window.location.hash);
      }
    };

    const onChange = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(sync, 200);
    };

    // Wait a tick so the mobile shell has marked <html> before the first check.
    timer = window.setTimeout(sync, 50);
    mq.addEventListener("change", onChange);
    return () => {
      window.clearTimeout(timer);
      mq.removeEventListener("change", onChange);
    };
  }, [pathname]);

  return null;
}
