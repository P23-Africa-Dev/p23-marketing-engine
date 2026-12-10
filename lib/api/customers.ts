"use client";

import { ApiRequestError } from "./onboarding";
import { nativeCrmRequest } from "./native-crm";
import {
  MODULES_API_BASE_URL,
  getModulesOrgId,
  getModulesToken,
} from "@/lib/sales-engine/modules-transport";
import type {
  ApiCustomer,
  ApiCustomerContact,
  ApiCustomerEngagement,
  AudiencePreview,
  CreateCustomerPayload,
  CreateDealPayload,
  CustomersListFilters,
  CustomersListResponse,
  CustomersOverview,
  CustomerTimelineResponse,
  LogActivityPayload,
  UpdateCustomerPayload,
} from "./contracts/customers";

/** Customers API (backend: /api/v1/customers, envelope { success, message, errors, data }). */

function query(params: Record<string, unknown>): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === "") return;
    search.set(key, typeof value === "boolean" ? (value ? "1" : "0") : String(value));
  });
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

export async function listCustomers(filters: CustomersListFilters = {}): Promise<CustomersListResponse> {
  const res = await nativeCrmRequest<CustomersListResponse>({ method: "GET", path: `/customers${query({ ...filters })}` });
  return res.data;
}

export async function getCustomersOverview(periodDays = 30): Promise<CustomersOverview> {
  const res = await nativeCrmRequest<CustomersOverview>({ method: "GET", path: `/customers/overview${query({ period_days: periodDays })}` });
  return res.data;
}

export async function getCustomer(id: number): Promise<ApiCustomer> {
  const res = await nativeCrmRequest<{ customer: ApiCustomer }>({ method: "GET", path: `/customers/${id}` });
  return res.data.customer;
}

export async function getCustomerTimeline(id: number, limit = 20, offset = 0): Promise<CustomerTimelineResponse> {
  const res = await nativeCrmRequest<CustomerTimelineResponse>({ method: "GET", path: `/customers/${id}/timeline${query({ limit, offset })}` });
  return res.data;
}

export async function listCustomerOwners(): Promise<Array<{ id: number; name: string; email: string; avatar_url: string | null }>> {
  const res = await nativeCrmRequest<{ items: Array<{ id: number; name: string; email: string; avatar_url: string | null }> }>({
    method: "GET",
    path: "/customers/owners",
  });
  return res.data.items;
}

export async function createCustomer(payload: CreateCustomerPayload): Promise<{ customer: ApiCustomer; merged: boolean; message: string }> {
  const res = await nativeCrmRequest<{ customer: ApiCustomer; merged: boolean }>({ method: "POST", path: "/customers", body: payload });
  return { ...res.data, message: res.message };
}

export async function updateCustomer(id: number, payload: UpdateCustomerPayload): Promise<ApiCustomer> {
  const res = await nativeCrmRequest<{ customer: ApiCustomer }>({ method: "PATCH", path: `/customers/${id}`, body: payload });
  return res.data.customer;
}

export async function createCustomerDeal(id: number, payload: CreateDealPayload): Promise<{ deal: { id: number; name: string }; customer: ApiCustomer }> {
  const res = await nativeCrmRequest<{ deal: { id: number; name: string }; customer: ApiCustomer }>({
    method: "POST",
    path: `/customers/${id}/deals`,
    body: payload,
  });
  return res.data;
}

export async function logCustomerActivity(id: number, payload: LogActivityPayload): Promise<ApiCustomer> {
  const res = await nativeCrmRequest<{ customer: ApiCustomer }>({ method: "POST", path: `/customers/${id}/activities`, body: payload });
  return res.data.customer;
}

export async function addCustomerContact(id: number, payload: Partial<ApiCustomerContact> & { name: string }): Promise<ApiCustomerContact> {
  const res = await nativeCrmRequest<{ contact: ApiCustomerContact }>({ method: "POST", path: `/customers/${id}/contacts`, body: payload });
  return res.data.contact;
}

export async function updateCustomerEngagement(
  id: number,
  engagementId: number,
  payload: Partial<Pick<ApiCustomerEngagement, "status" | "onboarding_steps_done" | "onboarding_steps_total" | "ends_at" | "value">>,
): Promise<ApiCustomer> {
  const res = await nativeCrmRequest<{ customer: ApiCustomer }>({
    method: "PATCH",
    path: `/customers/${id}/engagements/${engagementId}`,
    body: payload,
  });
  return res.data.customer;
}

export async function renewCustomerEngagement(id: number, engagementId: number): Promise<ApiCustomer> {
  const res = await nativeCrmRequest<{ customer: ApiCustomer }>({
    method: "POST",
    path: `/customers/${id}/engagements`,
    body: { renew_from_id: engagementId },
  });
  return res.data.customer;
}

export async function previewCustomerAudience(filters: CustomersListFilters & { primary_only?: boolean; sample?: number }): Promise<AudiencePreview> {
  const res = await nativeCrmRequest<AudiencePreview>({ method: "GET", path: `/customers/audience/preview${query({ ...filters })}` });
  return res.data;
}

/** Server-side CSV of every customer matching the filters (not just the visible page). */
export async function downloadCustomersExport(filters: CustomersListFilters = {}): Promise<{ blob: Blob; filename: string }> {
  const { page: _page, per_page: _perPage, ...rest } = filters;
  void _page;
  void _perPage;
  const orgId = getModulesOrgId();
  const response = await fetch(`${MODULES_API_BASE_URL}/customers/export${query({ ...rest })}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${getModulesToken() ?? ""}`,
      Accept: "text/csv",
      ...(orgId ? { "X-Organization-Id": orgId } : {}),
    },
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new ApiRequestError(payload?.message || `Export failed (${response.status}).`, response.status, payload?.errors ?? null);
  }
  const disposition = response.headers.get("content-disposition") ?? "";
  const match = disposition.match(/filename="?([^";]+)"?/i);
  return { blob: await response.blob(), filename: match?.[1] ?? "p23-customers.csv" };
}
