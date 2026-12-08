"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import {
  backfillLegacyCountries,
  bulkDeleteLegacyConsultations,
  deleteLegacyBlog,
  deleteLegacyCategory,
  deleteLegacyConsultation,
  deleteLegacyEbook,
  deleteLegacyEvent,
  getLegacyBlog,
  getLegacyBookingFields,
  getLegacyClickReport,
  getLegacyConsultation,
  getLegacyConsultationStats,
  getLegacyEbookStats,
  getLegacyEvent,
  getLegacyEventClicks,
  getLegacyEventFeedback,
  getLegacyEventHistory,
  getLegacyEventStats,
  getLegacyExpansionReport,
  listLegacyBlogs,
  listLegacyCategories,
  listLegacyConsultations,
  listLegacyEbooks,
  listLegacyEventBookings,
  listLegacyEvents,
  markLegacyConsultationMessageRead,
  markLegacyConsultationPaid,
  replyLegacyConsultation,
  resendLegacySalesBookPending,
  saveLegacyBlog,
  saveLegacyCategory,
  saveLegacyEvent,
  scheduleLegacyConsultation,
  sendLegacyEventFeedback,
  sendLegacyEventReminder,
  sendLegacyPaymentInstructions,
  updateLegacySalesBookPhone,
  type BlogFilters,
  type BlogFormValues,
  type CategoryFormValues,
  type ClickFilters,
  type ConsultationDetail,
  type ConsultationFilters,
  type EbookFilters,
  type EbookType,
  type EventFilters,
  type EventFormValues,
  type PeriodFilters,
} from "@/lib/api/legacy-modules";
import { legacyKeys } from "@/hooks/use-legacy";
import { MarketingApiError } from "@/lib/api/marketing-engine";

export const moduleKeys = {
  events: () => [...legacyKeys.all, "events"] as const,
  eventList: (f: EventFilters) => [...moduleKeys.events(), "list", f] as const,
  eventStats: () => [...moduleKeys.events(), "stats"] as const,
  event: (id: number) => [...moduleKeys.events(), "detail", id] as const,
  eventSub: (id: number, sub: string, extra?: unknown) => [...moduleKeys.events(), "detail", id, sub, extra] as const,
  bookingFields: () => [...moduleKeys.events(), "booking-fields"] as const,
  hub: () => [...legacyKeys.all, "resource-hub"] as const,
  blogList: (f: BlogFilters) => [...moduleKeys.hub(), "blogs", f] as const,
  blog: (id: number) => [...moduleKeys.hub(), "blog", id] as const,
  categories: () => [...moduleKeys.hub(), "categories"] as const,
  ebooks: () => [...legacyKeys.all, "ebooks"] as const,
  ebookStats: () => [...moduleKeys.ebooks(), "stats"] as const,
  ebookList: (type: EbookType, f: EbookFilters) => [...moduleKeys.ebooks(), type, f] as const,
  consultations: () => [...legacyKeys.all, "consultations"] as const,
  consultationList: (f: ConsultationFilters) => [...moduleKeys.consultations(), "list", f] as const,
  consultationStats: () => [...moduleKeys.consultations(), "stats"] as const,
  consultation: (id: number) => [...moduleKeys.consultations(), "detail", id] as const,
  clicks: (f: ClickFilters) => [...legacyKeys.all, "clicks", f] as const,
  expansion: (f: PeriodFilters) => [...legacyKeys.all, "expansion", f] as const,
};

function retry(failureCount: number, error: unknown) {
  if (error instanceof MarketingApiError && error.status >= 400 && error.status < 500) return false;
  return failureCount < 2;
}

function useInvalidating<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>, keys: QueryKey[], onDone?: (r: TResult) => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (result) => {
      onDone?.(result);
      await Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
    },
  });
}

// ---- Events --------------------------------------------------------------------

export const useLegacyEvents = (f: EventFilters) =>
  useQuery({ queryKey: moduleKeys.eventList(f), queryFn: () => listLegacyEvents(f), placeholderData: keepPreviousData, retry });
