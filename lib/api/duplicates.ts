import { ApiRequestError } from "./onboarding";
import { nativeCrmRequest } from "./native-crm";
import { SalesEngineApiError } from "./sales-engine";
import type { DuplicateReview } from "./contracts/duplicate";
import type { CrmLead } from "./contracts/crm-lead";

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

export async function fetchDuplicateReviews(): Promise<DuplicateReview[]> {
  return duplicateApiRequest<DuplicateReview[]>("/admin/crm/duplicates");
}

export async function mergeDuplicateReview(id: number): Promise<CrmLead> {
  return duplicateApiRequest<CrmLead>(`/admin/crm/duplicates/${id}/merge`, { method: "POST" });
}

export async function keepBothDuplicateReview(id: number): Promise<CrmLead> {
  return duplicateApiRequest<CrmLead>(`/admin/crm/duplicates/${id}/keep-both`, { method: "POST" });
}

export async function dismissDuplicateReview(id: number): Promise<void> {
  await duplicateApiRequest<void>(`/admin/crm/duplicates/${id}`, { method: "DELETE" });
}
