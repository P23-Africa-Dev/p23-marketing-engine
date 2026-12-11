import { getSalesEngineOrgId } from "@/lib/sales-engine/session";
import { isMarketingAuth } from "@/lib/config/auth-provider";

import type { AuthUser } from "@/store/auth";

/** Workspace organization id in the Marketing Engine API (MARKETING_ORG_ID). */
const MARKETING_WORKSPACE_ID = 1;

export type ActiveCompanyContext = {
  internalId: number | null;
  publicId: string | null;
  role: string | null;
  apiCompanyId: number | string | null;
};

export function getActiveCompanyContext(
  user: AuthUser | null | undefined
): ActiveCompanyContext {
  const company = user?.active_company;
  if (!company) {
    const nativeOrgId = getSalesEngineOrgId();
    if (nativeOrgId) return { internalId: Number(nativeOrgId), publicId: nativeOrgId, role: user?.access_role ?? "member", apiCompanyId: Number(nativeOrgId) };
    // The Marketing Engine is single-tenant: CRM / Smart Leads calls use its one
    // workspace (the API ignores company_id), so signed-in users always have one.
    if (isMarketingAuth && user) {
      return { internalId: MARKETING_WORKSPACE_ID, publicId: String(MARKETING_WORKSPACE_ID), role: user.access_role ?? "member", apiCompanyId: MARKETING_WORKSPACE_ID };
    }
    return {
      internalId: null,
      publicId: null,
      role: null,
      apiCompanyId: null,
    };
  }

  return {
    internalId: company.id ?? null,
    publicId: company.company_id ?? null,
    role: company.role ?? null,
    // Prefer internal numeric id — backend company context resolves membership by companies.id.
    apiCompanyId: company.id ?? company.company_id ?? null,
  };
}
