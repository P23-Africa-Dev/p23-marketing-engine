import { ApiRequestError } from "./onboarding";
import { nativeCrmRequest } from "./native-crm";
import { SalesEngineApiError } from "./sales-engine";
import { MODULES_API_BASE_URL, MODULES_USE_MARKETING_API } from "@/lib/sales-engine/modules-transport";
import type { DuplicateReview } from "./contracts/duplicate";
import type { CrmLead } from "./contracts/crm-lead";
import {
  dummyDismissDuplicateReview,
  dummyFetchDuplicateReviews,
  dummyKeepBothDuplicateReview,
  dummyMergeDuplicateReview,
  markCrmFallbackActive,
} from "@/lib/crm/dummy-store";

function shouldFallback(error: unknown): boolean {
  // The Marketing Engine API serves the duplicate queue itself: never show
  // demo records there, surface the real error instead.
  if (MODULES_USE_MARKETING_API) return false;
  const status =
    error instanceof ApiRequestError || error instanceof SalesEngineApiError ? error.status : null;
  if (status !== null) {
    return status === 0 || status === 404 || status === 405 || status === 501;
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
  // nativeCrmRequest maps /admin/crm/* to /crm/* on the configured CRM API.
  const res = await nativeCrmRequest<T>({
    method: options.method ?? "GET",
    path,
    body: options.body,
  });
  return res.data;
}

async function withDuplicateFallback<T>(
  liveCall: () => Promise<T>,
  dummyCall: () => T,
): Promise<T> {
  if (!MODULES_API_BASE_URL && !MODULES_USE_MARKETING_API) {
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
