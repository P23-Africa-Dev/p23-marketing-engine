"use client";

/**
 * Request helper for the CRM email, mailbox and lead-field clients ported
 * from Factory23. Same signature and envelope as Factory23's apiRequest, but
 * sent to the CRM modules API (the Marketing Engine with
 * NEXT_PUBLIC_AUTH_PROVIDER=marketing) with its session token. Factory23 role
 * prefixes (/admin, /agent) are dropped: one API serves every role.
 */
import { ApiRequestError, type ApiEnvelope } from "./onboarding";
import {
  MODULES_API_BASE_URL,
  getModulesOrgId,
  getModulesToken,
  notifyModulesUnauthorized,
} from "@/lib/sales-engine/modules-transport";

export type { ApiEnvelope };

type CrmModuleRequestOptions = {
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  path: string;
  body?: unknown;
  token?: string;
};

export function crmModuleUrl(path: string): string {
  return `${MODULES_API_BASE_URL}${path.replace(/^\/(admin|agent)(?=\/)/, "")}`;
}

export function crmModuleAuthHeaders(token?: string): Record<string, string> {
  const authToken = getModulesToken() || token || "";
  const orgId = getModulesOrgId();
  return {
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    ...(orgId ? { "X-Organization-Id": orgId } : {}),
  };
}

export async function apiRequest<TData>({
  method,
  path,
  body,
  token,
}: CrmModuleRequestOptions): Promise<ApiEnvelope<TData>> {
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;

  let response: Response;
  try {
    response = await fetch(crmModuleUrl(path), {
      method,
      headers: {
        Accept: "application/json",
        ...(isFormData ? {} : { "Content-Type": "application/json" }),
        ...crmModuleAuthHeaders(token),
      },
      body: body === undefined ? undefined : isFormData ? (body as FormData) : JSON.stringify(body),
    });
  } catch {
    throw new ApiRequestError("Network error. Please check your connection.", 0, null);
  }

  let payload: ApiEnvelope<TData> & { code?: string };
  try {
    payload = (await response.json()) as ApiEnvelope<TData> & { code?: string };
  } catch {
    throw new ApiRequestError(
      response.status >= 500 ? "Server error. Please try again shortly." : "Request failed.",
      response.status,
      null,
    );
  }

  if (!response.ok || payload.success === false) {
    if (response.status === 401) notifyModulesUnauthorized();
    const retryAfterHeader = response.headers.get("Retry-After");
    const retryAfter = retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : undefined;
    throw new ApiRequestError(
      payload.message || "Request failed.",
      response.status,
      payload.errors ?? null,
      payload.code,
      Number.isFinite(retryAfter) ? retryAfter : undefined,
    );
  }

  return {
    success: true,
    message: payload.message ?? "",
    errors: null,
    data: (payload.data ?? (payload as unknown as TData)) as TData,
  };
}
