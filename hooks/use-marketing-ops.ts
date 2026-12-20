"use client";

/** Queries and mutations for Campaigns, Email Automation and Reports. */
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import {
  createCampaign,
  deleteCampaign,
  fetchCampaigns,
  updateCampaign,
  type CampaignAttribution,
  type CampaignRange,
} from "@/lib/api/campaigns";
import {
  addSuppression,
  createSequence,
  deleteSequence,
  enrollLeads,
  fetchSequence,
  fetchSequences,
  fetchSuppressions,
  removeEnrollment,
  removeSuppression,
  setSequenceStatus,
  updateSequence,
} from "@/lib/api/email-sequences";
import { deleteSavedReport, fetchReports, generateReport, runSavedReport, saveReport } from "@/lib/api/reports";

export const opsKeys = {
  campaigns: ["campaigns"] as const,
  campaignList: (range: CampaignRange, attribution: CampaignAttribution) => ["campaigns", range, attribution] as const,
  sequences: ["email-sequences"] as const,
  sequence: (id: number) => ["email-sequences", "detail", id] as const,
  suppressions: (q: string) => ["email-sequences", "suppressions", q] as const,
  reports: ["reports"] as const,
};

function useInvalidating<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>, keys: QueryKey[]) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
    },
  });
}

// ---- Campaigns ---------------------------------------------------------------

export const useCampaigns = (range: CampaignRange, attribution: CampaignAttribution) =>
  useQuery({ queryKey: opsKeys.campaignList(range, attribution), queryFn: () => fetchCampaigns(range, attribution), placeholderData: keepPreviousData });
export const useCreateCampaign = () => useInvalidating(createCampaign, [opsKeys.campaigns, opsKeys.reports]);
export const useUpdateCampaign = () => useInvalidating(updateCampaign, [opsKeys.campaigns]);
export const useDeleteCampaign = () => useInvalidating(deleteCampaign, [opsKeys.campaigns]);

// ---- Email Automation --------------------------------------------------------

export const useSequences = () => useQuery({ queryKey: opsKeys.sequences, queryFn: fetchSequences });
export const useSequence = (id: number | null) =>
  useQuery({ queryKey: opsKeys.sequence(id ?? 0), queryFn: () => fetchSequence(id as number), enabled: id !== null });
export const useSuppressions = (q: string) =>
  useQuery({ queryKey: opsKeys.suppressions(q), queryFn: () => fetchSuppressions(q), placeholderData: keepPreviousData });
export const useCreateSequence = () => useInvalidating(createSequence, [opsKeys.sequences]);
export const useUpdateSequence = () => useInvalidating(updateSequence, [opsKeys.sequences]);
export const useSetSequenceStatus = () => useInvalidating(setSequenceStatus, [opsKeys.sequences]);
export const useDeleteSequence = () => useInvalidating(deleteSequence, [opsKeys.sequences]);
export const useEnrollLeads = () => useInvalidating(enrollLeads, [opsKeys.sequences]);
export const useRemoveEnrollment = () => useInvalidating(removeEnrollment, [opsKeys.sequences]);
export const useAddSuppression = () => useInvalidating(addSuppression, [opsKeys.sequences]);
export const useRemoveSuppression = () => useInvalidating(removeSuppression, [opsKeys.sequences]);

// ---- Reports -----------------------------------------------------------------

export const useReports = () => useQuery({ queryKey: opsKeys.reports, queryFn: fetchReports });
export const useGenerateReport = () => useInvalidating(generateReport, [opsKeys.reports]);
export const useSaveReport = () => useInvalidating(saveReport, [opsKeys.reports]);
export const useDeleteSavedReport = () => useInvalidating(deleteSavedReport, [opsKeys.reports]);
export const useRunSavedReport = () => useInvalidating(runSavedReport, [opsKeys.reports]);