export const useLegacyEventStats = () => useQuery({ queryKey: moduleKeys.eventStats(), queryFn: getLegacyEventStats, retry });
export const useLegacyBookingFields = () => useQuery({ queryKey: moduleKeys.bookingFields(), queryFn: getLegacyBookingFields, staleTime: Infinity, retry });
export const useLegacyEvent = (id: number | null) =>
  useQuery({ queryKey: moduleKeys.event(id ?? 0), queryFn: () => getLegacyEvent(id as number), enabled: id !== null, retry });
export const useLegacyEventBookings = (id: number | null, q: { search?: string; page?: number }) =>
  useQuery({ queryKey: moduleKeys.eventSub(id ?? 0, "bookings", q), queryFn: () => listLegacyEventBookings(id as number, q), enabled: id !== null, placeholderData: keepPreviousData, retry });
export const useLegacyEventFeedback = (id: number | null, enabled: boolean) =>
  useQuery({ queryKey: moduleKeys.eventSub(id ?? 0, "feedback"), queryFn: () => getLegacyEventFeedback(id as number), enabled: id !== null && enabled, retry });
export const useLegacyEventClicks = (id: number | null, filter: string, enabled: boolean) =>
  useQuery({ queryKey: moduleKeys.eventSub(id ?? 0, "clicks", filter), queryFn: () => getLegacyEventClicks(id as number, filter), enabled: id !== null && enabled, retry });
export const useLegacyEventHistory = (id: number | null, enabled: boolean) =>
  useQuery({ queryKey: moduleKeys.eventSub(id ?? 0, "history"), queryFn: () => getLegacyEventHistory(id as number), enabled: id !== null && enabled, retry });

export const useSaveLegacyEvent = () =>
  useInvalidating(({ id, values }: { id: number | null; values: EventFormValues }) => saveLegacyEvent(id, values), [moduleKeys.events()]);
export const useDeleteLegacyEvent = () => useInvalidating((id: number) => deleteLegacyEvent(id), [moduleKeys.events()]);
export const useSendLegacyEventReminder = () =>
  useInvalidating(({ id, type }: { id: number; type: "24hr" | "15min" }) => sendLegacyEventReminder(id, type), [moduleKeys.events()]);
export const useSendLegacyEventFeedback = () => useInvalidating((id: number) => sendLegacyEventFeedback(id), []);

// ---- Resource hub --------------------------------------------------------------

export const useLegacyBlogs = (f: BlogFilters) =>
  useQuery({ queryKey: moduleKeys.blogList(f), queryFn: () => listLegacyBlogs(f), placeholderData: keepPreviousData, retry });
export const useLegacyBlog = (id: number | null) =>
  useQuery({ queryKey: moduleKeys.blog(id ?? 0), queryFn: () => getLegacyBlog(id as number), enabled: id !== null, retry });
export const useLegacyCategories = () => useQuery({ queryKey: moduleKeys.categories(), queryFn: listLegacyCategories, retry });
export const useSaveLegacyBlog = () =>
  useInvalidating(({ id, values }: { id: number | null; values: BlogFormValues }) => saveLegacyBlog(id, values), [moduleKeys.hub()]);
export const useDeleteLegacyBlog = () => useInvalidating((id: number) => deleteLegacyBlog(id), [moduleKeys.hub()]);
export const useSaveLegacyCategory = () =>
  useInvalidating(({ id, values }: { id: number | null; values: CategoryFormValues }) => saveLegacyCategory(id, values), [moduleKeys.hub()]);
export const useDeleteLegacyCategory = () => useInvalidating((id: number) => deleteLegacyCategory(id), [moduleKeys.hub()]);

// ---- Ebooks --------------------------------------------------------------------

