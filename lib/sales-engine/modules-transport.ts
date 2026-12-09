/**
 * Transport for the Smart Leads, Social Listening and CRM modules.
 *
 * With NEXT_PUBLIC_AUTH_PROVIDER=marketing these modules are served by this
 * repo's Laravel API (/backend), which re-implements the Sales Engine
 * contract under the same paths. Requests use the Marketing Engine base URL
 * and Sanctum token. Otherwise they keep talking to the external Sales
 * Engine with its own session.
 */
import { isMarketingAuth } from "@/lib/config/auth-provider";
import {
  MARKETING_API_BASE_URL,
  MARKETING_UNAUTHORIZED_EVENT,
  getMarketingToken,
} from "@/lib/api/marketing-engine";
import { resolveSalesEngineApiUrl } from "@/lib/api/sales-engine-url";
import { getSalesEngineOrgId, getSalesEngineToken } from "@/lib/sales-engine/session";

export const MODULES_USE_MARKETING_API = isMarketingAuth;

export const MODULES_API_BASE_URL = MODULES_USE_MARKETING_API
  ? MARKETING_API_BASE_URL
  : resolveSalesEngineApiUrl(
      process.env.NEXT_PUBLIC_SALES_ENGINE_API_URL,
      process.env.NEXT_PUBLIC_API_BASE_URL,
    );

export function getModulesToken(): string | null {
  return MODULES_USE_MARKETING_API ? getMarketingToken() : getSalesEngineToken();
}

/** The Marketing Engine is single-tenant, so no organization header is sent. */
export function getModulesOrgId(): string | null {
  return MODULES_USE_MARKETING_API ? null : getSalesEngineOrgId();
}

/** Lets the app-wide Marketing Engine handler sign the user out on a 401. */
export function notifyModulesUnauthorized(): void {
  if (MODULES_USE_MARKETING_API && typeof window !== "undefined") {
    window.dispatchEvent(new Event(MARKETING_UNAUTHORIZED_EVENT));
  }
}
