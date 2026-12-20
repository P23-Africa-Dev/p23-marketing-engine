export const AUTH_TOKEN_COOKIE = "factory_auth_token";
export const ONBOARDING_DONE_COOKIE = "factory_onboarding_done";

const THIRTY_DAYS_IN_SECONDS = 60 * 60 * 24 * 30;

function secureAttr() {
  if (typeof window === "undefined") return "";
  return window.location.protocol === "https:" ? "; Secure" : "";
}

export function setAuthSession(token: string, onboardingCompleted: boolean) {
  if (typeof document === "undefined") {
    return;
  }

  const secure = secureAttr();
  document.cookie = `${AUTH_TOKEN_COOKIE}=${encodeURIComponent(token)}; Path=/; Max-Age=${THIRTY_DAYS_IN_SECONDS}; SameSite=Lax${secure}`;
  document.cookie = `${ONBOARDING_DONE_COOKIE}=${onboardingCompleted ? "1" : "0"}; Path=/; Max-Age=${THIRTY_DAYS_IN_SECONDS}; SameSite=Lax${secure}`;
}

export function clearAuthSession() {
  if (typeof document !== "undefined") {
    document.cookie = `${AUTH_TOKEN_COOKIE}=; Path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
    document.cookie = `${ONBOARDING_DONE_COOKIE}=; Path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  }

  if (typeof localStorage !== "undefined") {
    try {
      localStorage.clear();
    } catch (e) {
      console.warn("localStorage.clear() failed:", e);
    }
  }

  if (typeof sessionStorage !== "undefined") {
    try {
      sessionStorage.clear();
    } catch (e) {
      console.warn("sessionStorage.clear() failed:", e);
    }
  }

  if (typeof window !== "undefined" && "caches" in window) {
    try {
      caches.keys().then((names) => {
        for (const name of names) {
          caches.delete(name);
        }
      }).catch(() => {});
    } catch (e) {
      console.warn("caches.delete() failed:", e);
    }
  }
}

export function getAuthTokenFromDocument() {
  if (typeof document === "undefined") {
    return "";
  }

  const tokenCookie = document.cookie
    .split("; ")
    .find((cookie) => cookie.startsWith(`${AUTH_TOKEN_COOKIE}=`));

  if (!tokenCookie) {
    return "";
  }

  return decodeURIComponent(tokenCookie.split("=")[1] ?? "");
}

/** True when a session token is present, so authenticated queries may run. */
export function hasActiveApiSession(token?: string | null): boolean {
  return Boolean(token?.trim());
}