export const useLegacyEbookStats = () => useQuery({ queryKey: moduleKeys.ebookStats(), queryFn: getLegacyEbookStats, retry });
export const useLegacyEbooks = (type: EbookType, f: EbookFilters, enabled = true) =>
  useQuery({ queryKey: moduleKeys.ebookList(type, f), queryFn: () => listLegacyEbooks(type, f), placeholderData: keepPreviousData, enabled, retry });
export const useDeleteLegacyEbook = () =>
  useInvalidating(({ type, id }: { type: EbookType; id: number }) => deleteLegacyEbook(type, id), [moduleKeys.ebooks()]);
export const useUpdateLegacySalesBookPhone = () =>
  useInvalidating(({ id, phone }: { id: number; phone: string }) => updateLegacySalesBookPhone(id, phone), [moduleKeys.ebooks()]);
export const useResendLegacySalesBookPending = () => useInvalidating(() => resendLegacySalesBookPending(), [moduleKeys.ebooks()]);

// ---- Consultations -------------------------------------------------------------

export const useLegacyConsultations = (f: ConsultationFilters, enabled = true) =>
  useQuery({ queryKey: moduleKeys.consultationList(f), queryFn: () => listLegacyConsultations(f), placeholderData: keepPreviousData, enabled, retry });
export const useLegacyConsultationStats = (enabled = true) =>
  useQuery({ queryKey: moduleKeys.consultationStats(), queryFn: getLegacyConsultationStats, enabled, retry });
export const useLegacyConsultation = (id: number | null) =>
  useQuery({ queryKey: moduleKeys.consultation(id ?? 0), queryFn: () => getLegacyConsultation(id as number), enabled: id !== null, retry });

/** Consultation actions return the fresh detail; put it in the cache straight away. */
function useConsultationAction<TArgs, TResult extends { message: string; data: ConsultationDetail }>(fn: (args: TArgs) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (result) => {
      queryClient.setQueryData(moduleKeys.consultation(result.data.id), result.data);
      await queryClient.invalidateQueries({ queryKey: [...moduleKeys.consultations(), "list"] });
      await queryClient.invalidateQueries({ queryKey: moduleKeys.consultationStats() });
    },
  });
}

export const useReplyLegacyConsultation = () => useConsultationAction(({ id, message }: { id: number; message: string }) => replyLegacyConsultation(id, message));
export const useMarkLegacyMessageRead = () =>
  useConsultationAction(({ id, messageId }: { id: number; messageId: number }) => markLegacyConsultationMessageRead(id, messageId));
export const useSendLegacyPaymentInstructions = () =>
  useConsultationAction(({ id, instructions }: { id: number; instructions: string }) => sendLegacyPaymentInstructions(id, instructions));
export const useMarkLegacyConsultationPaid = () =>
  useConsultationAction(({ id, reference, notes }: { id: number; reference?: string; notes?: string }) => markLegacyConsultationPaid(id, { reference, notes }));
export const useScheduleLegacyConsultation = () =>
  useConsultationAction(({ id, ...body }: { id: number; session_date: string; session_time: string; timezone: string }) => scheduleLegacyConsultation(id, body));
export const useDeleteLegacyConsultation = () => useInvalidating((id: number) => deleteLegacyConsultation(id), [moduleKeys.consultations()]);
export const useBulkDeleteLegacyConsultations = () => useInvalidating((ids: number[]) => bulkDeleteLegacyConsultations(ids), [moduleKeys.consultations()]);

// ---- Analytics -----------------------------------------------------------------

export const useLegacyClickReport = (f: ClickFilters) =>
  useQuery({ queryKey: moduleKeys.clicks(f), queryFn: () => getLegacyClickReport(f), placeholderData: keepPreviousData, retry });
export const useBackfillLegacyCountries = () => useInvalidating((limit: number) => backfillLegacyCountries(limit), [[...legacyKeys.all, "clicks"]]);
export const useLegacyExpansionReport = (f: PeriodFilters, enabled = true) =>
  useQuery({ queryKey: moduleKeys.expansion(f), queryFn: () => getLegacyExpansionReport(f), placeholderData: keepPreviousData, enabled, retry });
