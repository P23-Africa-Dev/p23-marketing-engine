"use client";

import { ApiRequestError, type ApiEnvelope } from "./onboarding";
import {
  MODULES_API_BASE_URL,
  getModulesToken,
  notifyModulesUnauthorized,
} from "@/lib/sales-engine/modules-transport";

export async function nativeCrmRequest<T>({ method, path, body, token }: {
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  path: string; body?: unknown; token?: string;
}): Promise<ApiEnvelope<T>> {
  const nativePath = path.replace(/^\/(admin|agent)\/crm/, "/crm");
  let response: Response;
  try {
    response = await fetch(`${MODULES_API_BASE_URL}${nativePath}`, {
      method,
      headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${getModulesToken() || token || ""}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiRequestError("Network error. Please check your connection.", 0);
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) notifyModulesUnauthorized();
    const message = response.status === 404 && /route .*could not be found/i.test(payload?.message || "")
      ? "This CRM feature is not available on the server yet. Deploy the latest backend and run its migrations."
      : payload?.message || "CRM request failed.";
    throw new ApiRequestError(message, response.status, payload?.errors);
  }
  return { success: true, message: payload?.message || "", errors: null, data: payload.data };
}
