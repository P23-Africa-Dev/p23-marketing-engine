"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  approveLegacyBrn,
  bulkDeleteLegacyContacts,
  declineLegacyBrn,
  deleteLegacyBrn,
  deleteLegacyContact,
  getIncompleteForm,
  getIncompleteStats,
  getLegacyAssessment,
  getLegacyAssessmentStats,
  getLegacyBrn,
  getLegacyBrnStats,
  getLegacyContact,
  getLegacyContactStats,
  getLegacySyncStatus,
  listIncompleteForms,
  listLegacyAssessments,
  listLegacyBrn,
  listLegacyContacts,
  type AssessmentFilters,
  type IncompleteFilters,
  type IncompleteForm,
  type BrnFilters,
  type BrnTier,
  type ContactFilters,
} from "@/lib/api/legacy";
import { fetchMarketingMe, getMarketingToken, MarketingApiError } from "@/lib/api/marketing-engine";

export const legacyKeys = {
  all: ["legacy"] as const,
  me: () => [...legacyKeys.all, "me"] as const,
  sync: () => [...legacyKeys.all, "sync-status"] as const,
  contacts: () => [...legacyKeys.all, "contacts"] as const,
  contactList: (filters: ContactFilters) => [...legacyKeys.contacts(), "list", filters] as const,
  contactStats: () => [...legacyKeys.contacts(), "stats"] as const,
  contact: (id: number) => [...legacyKeys.contacts(), "detail", id] as const,
  brn: () => [...legacyKeys.all, "brn"] as const,
  brnList: (filters: BrnFilters) => [...legacyKeys.brn(), "list", filters] as const,
  brnStats: () => [...legacyKeys.brn(), "stats"] as const,
  brnDetail: (id: number) => [...legacyKeys.brn(), "detail", id] as const,
  assessments: () => [...legacyKeys.all, "assessments"] as const,
  assessmentList: (filters: AssessmentFilters) => [...legacyKeys.assessments(), "list", filters] as const,
  assessmentStats: () => [...legacyKeys.assessments(), "stats"] as const,
  assessment: (id: number) => [...legacyKeys.assessments(), "detail", id] as const,
  incomplete: (form: IncompleteForm) => [...legacyKeys.all, "incomplete", form] as const,
};

/** Don't retry auth/permission/validation errors. */
function retry(failureCount: number, error: unknown) {
  if (error instanceof MarketingApiError && error.status >= 400 && error.status < 500) return false;
  return failureCount < 2;
}

/** The signed-in Marketing Engine user (null when there is no token). */
export function useMarketingMe() {
  return useQuery({
    queryKey: legacyKeys.me(),
    queryFn: async () => (getMarketingToken() ? fetchMarketingMe() : null),
    staleTime: 5 * 60 * 1000,
    retry,
  });
}

export function useLegacySyncStatus(enabled = true) {
  return useQuery({
    queryKey: legacyKeys.sync(),
    queryFn: getLegacySyncStatus,
    refetchInterval: 60 * 1000,
    enabled,
    retry,
  });
}

// ---- Contacts ------------------------------------------------------------------

export function useLegacyContacts(filters: ContactFilters, enabled = true) {
  return useQuery({
    queryKey: legacyKeys.contactList(filters),
    queryFn: () => listLegacyContacts(filters),
    placeholderData: keepPreviousData,
    enabled,
    retry,
  });
}

export function useLegacyContactStats(enabled = true) {
  return useQuery({ queryKey: legacyKeys.contactStats(), queryFn: getLegacyContactStats, enabled, retry });
}

export function useLegacyContact(id: number | null) {
  return useQuery({
    queryKey: legacyKeys.contact(id ?? 0),
    queryFn: () => getLegacyContact(id as number),
    enabled: id !== null,
    retry,
  });
}

export function useDeleteLegacyContact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteLegacyContact(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: legacyKeys.contacts() }),
  });
}

export function useBulkDeleteLegacyContacts() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: number[]) => bulkDeleteLegacyContacts(ids),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: legacyKeys.contacts() }),
  });
}

// ---- BRN -----------------------------------------------------------------------

export function useLegacyBrnList(filters: BrnFilters, enabled = true) {
  return useQuery({
    queryKey: legacyKeys.brnList(filters),
    queryFn: () => listLegacyBrn(filters),
    placeholderData: keepPreviousData,
    enabled,
    retry,
  });
}

export function useLegacyBrnStats(enabled = true) {
  return useQuery({ queryKey: legacyKeys.brnStats(), queryFn: getLegacyBrnStats, enabled, retry });
}

export function useLegacyBrn(id: number | null) {
  return useQuery({
    queryKey: legacyKeys.brnDetail(id ?? 0),
    queryFn: () => getLegacyBrn(id as number),
    enabled: id !== null,
    retry,
  });
}

export function useApproveLegacyBrn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, tier }: { id: number; tier: BrnTier }) => approveLegacyBrn(id, tier),
    onSuccess: (result) => {
      queryClient.setQueryData(legacyKeys.brnDetail(result.data.id), result.data);
      return queryClient.invalidateQueries({ queryKey: legacyKeys.brn() });
    },
  });
}

export function useDeclineLegacyBrn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => declineLegacyBrn(id),
    onSuccess: (result) => {
      queryClient.setQueryData(legacyKeys.brnDetail(result.data.id), result.data);
      return queryClient.invalidateQueries({ queryKey: legacyKeys.brn() });
    },
  });
}

export function useDeleteLegacyBrn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteLegacyBrn(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: legacyKeys.brn() }),
  });
}

// ---- Readiness assessments -----------------------------------------------------

export function useLegacyAssessments(filters: AssessmentFilters, enabled = true) {
  return useQuery({
    queryKey: legacyKeys.assessmentList(filters),
    queryFn: () => listLegacyAssessments(filters),
    placeholderData: keepPreviousData,
    enabled,
    retry,
  });
}

export function useLegacyAssessmentStats(enabled = true) {
  return useQuery({ queryKey: legacyKeys.assessmentStats(), queryFn: getLegacyAssessmentStats, enabled, retry });
}

export function useLegacyAssessment(id: number | null) {
  return useQuery({
    queryKey: legacyKeys.assessment(id ?? 0),
    queryFn: () => getLegacyAssessment(id as number),
    enabled: id !== null,
    retry,
  });
}

// ---- Unfinished website forms ---------------------------------------------------

export function useIncompleteForms(form: IncompleteForm, filters: IncompleteFilters, enabled = true) {
  return useQuery({
    queryKey: [...legacyKeys.incomplete(form), "list", filters],
    queryFn: () => listIncompleteForms(form, filters),
    placeholderData: keepPreviousData,
    enabled,
    retry,
  });
}

export function useIncompleteStats(form: IncompleteForm, enabled = true) {
  return useQuery({ queryKey: [...legacyKeys.incomplete(form), "stats"], queryFn: () => getIncompleteStats(form), enabled, retry });
}

export function useIncompleteForm(form: IncompleteForm, id: number | null) {
  return useQuery({
    queryKey: [...legacyKeys.incomplete(form), "detail", id ?? 0],
    queryFn: () => getIncompleteForm(form, id as number),
    enabled: id !== null,
    retry,
  });
}
