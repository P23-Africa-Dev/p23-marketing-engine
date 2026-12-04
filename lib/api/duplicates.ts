import { SALES_ENGINE_API_BASE_URL, SalesEngineApiError } from "./sales-engine";
import { getSalesEngineToken } from "@/lib/sales-engine/session";
import { getAuthTokenFromDocument } from "@/lib/auth/session";
import type { DuplicateReview } from "./contracts/duplicate";
import type { CrmLead } from "./contracts/crm-lead";
import type { ApiEnvelope } from "./contracts/envelope";
import {
  dummyDismissDuplicateReview,
  dummyFetchDuplicateReviews,
  dummyKeepBothDuplicateReview,
  dummyMergeDuplicateReview,
  markCrmFallbackActive,
} from "@/lib/crm/dummy-store";

function shouldFallback(error: unknown): boolean {
  if (error instanceof SalesEngineApiError) {
    return (
      error.status === 0 ||
      error.status === 404 ||
      error.status === 405 ||
      error.status === 501
    );
  }
  return error instanceof TypeError;
}

async function duplicateApiRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "DELETE";
    body?: unknown;
  } = {}
): Promise<T> {
  if (!SALES_ENGINE_API_BASE_URL) {
    throw new SalesEngineApiError("API base URL not configured", 0);
  }

  const token = getSalesEngineToken() || getAuthTokenFromDocument();
  const url = `${SALES_ENGINE_API_BASE_URL}${path}`;

  const res = await fetch(url, {
    method: options.method ?? "GET",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const payload: ApiEnvelope<T> = await res.json().catch(() => ({
    success: false,
    message: "Failed to parse response",
    data: null as unknown as T,
  }));

  if (!res.ok || payload.success === false) {
    throw new SalesEngineApiError(payload.message || `Request failed with status ${res.status}`, res.status);
  }

  return payload.data;
}

async function withDuplicateFallback<T>(
  liveCall: () => Promise<T>,
  dummyCall: () => T,
): Promise<T> {
  if (!SALES_ENGINE_API_BASE_URL) {
    markCrmFallbackActive();
    return dummyCall();
  }
  try {
    return await liveCall();
  } catch (error) {
    if (shouldFallback(error)) {
      markCrmFallbackActive();
      return dummyCall();
    }
    throw error;
  }
}

export async function fetchDuplicateReviews(): Promise<DuplicateReview[]> {
  return withDuplicateFallback(
    () => duplicateApiRequest<DuplicateReview[]>("/admin/crm/duplicates"),
    () => dummyFetchDuplicateReviews(),
  );
}

export async function mergeDuplicateReview(id: number): Promise<CrmLead> {
  return withDuplicateFallback(
    () =>
      duplicateApiRequest<CrmLead>(`/admin/crm/duplicates/${id}/merge`, {
        method: "POST",
      }),
    () => dummyMergeDuplicateReview(id),
  );
}

export async function keepBothDuplicateReview(id: number): Promise<CrmLead> {
  return withDuplicateFallback(
    () =>
      duplicateApiRequest<CrmLead>(`/admin/crm/duplicates/${id}/keep-both`, {
        method: "POST",
      }),
    () => dummyKeepBothDuplicateReview(id),
  );
}

export async function dismissDuplicateReview(id: number): Promise<void> {
  await withDuplicateFallback(
    () =>
      duplicateApiRequest<void>(`/admin/crm/duplicates/${id}`, {
        method: "DELETE",
      }),
    () => dummyDismissDuplicateReview(id),
  );
}
