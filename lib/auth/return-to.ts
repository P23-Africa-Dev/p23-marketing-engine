import { isMarketingAuth } from "@/lib/config/auth-provider";

/**
 * "Take me back where I was": the app remembers the last page a signed-in user
 * visited, so after logging out, or losing the session, they return to it when
 * they sign in again. Anyone else signing in on the same browser lands on the
 * default page instead.
 *
 * Stored in a cookie, not localStorage, because clearAuthSession() wipes
 * localStorage on logout and session expiry.
 */

export const RETURN_TO_COOKIE = "p23_return_to";

/** Where people land after signing in when there is nowhere to return to. */
export const DEFAULT_APP_PATH = isMarketingAuth ? "/dashboard" : "/sales-engine";

const THIRTY_DAYS_IN_SECONDS = 60 * 60 * 24 * 30;
const MAX_PATH_LENGTH = 512;

/** Pages that must never be a return target (auth screens, onboarding, API). */
const EXCLUDED_PREFIXES = [
  "/login",
  "/register",
  "/signup",
  "/verify-otp",
  "/forgot-password",
  "/reset-password",
  "/complete-onboarding",
  "/onboarding",
  "/agent/login",
  "/api",
];

/**
 * Returns the path if it is a safe same-site app path, otherwise null.
 * Rejects absolute URLs, protocol-relative ("//host") and backslash tricks.
 */
export function safeReturnPath(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const value = raw.trim();
  if (value.length === 0 || value.length > MAX_PATH_LENGTH) return null;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null;
  // Control characters and anything that could smuggle a scheme or host.
  if (/[\u0000-\u001f]/.test(value) || /^\/[a-z][a-z0-9+.-]*:/i.test(value)) return null;

  const pathname = value.split(/[?#]/)[0];
  if (pathname === "/") return null;
  if (EXCLUDED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) return null;

  return value.split("#")[0];
}

type Stored = { user: string; path: string };

function readStored(): Stored | null {
  if (typeof document === "undefined") return null;
  const entry = document.cookie.split("; ").find((c) => c.startsWith(`${RETURN_TO_COOKIE}=`));
  if (!entry) return null;

  try {
    const parsed = JSON.parse(decodeURIComponent(entry.slice(RETURN_TO_COOKIE.length + 1))) as Partial<Stored>;
    const path = safeReturnPath(parsed.path);
    return path && typeof parsed.user === "string" ? { user: parsed.user, path } : null;
  } catch {
    return null;
  }
}

/** Remember the page a signed-in user is on (called on every navigation). */
export function rememberLocation(path: string, userId: string | number | null | undefined) {
  if (typeof document === "undefined" || userId === null || userId === undefined || userId === "") return;
  const safe = safeReturnPath(path);
  if (!safe) return;

  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  const value = encodeURIComponent(JSON.stringify({ user: String(userId), path: safe } satisfies Stored));
  document.cookie = `${RETURN_TO_COOKIE}=${value}; Path=/; Max-Age=${THIRTY_DAYS_IN_SECONDS}; SameSite=Lax${secure}`;
}

/**
 * Where to send a user right after they sign in:
 *  1. an explicit ?next= from the page that sent them to the login screen,
 *  2. the last page this same user was on in this browser,
 *  3. the default landing page (the main dashboard).
 */
export function resolvePostLoginPath(userId: string | number, next?: string | null): string {
  const explicit = safeReturnPath(next);
  if (explicit) return explicit;

  const stored = readStored();
  if (stored && stored.user === String(userId)) return stored.path;

  return DEFAULT_APP_PATH;
}

/** Current page as a return target, e.g. for /login?next=... */
export function currentLocation(): string | null {
  if (typeof window === "undefined") return null;
  return safeReturnPath(`${window.location.pathname}${window.location.search}`);
}

/** Login URL that brings the user back to the current page afterwards. */
export function loginUrlWithReturn(loginPath = "/login", extra?: URLSearchParams): string {
  const params = new URLSearchParams(extra);
  const here = currentLocation();
  if (here) params.set("next", here);
  const query = params.toString();
  return query ? `${loginPath}?${query}` : loginPath;
}
