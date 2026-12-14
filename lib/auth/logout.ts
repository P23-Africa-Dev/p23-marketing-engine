import { clearAuthSession, getAuthTokenFromDocument } from "@/lib/auth/session";
import { logoutFromSalesEngine } from "@/lib/api/sales-engine-native-auth";
import { clearSalesEngineSession, getSalesEngineToken } from "@/lib/sales-engine/session";
import { getMarketingToken, logoutFromMarketingEngine } from "@/lib/api/marketing-engine";
import { isMarketingAuth } from "@/lib/config/auth-provider";
import { useAuthStore } from "@/store/auth";

/** Full sign-out (same steps as the web navbar), then a hard redirect to /login. */
export async function performLogout(): Promise<void> {
  try {
    if (isMarketingAuth) {
      await logoutFromMarketingEngine(getMarketingToken() ?? getAuthTokenFromDocument());
    } else {
      const token = getSalesEngineToken() ?? getAuthTokenFromDocument();
      if (token) await logoutFromSalesEngine(token);
      await logoutFromMarketingEngine();
    }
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
  clearSalesEngineSession();
  useAuthStore.getState().clearUser();
  window.location.href = "/login";
}
