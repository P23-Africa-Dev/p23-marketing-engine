import { VIEW_COOKIE, type ViewPreference } from "@/lib/pwa/device";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/** Switches between the mobile app and the web app, then reloads the current page. */
export function setViewPreference(view: ViewPreference, redirectTo?: string): void {
  if (typeof document === "undefined") return;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${VIEW_COOKIE}=${view}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; SameSite=Lax${secure}`;
  const target = redirectTo ?? window.location.pathname.replace(/^\/m(?=\/|$)/, "") + window.location.search;
  window.location.assign(target || "/dashboard");
}

export function readViewPreference(): ViewPreference | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${VIEW_COOKIE}=(mobile|web)`));
  return (match?.[1] as ViewPreference | undefined) ?? null;
}
