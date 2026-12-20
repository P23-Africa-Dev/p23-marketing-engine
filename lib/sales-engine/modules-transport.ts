/**
 * Transport for the Smart Leads, Social Listening, CRM and reporting modules.
 *
 * Every module is served by this repo's Laravel API (/backend) with the
 * Marketing Engine Sanctum token. The workspace is single-tenant, so no
 * organization header is sent.
 */
import {
  MARKETING_API_BASE_URL,
  MARKETING_UNAUTHORIZED_EVENT,
  getMarketingToken,
} from "@/lib/api/marketing-engine";

export const MODULES_API_BASE_URL = MARKETING_API_BASE_URL;

export function getModulesToken(): string | null {
  return getMarketingToken();
}

/** Lets the app-wide Marketing Engine handler sign the user out on a 401. */
export function notifyModulesUnauthorized(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(MARKETING_UNAUTHORIZED_EVENT));
  }
}
