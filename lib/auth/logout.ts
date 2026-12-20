import { clearAuthSession, getAuthTokenFromDocument } from "@/lib/auth/session";
import { getMarketingToken, logoutFromMarketingEngine } from "@/lib/api/marketing-engine";
import { useAuthStore } from "@/store/auth";

/** Full sign-out (web navbar and mobile app alike), then a hard redirect to /login. */
export async function performLogout(): Promise<void> {
  try {
    await logoutFromMarketingEngine(getMarketingToken() ?? getAuthTokenFromDocument());
  } catch {
    // Continue local cleanup even if the API call fails.
  }

  // Purge the service worker's page/API caches so the next user sees nothing stale.
  try {
    navigator.serviceWorker?.controller?.postMessage({ type: "CLEAR_USER_CACHES" });
  } catch {
    // ignore
  }

  clearAuthSession();
  useAuthStore.getState().clearUser();
  window.location.href = "/login";
}
