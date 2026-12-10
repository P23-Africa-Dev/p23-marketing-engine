"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query-keys";
import {
  createCustomer,
  createCustomerDeal,
  getCustomer,
  getCustomerTimeline,
  getCustomersOverview,
  listCustomerOwners,
  listCustomers,
  logCustomerActivity,
  renewCustomerEngagement,
  updateCustomer,
  updateCustomerEngagement,
} from "@/lib/api/customers";
import type {
  CreateCustomerPayload,
  CreateDealPayload,
  CustomersListFilters,
  LogActivityPayload,
  UpdateCustomerPayload,
} from "@/lib/api/contracts/customers";

export function useCustomers(filters: CustomersListFilters) {
  return useQuery({
    queryKey: queryKeys.customers.list(filters as Record<string, unknown>),
    queryFn: () => listCustomers(filters),
    placeholderData: keepPreviousData,
  });
}

export function useCustomersOverview(periodDays = 30) {
  return useQuery({
    queryKey: queryKeys.customers.overview(periodDays),
    queryFn: () => getCustomersOverview(periodDays),
  });
}

export function useCustomer(id: number | null) {
  return useQuery({
    queryKey: queryKeys.customers.detail(id ?? "none"),
    queryFn: () => getCustomer(id as number),
    enabled: id !== null,
  });
}

export function useCustomerTimeline(id: number | null, limit = 12) {
  return useQuery({
    queryKey: [...queryKeys.customers.timeline(id ?? "none"), limit],
    queryFn: () => getCustomerTimeline(id as number, limit),
    enabled: id !== null,
  });
}

export function useCustomerOwners() {
  return useQuery({
    queryKey: queryKeys.customers.owners(),
    queryFn: listCustomerOwners,
    staleTime: 5 * 60 * 1000,
  });
}

/** Every customer write changes the list, KPIs, detail and timeline; CRM-facing writes also touch CRM. */
function useInvalidateCustomers() {
  const queryClient = useQueryClient();
  return (options?: { crm?: boolean }) => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.customers.all });
    if (options?.crm) void queryClient.invalidateQueries({ queryKey: ["crm"] });
  };
}

export function useCreateCustomer() {
  const invalidate = useInvalidateCustomers();
  return useMutation({
    mutationFn: (payload: CreateCustomerPayload) => createCustomer(payload),
    onSuccess: () => invalidate(),
  });
}

export function useUpdateCustomer(id: number | null) {
  const invalidate = useInvalidateCustomers();
  return useMutation({
    mutationFn: (payload: UpdateCustomerPayload) => updateCustomer(id as number, payload),
    onSuccess: () => invalidate(),
  });
}

export function useCreateCustomerDeal(id: number | null) {
  const invalidate = useInvalidateCustomers();
  return useMutation({
    mutationFn: (payload: CreateDealPayload) => createCustomerDeal(id as number, payload),
    onSuccess: () => invalidate({ crm: true }),
  });
}

export function useLogCustomerActivity(id: number | null) {
  const invalidate = useInvalidateCustomers();
  return useMutation({
    mutationFn: (payload: LogActivityPayload) => logCustomerActivity(id as number, payload),
    onSuccess: () => invalidate(),
  });
}

export function useRenewCustomerEngagement(id: number | null) {
  const invalidate = useInvalidateCustomers();
  return useMutation({
    mutationFn: (engagementId: number) => renewCustomerEngagement(id as number, engagementId),
    onSuccess: () => invalidate(),
  });
}

export function useUpdateCustomerEngagement(id: number | null) {
  const invalidate = useInvalidateCustomers();
  return useMutation({
    mutationFn: (args: { engagementId: number; payload: Parameters<typeof updateCustomerEngagement>[2] }) =>
      updateCustomerEngagement(id as number, args.engagementId, args.payload),
    onSuccess: () => invalidate(),
  });
}
