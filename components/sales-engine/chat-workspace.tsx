"use client";

import { SafeItem } from "@/components/ui/safe-boundary";
import type { ReactNode } from "react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { ProcessingPanel } from "./processing-panel";
import { ResearchProcessingPanel } from "./research-processing-panel";
import { type IcpProfile } from "./icp-builder-modal";
import { OutreachPreviewModal } from "./outreach-preview-modal";
import { AddToCrmPipelineModal } from "./crm-action-modals";
import { ChatMessageBody } from "./chat-message-body";
import { ResearchSourcesList, researchSourcesFromMeta } from "./research-sources-list";
import { useActivateIcpProfile, useActiveIcpProfile, useIcpProfiles } from "@/hooks/use-sales-engine-icp";
import {
  composeIcpQualifySummary,
  composeIcpSearchBrief,
  composeIcpSearchQueries,
  composeSearchGeoCaption,
  entityModeLabel,
  type GenerateEntityMode,
  type GenerateProspectCount,
} from "@/lib/sales-engine/icp-search-brief";
import { shouldShowIcpConfirmCard } from "@/lib/sales-engine/is-generic-lead-request";
import { useSyncLeadToCrm, useSyncLeadsBatchToCrm } from "@/hooks/use-sync-leads-to-crm";
import { usePendingChatDiscovery } from "@/hooks/use-pending-chat-discovery";
import {
  isForegroundChatWaiting,
  isMissingActiveIcp,
  mapApiMessagesToUi,
  mergeServerHistoryWithLocal,
  SALES_ENGINE_CHAT_KEYS,
  useChatHistory,
  useClearChatHistory,
  useSendChatMessage,
} from "@/hooks/use-sales-engine-chat";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getApiErrorMessage } from "@/lib/api/errors";
import { leadScoreBreakdown } from "@/lib/icp-advisory-leads";
import {
  formatLeadContactLine,
  formatLeadRoleLine,
  isLeadContactPending,
  isLeadPartialMatch,
  withCompanyContactFallback,
  leadContactSourceChip,
  leadEntityBadge,
  leadFitTooltip,
  primaryProfileUrl,
  primaryWebsiteUrl,
} from "@/lib/enriched-lead-card";
import {
  cancelDiscoveryRun,
  fetchUsage,
  normalizeOutreachSubjectBody,
  submitChatFeedback,
  submitLeadFeedback,
  type ChatIntent,
  type ChatLead,
  type OutreachDraft,
} from "@/lib/api/sales-engine";
import {
  Check,
  ChevronDown,
  CircleCheck,
  Copy,
  Expand,
  ExternalLink,
  Globe2,
  LayoutGrid,
  Lightbulb,
  List,
  Loader2,
  Mail,
  Minimize2,
  Phone,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  AlertTriangle,
  UsersRound,
} from "lucide-react";
import { useSalesEngineCrmPipelines } from "@/hooks/use-sales-engine-pipelines";
import {
  ActionIntent,
  ChatMessage,
  ContactSourceBadge,
  INTENT_MODE_CONFIG,
  INTENT_PLACEHOLDERS,
  IntentModeChip,
  LEADS_PER_PAGE,
  OutreachPreviewState,
  PromptButton,
  USAGE_QUESTION_PATTERN,
  initialMessages,
  leadLocationCaption,
  resolveGenerateLeadsPrompt,
} from "./sales-engine-shared";

function LeadInlineResults({
  leads,
  onLeadsChange,
  onNotRelevant,
}: {
  leads: ChatLead[];
  onLeadsChange?: (leads: ChatLead[]) => void;
  onNotRelevant?: (lead: ChatLead) => void;
}) {
  const syncLead = useSyncLeadToCrm();
  const syncBatch = useSyncLeadsBatchToCrm();
  const { pipelines, isLoading: pipelinesLoading, isError: pipelinesError, refetch: retryPipelines } = useSalesEngineCrmPipelines();
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [displayCount, setDisplayCount] = useState(LEADS_PER_PAGE);
  const [crmModalState, setCrmModalState] = useState<
    | { mode: "single"; lead: ChatLead }
    | { mode: "batch"; leadIds: number[] }
    | null
  >(null);
  const canSyncToCrm = true;
  const crmBlockMessage =
    "CRM is unavailable. Sign in again or retry loading your pipelines.";
  const unsavedIds = leads
    .filter((lead) => !lead.native_crm_saved && !lead.native_crm_lead_id)
    .map((lead) => lead.id);
  const visibleLeads = leads.slice(0, displayCount).map(withCompanyContactFallback);
  const hasMore = displayCount < leads.length;
  const remaining = Math.max(leads.length - displayCount, 0);

  function markSynced(
    ids: number[],
    extras?: Partial<Pick<ChatLead, "crm_duplicate" | "crm_duplicate_reason" | "crm_fields_updated">>
  ) {
    onLeadsChange?.(
      leads.map((lead) =>
        ids.includes(lead.id)
          ? {
              ...lead,
              crm_synced: true,
              native_crm_saved: true,
              save_status: "saved" as const,
              ...(extras ?? {}),
            }
          : lead
      )
    );
  }

  function handleConfirmCrmSave(pipelineId: string) {
    if (!crmModalState) return;

    if (crmModalState.mode === "single") {
      const lead = crmModalState.lead;
      syncLead.mutate(
        { leadId: lead.id, pipeline_id: pipelineId },
        {
          onSuccess: (result) => {
            const updatedFields = Array.isArray(result.crm_fields_updated)
              ? result.crm_fields_updated
              : Array.isArray(result.fields_updated)
                ? result.fields_updated
                : [];
            markSynced([lead.id], {
              crm_duplicate: Boolean(result.crm_duplicate),
              crm_duplicate_reason: result.crm_duplicate_reason ?? null,
              crm_fields_updated: updatedFields,
            });
            if (result.updated && updatedFields.length > 0) {
              toast.success(`Updated existing CRM lead with new ${updatedFields.join(", ")}.`);
            } else if (result.crm_duplicate || result.already_synced) {
              toast.success(`"${lead.name}" is already in CRM.`);
            } else {
              toast.success(`Saved "${lead.name}" to CRM.`);
            }
            setCrmModalState(null);
          },
          onError: (error) => toast.error(getApiErrorMessage(error, "Could not save lead to CRM.")),
        }
      );
    } else if (crmModalState.mode === "batch") {
      const ids = crmModalState.leadIds;
      syncBatch.mutate(
        { leadIds: ids, pipeline_id: pipelineId },
        {
          onSuccess: (result) => {
            const syncedIds = result.synced.map((item) => item.lead_id);
            markSynced(syncedIds);
            toast.success(`Saved ${syncedIds.length} lead${syncedIds.length === 1 ? "" : "s"} to CRM.`);
            if (result.errors.length > 0) {
              toast.error(result.errors[0]);
            }
            setCrmModalState(null);
          },
          onError: (error) => {
            toast.error(getApiErrorMessage(error, "Could not save leads to CRM."));
          },
        }
      );
    }
  }

  function renderLeadActions(lead: ChatLead, isSynced: boolean, fieldsUpdated: string[]) {
    const profileUrl = primaryProfileUrl(lead);
    const websiteUrl = primaryWebsiteUrl(lead);

    let crmControl: ReactNode;
    if (lead.crm_duplicate) {
      crmControl = (
        <span
          className="inline-flex items-center gap-1 rounded-full bg-[#fef3c7] px-2 py-0.5 text-[8px] font-semibold text-[#92400e]"
          title={lead.crm_duplicate_reason ?? "This company already exists in CRM"}
        >
          <AlertTriangle size={10} />
          Duplicate in CRM
        </span>
      );
    } else if (isSynced) {
      crmControl = (
        <span
          className="inline-flex items-center gap-1 rounded-full bg-[#16b37d]/10 px-2 py-0.5 text-[8px] font-semibold text-[#087652]"
          title={
            fieldsUpdated.length > 0
              ? `Updated in CRM: ${fieldsUpdated.join(", ")}`
              : "Already saved in CRM"
          }
        >
          <CircleCheck size={10} />
          {fieldsUpdated.length > 0
            ? `Updated in CRM (${fieldsUpdated.join(", ")})`
            : "In CRM"}
        </span>
      );
    } else {
      crmControl = (
        <button
          type="button"
          disabled={syncLead.isPending || syncBatch.isPending || !canSyncToCrm}
          title={!canSyncToCrm ? crmBlockMessage : undefined}
          onClick={() => setCrmModalState({ mode: "single", lead })}
          className="rounded-full border border-[#09232d]/15 px-2.5 py-0.5 text-[8px] font-semibold text-[#09232d] transition-colors hover:bg-[#09232d]/5 disabled:opacity-60"
        >
          Save to CRM
        </button>
      );
    }

    return (
      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        {profileUrl ? (
          <a
            href={profileUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Open lead profile"
            className="inline-flex items-center gap-1 rounded-full border border-[#09232d]/15 bg-white px-2.5 py-0.5 text-[8px] font-semibold text-[#09232d] transition-colors hover:bg-[#09232d]/5"
          >
            <ExternalLink size={10} className="shrink-0 opacity-80" />
            View Profile
          </a>
        ) : null}
        {websiteUrl ? (
          <a
            href={websiteUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Open company website"
            className="inline-flex items-center gap-1 rounded-full border border-[#09232d]/15 bg-white px-2.5 py-0.5 text-[8px] font-semibold text-[#09232d] transition-colors hover:bg-[#09232d]/5"
          >
            <ExternalLink size={10} className="shrink-0 opacity-80" />
            Website
          </a>
        ) : null}
        {onNotRelevant ? (
          <button
            type="button"
            onClick={() => onNotRelevant(lead)}
            className="rounded-full border border-[#09232d]/12 px-2.5 py-0.5 text-[8px] font-semibold text-[#616263] transition-colors hover:bg-[#09232d]/5"
            title="Hide and exclude from the next generate more run"
          >
            Not relevant
          </button>
        ) : null}
        {crmControl}
      </div>
    );
  }

  return (
    <div className="mt-3 w-full">
      {!canSyncToCrm && (
        <p className="mb-2 rounded-[12px] bg-[#fef2f2] px-3 py-2 text-[8px] leading-[11px] text-[#991b1b]">
          {crmBlockMessage}
        </p>
      )}
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-[9px] font-medium text-[#616263]">
          {unsavedIds.length > 0
            ? `Showing ${visibleLeads.length} of ${leads.length} leads. Save the ones you want in CRM.`
            : `Showing ${visibleLeads.length} of ${leads.length} leads`}
        </p>
        <div className="flex shrink-0 items-center gap-1.5">
          {unsavedIds.length > 0 && (
            <button
              type="button"
              disabled={syncBatch.isPending || syncLead.isPending || !canSyncToCrm}
              title={!canSyncToCrm ? crmBlockMessage : undefined}
              onClick={() => setCrmModalState({ mode: "batch", leadIds: unsavedIds })}
              className="se-primary shrink-0 rounded-full bg-[#09232d] px-3 py-1 text-[8px] font-semibold text-white transition-colors hover:bg-[#09232d]/90 disabled:opacity-60"
            >
              {syncBatch.isPending ? "Saving…" : "Save all"}
            </button>
          )}
          <div className="flex items-center rounded-lg border border-[#09232d]/10 bg-white p-0.5 shadow-sm">
            <button
              type="button"
              onClick={() => setViewMode("list")}
              title="List view"
              aria-label="List view"
              aria-pressed={viewMode === "list"}
              className={`rounded-md p-1 transition-colors ${
                viewMode === "list"
                  ? "bg-[#09232d] text-white"
                  : "text-[#09232d]/50 hover:bg-[#09232d]/5 hover:text-[#09232d]"
              }`}
            >
              <List size={13} />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              title="Grid view"
              aria-label="Grid view"
              aria-pressed={viewMode === "grid"}
              className={`rounded-md p-1 transition-colors ${
                viewMode === "grid"
                  ? "bg-[#09232d] text-white"
                  : "text-[#09232d]/50 hover:bg-[#09232d]/5 hover:text-[#09232d]"
              }`}
            >
              <LayoutGrid size={13} />
            </button>
          </div>
        </div>
      </div>

      {viewMode === "list" ? (
        <div className="flex flex-col gap-1.5">
          {visibleLeads.map((lead) => (<SafeItem key={lead.id ?? lead.name} name="lead">{() => {
            const isSynced = lead.native_crm_saved || Boolean(lead.native_crm_lead_id);
            const fieldsUpdated = lead.crm_fields_updated ?? [];
            const { overall } = leadScoreBreakdown(lead);
            const roleLine = formatLeadRoleLine(lead);
            const contactLine = formatLeadContactLine(lead);
            const entityBadge = leadEntityBadge(lead);
            const locationCaption = leadLocationCaption(lead);
            const showLocation = locationCaption != null && locationCaption !== roleLine;

            return (
              <div
                key={lead.id ?? lead.name}
                className="flex items-center justify-between gap-3 rounded-[12px] border border-[#09232d]/10 bg-white px-3 py-2 shadow-sm transition hover:border-[#09232d]/20"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="truncate text-[10px] font-bold text-[#09232d]">{lead.name}</p>
                    <span className="rounded-full bg-[#09232d]/8 px-1.5 py-0.5 text-[7px] font-semibold text-[#09232d]/70">
                      {entityBadge}
                    </span>
                    <span
                      className="rounded-full bg-[#16b37d]/10 px-1.5 py-0.5 text-[7px] font-bold text-[#087652]"
                      title={leadFitTooltip(lead, overall)}
                    >
                      ICP fit {overall}%
                    </span>
                    {isLeadPartialMatch(lead) && (
                      <span
                        className="rounded-full bg-[#fff4e5] px-1.5 py-0.5 text-[7px] font-semibold text-[#b45309]"
                        title="Matches some, but not all, of your ICP criteria"
                      >
                        Partial match
                      </span>
                    )}
                    {lead.low_confidence && (
                      <span className="text-[7px] font-medium text-[#b45309]">Lower confidence</span>
                    )}
                  </div>
                  {lead.icp_relevance_reason && (
                    <p className="mt-0.5 text-[8px] leading-[11px] text-[#616263]">
                      {lead.icp_relevance_reason}
                    </p>
                  )}

                  {(roleLine || contactLine || lead.email || lead.phone || lead.contact_status) && (
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[8px]">
                      {roleLine && (
                        <span className="truncate max-w-[300px] font-medium text-[#09232d]/70">
                          {roleLine}
                        </span>
                      )}
                      {contactLine && (
                        <span className="truncate max-w-[300px] font-medium text-[#09232d]/70">
                          {contactLine}
                        </span>
                      )}
                      {showLocation && (
                        <span className="text-[#09232d]/50">· {locationCaption}</span>
                      )}
                      {lead.email && (
                        <a
                          href={`mailto:${lead.email}`}
                          className="inline-flex items-center gap-0.5 font-medium text-[#087652] underline"
                          title={lead.email}
                        >
                          <Mail size={8} className="shrink-0 opacity-80" />
                          <span className="truncate max-w-[150px]">{lead.email}</span>
                        </a>
                      )}
                      {lead.email && <ContactSourceBadge chip={leadContactSourceChip(lead, "email")} />}
                      {lead.phone && (
                        <a
                          href={`tel:${lead.phone}`}
                          className="inline-flex items-center gap-0.5 font-medium text-[#087652] underline"
                          title={lead.phone}
                        >
                          <Phone size={8} className="shrink-0 opacity-80" />
                          <span>{lead.phone}</span>
                        </a>
                      )}
                      {lead.phone && <ContactSourceBadge chip={leadContactSourceChip(lead, "phone")} />}
                      {!lead.email && !lead.phone && isLeadContactPending(lead) && (
                        <span className="font-medium text-[#09232d]/45">Looking up…</span>
                      )}
                      {!lead.email && !lead.phone && lead.contact_status === "not_found" && (
                        <span className="font-medium text-[#09232d]/45">Not published</span>
                      )}
                      {lead.contact_enrichment_tier && lead.contact_enrichment_tier !== "seed" && (
                        <span
                          className="inline-flex w-fit rounded-full bg-[#eef6f2] px-1 py-0.2 text-[6.5px] font-semibold text-[#087652]"
                          title="How we found these contact details"
                        >
                          {lead.contact_enrichment_tier === "tier1"
                            ? "Web"
                            : lead.contact_enrichment_tier === "tier2"
                              ? "Enriched"
                              : "Verified"}
                        </span>
                      )}
                    </div>
                  )}

                  {lead.summary && (
                    <p className="mt-0.5 line-clamp-1 text-[8px] leading-[11px] text-[#09232d]/65">
                      {lead.summary}
                    </p>
                  )}
                </div>

                <div className="shrink-0">
                  {renderLeadActions(lead, isSynced, fieldsUpdated)}
                </div>
              </div>
            );
          }}</SafeItem>))}
        </div>
      ) : (
        <div className="grid gap-2 sm:grid-cols-3">
          {visibleLeads.map((lead) => (<SafeItem key={lead.id ?? lead.name} name="lead">{() => {
            const isSynced = lead.native_crm_saved || Boolean(lead.native_crm_lead_id);
            const fieldsUpdated = lead.crm_fields_updated ?? [];
            const { overall } = leadScoreBreakdown(lead);
            const roleLine = formatLeadRoleLine(lead);
            const contactLine = formatLeadContactLine(lead);
            const entityBadge = leadEntityBadge(lead);
            const locationCaption = leadLocationCaption(lead);
            const showLocation = locationCaption != null && locationCaption !== roleLine;

            return (
              <div
                key={lead.id ?? lead.name}
                className="flex flex-col justify-between rounded-[14px] border border-[#09232d]/10 bg-white px-3 py-2.5 shadow-sm transition hover:border-[#09232d]/20"
              >
                <div>
                  <div className="flex items-center justify-between gap-1.5">
                    <p className="truncate text-[10px] font-bold text-[#09232d]">{lead.name}</p>
                    <div className="flex shrink-0 items-center gap-1">
                      <span className="rounded-full bg-[#09232d]/8 px-1.5 py-0.5 text-[7px] font-semibold text-[#09232d]/70">
                        {entityBadge}
                      </span>
                      <span
                        className="rounded-full bg-[#16b37d]/10 px-1.5 py-0.5 text-[7px] font-bold text-[#087652]"
                        title={leadFitTooltip(lead, overall)}
                      >
                        ICP fit {overall}%
                      </span>
                      {isLeadPartialMatch(lead) && (
                        <span
                          className="rounded-full bg-[#fff4e5] px-1.5 py-0.5 text-[7px] font-semibold text-[#b45309]"
                          title="Matches some, but not all, of your ICP criteria"
                        >
                          Partial match
                        </span>
                      )}
                    </div>
                  </div>
                  {roleLine && (
                    <p className="mt-1 line-clamp-1 text-[8px] font-medium text-[#09232d]/70">{roleLine}</p>
                  )}
                  {contactLine && (
                    <p className="mt-0.5 line-clamp-1 text-[8px] font-medium text-[#09232d]/65">{contactLine}</p>
                  )}
                  {showLocation && (
                    <p className="mt-0.5 text-[8px] text-[#09232d]/55">{locationCaption}</p>
                  )}
                  {(lead.email || lead.phone) && (
                    <div className="mt-1 flex flex-col gap-0.5">
                      {lead.email && (
                        <a
                          href={`mailto:${lead.email}`}
                          className="inline-flex max-w-full items-center gap-1 truncate text-[8px] font-medium text-[#087652] underline"
                          title={lead.email}
                        >
                          <Mail size={9} className="shrink-0 opacity-80" />
                          <span className="truncate">{lead.email}</span>
                        </a>
                      )}
                      {lead.email && <ContactSourceBadge chip={leadContactSourceChip(lead, "email")} />}
                      {lead.phone && (
                        <a
                          href={`tel:${lead.phone}`}
                          className="inline-flex max-w-full items-center gap-1 truncate text-[8px] font-medium text-[#087652] underline"
                          title={lead.phone}
                        >
                          <Phone size={9} className="shrink-0 opacity-80" />
                          <span className="truncate">{lead.phone}</span>
                        </a>
                      )}
                      {lead.phone && <ContactSourceBadge chip={leadContactSourceChip(lead, "phone")} />}
                      {lead.contact_enrichment_tier && lead.contact_enrichment_tier !== "seed" && (
                        <span
                          className="mt-0.5 inline-flex w-fit rounded-full bg-[#eef6f2] px-1.5 py-0.5 text-[7px] font-semibold text-[#087652]"
                          title="How we found these contact details"
                        >
                          {lead.contact_enrichment_tier === "tier1"
                            ? "Contact from web"
                            : lead.contact_enrichment_tier === "tier2"
                              ? "Contact enriched"
                              : "Contact verified"}
                        </span>
                      )}
                    </div>
                  )}
                  {!lead.email && !lead.phone && isLeadContactPending(lead) && (
                    <p className="mt-1 text-[7px] font-medium text-[#09232d]/45">Looking up…</p>
                  )}
                  {!isLeadContactPending(lead) && lead.contact_ready === false && (
                    <p className="mt-1 text-[7px] font-medium text-[#616263]">No direct contact yet</p>
                  )}
                  {!isLeadContactPending(lead) && lead.contact_ready !== false && !lead.email && !lead.phone && (
                    <p className="mt-1 text-[7px] font-medium text-[#616263]">
                      Profile found. Email or phone still missing
                    </p>
                  )}
                  {lead.summary && (
                    <p className="mt-1 line-clamp-2 text-[8px] leading-[10px] text-[#09232d]/65">{lead.summary}</p>
                  )}
                  {lead.icp_relevance_reason && (
                    <p className="mt-1 line-clamp-2 text-[7px] italic leading-[9px] text-[#616263]">
                      {lead.icp_relevance_reason}
                    </p>
                  )}
                  {lead.source && (
                    <p className="mt-1 text-[8px] text-[#09232d]/50">{lead.source}</p>
                  )}
                  {lead.low_confidence && (
                    <p className="mt-1 text-[7px] font-medium text-[#b45309]">Lower confidence match</p>
                  )}
                </div>
                <div className="mt-2.5 border-t border-[#09232d]/5 pt-2">
                  {renderLeadActions(lead, isSynced, fieldsUpdated)}
                </div>
              </div>
            );
          }}</SafeItem>))}
        </div>
      )}
      {hasMore && (
        <button
          type="button"
          onClick={() => setDisplayCount((prev) => prev + LEADS_PER_PAGE)}
          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-[12px] border border-[#09232d]/15 bg-white px-3 py-2 text-[10px] font-semibold text-[#09232d] transition-colors hover:bg-[#f8f8f8]"
        >
          See {Math.min(LEADS_PER_PAGE, remaining)} more lead
          {Math.min(LEADS_PER_PAGE, remaining) === 1 ? "" : "s"}
          <ChevronDown size={14} className="opacity-70" />
        </button>
      )}
      <AddToCrmPipelineModal
        key={
          crmModalState?.mode === "single"
            ? `crm-lead-${crmModalState.lead.id}`
            : crmModalState?.mode === "batch"
              ? `crm-batch-${crmModalState.leadIds.join("-")}`
              : "smart-lead-crm-modal"
        }
        isOpen={crmModalState != null}
        onClose={() => setCrmModalState(null)}
        prospectName={
          crmModalState?.mode === "single"
            ? crmModalState.lead.name
            : crmModalState?.mode === "batch"
              ? `${crmModalState.leadIds.length} leads`
              : null
        }
        pipelines={pipelines}
        isLoading={pipelinesLoading} isError={pipelinesError} onRetry={() => { void retryPipelines(); }}
        isConfirming={syncLead.isPending || syncBatch.isPending}
        onConfirm={handleConfirmCrmSave}
      />
    </div>
  );
}

function ChatOutreachReviewCard({
  draft,
  onReview,
}: {
  draft: OutreachDraft;
  onReview: () => void;
}) {
  if (draft.sent) {
    return (
      <div className="mt-2 max-w-[420px] rounded-[14px] border border-[#cdeee0] bg-[#f0fdf7] px-3.5 py-2.5">
        <p className="text-[9px] font-semibold text-[#087652]">✓ Outreach sent</p>
      </div>
    );
  }

  const leadNames = draft.leads?.map((lead) => lead.name).filter(Boolean).slice(0, 2).join(", ");
  const preview = draft.body.trim().slice(0, 120);

  return (
    <div className="mt-2 max-w-[420px] rounded-[14px] border border-[#dbe7ff] bg-[#f5f8ff] px-3.5 py-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[9px] font-bold leading-[12px] text-[#09232d]">
            {draft.channel === "whatsapp" ? "WhatsApp draft ready" : "Email draft ready"}
          </p>
          {leadNames && (
            <p className="mt-0.5 text-[8px] text-[#616263]">For {leadNames}</p>
          )}
          {preview && (
            <p className="mt-1 line-clamp-2 text-[8px] leading-[11px] text-[#616263]">{preview}{draft.body.length > 120 ? "…" : ""}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onReview}
          className="se-primary h-7 shrink-0 rounded-[8px] bg-[#09232d] px-3 text-[9px] font-semibold text-white transition hover:bg-[#0f3340]"
        >
          Review &amp; Send
        </button>
      </div>
    </div>
  );
}

function buildChatOutreachPreview(
  messageId: number,
  draft: OutreachDraft
): OutreachPreviewState {
  const activityId = draft.activity_id ?? draft.activity_ids?.[0] ?? null;
  const lead = draft.leads?.find((item) => Boolean(item.email)) ?? draft.leads?.[0];
  const leadNames = draft.leads?.map((item) => item.name).filter(Boolean).slice(0, 2).join(", ");
  const normalized = normalizeOutreachSubjectBody(draft.body, draft.subject);

  return {
    activityId,
    channel: draft.channel === "whatsapp" ? "whatsapp" : draft.channel === "sms" ? "sms" : "email",
    subject: normalized.subject,
    body: normalized.body,
    toEmail: draft.to_email ?? lead?.email ?? "",
    contextLabel: leadNames ? `For ${leadNames}` : undefined,
    alignmentNote: draft.icp_alignment_note,
    messageId,
  };
}

function IcpConfirmationCard({
  icpProfiles,
  isLoading,
  isSwitching,
  switchingId,
  isConfirming,
  entityMode,
  onEntityModeChange,
  prospectCount,
  onProspectCountChange,
  onSelectIcp,
  onConfirm,
  onManageIcps,
}: {
  icpProfiles: IcpProfile[];
  isLoading: boolean;
  isSwitching: boolean;
  switchingId?: string;
  isConfirming: boolean;
  entityMode: GenerateEntityMode;
  onEntityModeChange: (mode: GenerateEntityMode) => void;
  prospectCount: GenerateProspectCount;
  onProspectCountChange: (count: GenerateProspectCount) => void;
  onSelectIcp: (id: string) => void;
  onConfirm: () => void;
  onManageIcps: () => void;
}) {
  const activeIcp = icpProfiles.find((profile) => profile.isActive);
  const searchBrief = activeIcp
    ? composeIcpSearchBrief({
        customPrompt: activeIcp.config.customPrompt,
        description: activeIcp.description || activeIcp.config.description,
        industries: activeIcp.config.industries,
      })
    : "";
  const searchQueries = activeIcp
    ? composeIcpSearchQueries({
        customPrompt: activeIcp.config.customPrompt,
        description: activeIcp.description || activeIcp.config.description,
        industries: activeIcp.config.industries,
      })
    : [];
  const qualifySummary = activeIcp
    ? composeIcpQualifySummary({
        industries: activeIcp.config.industries,
        territories: activeIcp.config.territories,
        companySizes: activeIcp.config.companySizes,
        revenueRanges: activeIcp.config.revenueRanges,
      })
    : "";
  const geoCaption = activeIcp
    ? composeSearchGeoCaption(activeIcp.config.territories)
    : "";
  const filterChips = activeIcp
    ? [
        ...(activeIcp.config.industries ?? []).slice(0, 4),
        ...(activeIcp.config.territories ?? []).slice(0, 3),
        ...(activeIcp.config.companySizes ?? []).slice(0, 2),
      ].filter(Boolean)
    : [];

  return (
    <div className="max-w-[480px] rounded-[18px] bg-[#f8f8f8] px-4 py-3 text-[#09232d] shadow-[inset_0_0_0_1px_rgba(9,35,45,0.04)]">
      <p className="text-[11px] font-semibold">Before I generate prospects…</p>
      <p className="mt-1 text-[10px] leading-[14px] text-[#09232d]/70">
        {activeIcp ? (
          <>
            I&apos;ll use the <strong>{activeIcp.name}</strong> ICP build. Confirm to proceed, or pick a different
            one below.
          </>
        ) : (
          "No ICP build is active yet. Select one below to continue."
        )}
      </p>

      {activeIcp && (
        <div className="mt-2.5 space-y-2 rounded-[14px] border border-[#09232d]/08 bg-white px-3 py-2.5">
          <div>
            <p className="text-[9px] font-semibold uppercase tracking-wide text-[#09232d]/45">
              We will search
            </p>
            {searchQueries.length > 1 ? (
              <ul className="mt-0.5 space-y-0.5">
                {searchQueries.map((q) => (
                  <li key={q} className="text-[10px] leading-[14px] text-[#09232d]/85">
                    “{q}”
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-0.5 text-[10px] leading-[14px] text-[#09232d]/85">
                {searchQueries[0] || searchBrief}
              </p>
            )}
            {geoCaption ? (
              <p className="mt-1 text-[10px] leading-[14px] text-[#09232d]/70">{geoCaption}</p>
            ) : null}
            <p className="mt-1 text-[9px] leading-[13px] text-[#09232d]/50">
              Each selected country is searched. Other countries are excluded. Unconfirmed locations are marked.
            </p>
          </div>
          <div>
            <p className="text-[9px] font-semibold uppercase tracking-wide text-[#09232d]/45">Mode</p>
            <div className="mt-1 flex flex-wrap gap-1">
              {(
                [
                  ["both", "Both"],
                  ["companies", "Companies"],
                  ["people", "People"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => onEntityModeChange(value)}
                  className={`rounded-full px-2.5 py-0.5 text-[9px] font-semibold transition ${
                    entityMode === value
                      ? "bg-[#09232d] text-white"
                      : "border border-[#d7d7d7] bg-[#f8f8f8] text-[#09232d]/75 hover:bg-[#09232d]/5"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[9px] text-[#09232d]/55">
              Default is accounts + people. Change only if you want one entity type.
            </p>
          </div>
          <div>
            <p className="text-[9px] font-semibold uppercase tracking-wide text-[#09232d]/45">Count</p>
            <div className="mt-1 flex flex-wrap gap-1">
              {([12, 25, 40] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => onProspectCountChange(value)}
                  className={`rounded-full px-2.5 py-0.5 text-[9px] font-semibold transition ${
                    prospectCount === value
                      ? "bg-[#09232d] text-white"
                      : "border border-[#d7d7d7] bg-[#f8f8f8] text-[#09232d]/75 hover:bg-[#09232d]/5"
                  }`}
                >
                  {value}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[9px] text-[#09232d]/55">
              First page size. Use Generate more for leftover matches.
            </p>
          </div>
          <div>
            <p className="text-[9px] font-semibold uppercase tracking-wide text-[#09232d]/45">
              Then qualify with
            </p>
            {filterChips.length > 0 ? (
              <div className="mt-1 flex flex-wrap gap-1">
                {filterChips.map((chip) => (
                  <span
                    key={chip}
                    className="rounded-full border border-[#d7d7d7] bg-[#f8f8f8] px-2 py-0.5 text-[9px] font-medium text-[#09232d]/75"
                  >
                    {chip}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-0.5 text-[10px] text-[#09232d]/55">{qualifySummary}</p>
            )}
          </div>
        </div>
      )}

      {isLoading ? (
        <p className="mt-2 text-[10px] text-[#09232d]/50">Loading ICP builds…</p>
      ) : icpProfiles.length === 0 ? (
        <p className="mt-2 text-[10px] text-[#09232d]/50">No ICP builds yet. Create one to continue.</p>
      ) : (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {icpProfiles.map((profile) => (
            <button
              key={profile.id}
              type="button"
              disabled={isSwitching}
              onClick={() => onSelectIcp(profile.id)}
              className={`rounded-full border px-2.5 py-1 text-[9px] font-semibold transition disabled:opacity-60 ${
                profile.isActive
                  ? "border-[#09232d] bg-[#09232d] text-white"
                  : "border-[#d7d7d7] bg-white text-[#09232d] hover:bg-gray-100"
              }`}
            >
              {isSwitching && switchingId === profile.id ? "Switching…" : profile.name}
            </button>
          ))}
        </div>
      )}

      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          onClick={onConfirm}
          disabled={!activeIcp || isConfirming}
          className="se-primary h-7 rounded-full bg-[#09232d] px-3 text-[9px] font-semibold text-white transition disabled:opacity-50"
        >
          {isConfirming ? "Generating…" : "Confirm & Generate"}
        </button>
        <button
          type="button"
          onClick={onManageIcps}
          className="text-[9px] font-semibold text-[#09232d]/60 underline underline-offset-2 hover:text-[#09232d]"
        >
          Manage ICP Builds
        </button>
      </div>
    </div>
  );
}

export function ChatWorkspace({
  expanded,
  onToggleExpanded,
  onOpenIcpBuilder,
  onOpenOutreachSettings,
}: {
  expanded: boolean;
  onToggleExpanded: () => void;
  onOpenIcpBuilder: (opts?: { tightenProfileId?: string }) => void;
  onOpenOutreachSettings?: () => void;
}) {
  const queryClient = useQueryClient();
  const { data: activeProfile } = useActiveIcpProfile();
  const activeIcpId = activeProfile?.id;
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [draft, setDraft] = useState("");
  const [selectedIntent, setSelectedIntent] = useState<ChatIntent>("freeform");
  const [isIcpMenuOpen, setIsIcpMenuOpen] = useState(false);
  const usageQuery = useQuery({ queryKey: ["sales-engine", "usage"], queryFn: fetchUsage, staleTime: 30_000 });
  const searchUsage = usageQuery.data?.searches ?? { used: 0, limit: 500 };
  const [pendingGenerateRequest, setPendingGenerateRequest] = useState<{ prompt: string } | null>(null);
  const [generateEntityMode, setGenerateEntityMode] = useState<GenerateEntityMode>("both");
  const [generateProspectCount, setGenerateProspectCount] = useState<GenerateProspectCount>(12);
  const [isSyntheticThinking, setIsSyntheticThinking] = useState(false);
  const [outreachPreview, setOutreachPreview] = useState<OutreachPreviewState | null>(null);
  const [icpMenuPosition, setIcpMenuPosition] = useState<{ top: number; left: number; width: number } | null>(
    null
  );
  const transcriptRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const timersRef = useRef<number[]>([]);
  const nextMessageIdRef = useRef(2);
  const pendingUserMessageIdRef = useRef<number | null>(null);
  const messagesIcpRef = useRef<string | undefined>(undefined);
  function nextMessageId() {
    return nextMessageIdRef.current++;
  }
  const [backgroundRunIds, setBackgroundRunIds] = useState<Set<number>>(new Set());
  const icpMenuRef = useRef<HTMLDivElement>(null);
  const icpTriggerRef = useRef<HTMLButtonElement>(null);

  const { data: icpProfiles = [], isLoading: isIcpProfilesLoading } = useIcpProfiles();
  const { data: chatHistory, isLoading: isHistoryLoading } = useChatHistory(activeIcpId);
  const clearChatHistory = useClearChatHistory(activeIcpId);

  const activateIcpProfile = useActivateIcpProfile({
    onSuccess: (profile) => toast.success(`Switched active ICP to "${profile.name}"`),
    onError: (error) => toast.error(getApiErrorMessage(error, "Failed to switch ICP build.")),
  });

  useEffect(() => {
    if (!activeIcpId || isHistoryLoading) return;

    // Local-only messages (confirm card, just-sent prompts) belong to the ICP they were typed under.
    const sameIcp = messagesIcpRef.current === activeIcpId;
    messagesIcpRef.current = activeIcpId;

    if (!chatHistory || chatHistory.messages.length === 0) {
      setMessages((current) => {
        const local = sameIcp ? mergeServerHistoryWithLocal<ChatMessage>([], current) : [];
        return local.length > 0 ? [...initialMessages, ...local] : initialMessages;
      });
      nextMessageIdRef.current = Math.max(sameIcp ? nextMessageIdRef.current : 0, 2);

      return;
    }

    const serverMessages: ChatMessage[] = mapApiMessagesToUi(chatHistory.messages);
    setMessages((current) =>
      sameIcp ? mergeServerHistoryWithLocal(serverMessages, current) : serverMessages
    );
    const maxServerId = serverMessages.reduce((max, message) => Math.max(max, message.id), 0);
    nextMessageIdRef.current = Math.max(
      sameIcp ? nextMessageIdRef.current : 0,
      maxServerId + 1,
      chatHistory.messages.length + 2
    );
  }, [activeIcpId, chatHistory, isHistoryLoading]);

  const hasPendingDiscovery = useMemo(
    () => chatHistory?.messages.some((message) => Boolean(message.meta?.pending)) ?? false,
    [chatHistory]
  );

  usePendingChatDiscovery(activeIcpId, chatHistory?.messages, ({ intent }) => {
    toast.success(
      intent === "quick_research" ? "Research results are ready." : "Lead results are ready."
    );
  });

  useLayoutEffect(() => {
    if (!isIcpMenuOpen || !icpTriggerRef.current) return;
    const rect = icpTriggerRef.current.getBoundingClientRect();
    setIcpMenuPosition({ top: rect.bottom + 8, left: rect.left, width: Math.max(rect.width, 260) });
  }, [isIcpMenuOpen]);

  useEffect(() => {
    if (!isIcpMenuOpen) return;
    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (
        icpMenuRef.current &&
        !icpMenuRef.current.contains(target) &&
        icpTriggerRef.current &&
        !icpTriggerRef.current.contains(target)
      ) {
        setIsIcpMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [isIcpMenuOpen]);

  const sendMessage = useSendChatMessage(activeIcpId, {
    onSuccess: ({ assistant_message, pending }) => {
      const pendingUserId = pendingUserMessageIdRef.current;
      pendingUserMessageIdRef.current = null;
      if (pendingUserId != null) {
        setMessages((current) =>
          current.map((message) =>
            message.id === pendingUserId ? { ...message, failed: false } : message
          )
        );
      }

      if (!assistant_message) return;

      setMessages((current) => {
        const alreadyPresent = current.some(
          (message) =>
            message.role === "assistant" &&
            message.body === assistant_message.body &&
            (pending ? true : Boolean(message.leads?.length))
        );
        if (alreadyPresent) return current;

        const createdMessageId = nextMessageId();
        const nextMessages = [
          ...current,
          {
            id: createdMessageId,
            role: "assistant" as const,
            body: assistant_message.body,
            intent: assistant_message.intent,
            leads: assistant_message.leads ?? undefined,
            meta: assistant_message.meta ?? undefined,
          },
        ];

        if (
          assistant_message.intent === "create_outreach" &&
          assistant_message.meta?.outreach
        ) {
          const draft = assistant_message.meta.outreach as OutreachDraft;
          if (!draft.sent) {
            // Defer so we don't update another component during this setState.
            queueMicrotask(() => {
              setOutreachPreview(buildChatOutreachPreview(createdMessageId, draft));
            });
          }
        }

        return nextMessages;
      });
    },
    onError: (error) => {
      const pendingUserId = pendingUserMessageIdRef.current;
      pendingUserMessageIdRef.current = null;
      if (pendingUserId != null) {
        setMessages((current) =>
          current.map((message) =>
            message.id === pendingUserId ? { ...message, failed: true } : message
          )
        );
      } else {
        setMessages((current) => {
          for (let i = current.length - 1; i >= 0; i -= 1) {
            if (current[i].role === "user") {
              return current.map((message, index) =>
                index === i ? { ...message, failed: true } : message
              );
            }
          }
          return current;
        });
      }
      toast.error(
        isMissingActiveIcp(error)
          ? "Select an active ICP profile first. Open ICP Builder to create or activate one."
          : getApiErrorMessage(error, "P23 Africa OS couldn't process that request.")
      );
    },
  });

  function handleDetachToBackground() {
    const runId = sendMessage.detachToBackground();
    if (typeof runId === "number") {
      setBackgroundRunIds((current) => new Set(current).add(runId));
    }
    toast.info("Processing in background. You can keep chatting, and we'll notify you when results are ready.");
  }

  async function handleStopSearching() {
    await sendMessage.stopSearching();
    toast.message("Lead search stopped.");
  }

  function handleContinueWaiting() {
    sendMessage.continueWaiting();
    toast.message("Still searching... hang tight. You can stop anytime.");
  }

  const isThinking = isForegroundChatWaiting(sendMessage.isPending, sendMessage.waitMode) || isSyntheticThinking;
  const showWelcomeMessage = messages.length > 0 && messages[0]?.id === 1;

  function selectIntent(intent: ActionIntent) {
    setSelectedIntent((current) => (current === intent ? "freeform" : intent));
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }

  function clearIntent() {
    setSelectedIntent("freeform");
    inputRef.current?.focus();
  }

  function handleSend(
    prompt: string,
    intent: ChatIntent = selectedIntent,
    leadGenOptions?: { entityMode?: GenerateEntityMode; count?: number }
  ) {
    const trimmed = prompt.trim();
    if (!trimmed || isThinking) return;

    // Item 3: token/search usage lookup — answered locally, no real request sent.
    if (USAGE_QUESTION_PATTERN.test(trimmed)) {
      setMessages((current) => [
        ...current,
        { id: nextMessageId(), role: "user", body: trimmed, intent, localOnly: true },
      ]);
      setDraft("");
      setIsSyntheticThinking(true);
      const timer = window.setTimeout(() => {
        setIsSyntheticThinking(false);
        const remaining = Math.max(searchUsage.limit - searchUsage.used, 0);
        setMessages((current) => [
          ...current,
          {
            id: nextMessageId(),
            role: "assistant",
            body: `You've used ${searchUsage.used} of ${searchUsage.limit} searches this billing cycle. ${remaining} remaining.`,
            localOnly: true,
          },
        ]);
      }, 900);
      timersRef.current.push(timer);
      return;
    }

    // Vague generate asks → ICP confirm card. Specific niche asks → search user text immediately.
    if (shouldShowIcpConfirmCard(intent, trimmed)) {
      const { targetCount } = resolveGenerateLeadsPrompt(trimmed);
      setGenerateEntityMode("both");
      setGenerateProspectCount(
        targetCount === 25 || targetCount === 40 ? targetCount : 12
      );
      setMessages((current) => [
        ...current,
        {
          id: nextMessageId(),
          role: "user",
          body: trimmed,
          intent: "generate_leads",
          ...(targetCount != null ? { targetCount } : {}),
          localOnly: true,
        },
        { id: nextMessageId(), role: "assistant", body: "", kind: "confirm-icp", localOnly: true },
      ]);
      setDraft("");
      setPendingGenerateRequest({ prompt: trimmed });
      return;
    }

    if (intent === "generate_leads") {
      const { apiBody, targetCount } = resolveGenerateLeadsPrompt(trimmed);
      const userMessageId = nextMessageId();
      pendingUserMessageIdRef.current = userMessageId;
      setMessages((current) => [
        ...current,
        {
          id: userMessageId,
          role: "user",
          body: trimmed,
          intent,
          searchCaption: trimmed,
          entityMode: "both",
          ...(targetCount != null ? { targetCount } : {}),
          localOnly: true,
        },
      ]);
      setDraft("");
      setSelectedIntent("freeform");
      void queryClient.invalidateQueries({ queryKey: ["sales-engine", "usage"] });
      sendMessage.mutate({
        body: apiBody,
        intent: "generate_leads",
        entityMode: "both",
        ...(targetCount != null ? { count: targetCount } : {}),
      });
      return;
    }

    // generate_leads returned above, so only "Generate more" reaches here with lead-gen options.
    const isLeadGenIntent = intent === "generate_more_leads";
    const entityMode = isLeadGenIntent ? leadGenOptions?.entityMode : undefined;
    const count = isLeadGenIntent ? leadGenOptions?.count : undefined;
    const userMessageId = nextMessageId();
    pendingUserMessageIdRef.current = userMessageId;
    setMessages((current) => [
      ...current,
      {
        id: userMessageId,
        role: "user",
        body: trimmed,
        intent,
        ...(entityMode ? { entityMode } : {}),
        localOnly: true,
      },
    ]);
    setDraft("");
    sendMessage.mutate({
      body: trimmed,
      intent,
      ...(entityMode ? { entityMode } : {}),
      ...(count != null ? { count } : {}),
    });
  }

  function handleRetryFailedPrompt(message: ChatMessage) {
    if (!message.failed || isThinking) return;
    const intent = message.intent ?? "freeform";
    pendingUserMessageIdRef.current = message.id;
    setMessages((current) =>
      current.map((item) => (item.id === message.id ? { ...item, failed: false } : item))
    );
    const body =
      intent === "generate_leads"
        ? resolveGenerateLeadsPrompt(message.body).apiBody
        : message.body;
    const isLeadGenIntent = intent === "generate_leads" || intent === "generate_more_leads";
    sendMessage.mutate({
      body,
      intent,
      ...(isLeadGenIntent && message.entityMode ? { entityMode: message.entityMode } : {}),
      ...(isLeadGenIntent && message.targetCount != null ? { count: message.targetCount } : {}),
    });
  }

  function confirmGenerateLeads() {
    if (isThinking || !pendingGenerateRequest) return;
    const activeIcp = icpProfiles.find((profile) => profile.isActive);
    if (!activeIcp) {
      toast.error("Select an ICP profile first.");
      return;
    }

    const { apiBody, targetCount } = resolveGenerateLeadsPrompt(pendingGenerateRequest.prompt);
    // Typed counts the card can't represent (e.g. "find 30") win unless the user picked another option.
    const requestedCount =
      targetCount != null && targetCount !== 25 && targetCount !== 40 && generateProspectCount === 12
        ? targetCount
        : generateProspectCount;
    const searchBrief = composeIcpSearchBrief({
      customPrompt: activeIcp.config.customPrompt,
      description: activeIcp.description || activeIcp.config.description,
      industries: activeIcp.config.industries,
    });
    const largeRequestHint =
      targetCount != null && targetCount >= 50
        ? " Searching multiple sources. This may take 30 to 60 seconds."
        : "";

    let lastUserId: number | null = null;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === "user") {
        lastUserId = messages[i].id;
        break;
      }
    }
    pendingUserMessageIdRef.current = lastUserId;

    setMessages((current) =>
      current.map((message) => {
        if (lastUserId != null && message.id === lastUserId) {
          return {
            ...message,
            entityMode: generateEntityMode,
            searchCaption: searchBrief,
            targetCount: requestedCount,
          };
        }
        if (message.kind === "confirm-icp") {
          return {
            ...message,
            kind: undefined,
            body: `Using **${activeIcp.name}**. Generating prospects…${largeRequestHint}`,
            intent: "generate_leads" as const,
          };
        }
        return message;
      })
    );
    setPendingGenerateRequest(null);
    // Clear the intent chip so a follow-up reply (e.g. "yes") is treated as freeform
    // instead of re-triggering the ICP confirmation gate.
    setSelectedIntent("freeform");
    void queryClient.invalidateQueries({ queryKey: ["sales-engine", "usage"] });

    sendMessage.mutate({
      body: apiBody,
      intent: "generate_leads",
      entityMode: generateEntityMode,
      count: requestedCount,
    });
  }

  function scrollTranscriptToBottom() {
    const node = transcriptRef.current;
    if (!node) return;
    node.scrollTo({ top: node.scrollHeight, behavior: "smooth" });
  }

  useEffect(() => {
    if (messages.length === 1 && !isThinking) return;
    const frame = window.requestAnimationFrame(() => {
      scrollTranscriptToBottom();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [messages, isThinking, sendMessage.processingState]);

  useEffect(
    () => () => {
      timersRef.current.forEach((timer) => window.clearTimeout(timer));
      timersRef.current = [];
    },
    []
  );


  return (
    <>
    <section
      className={`se-surface relative flex flex-col overflow-hidden rounded-[35px] bg-white shadow-[0_8px_6px_rgba(0,0,0,0.15),0_4px_2px_rgba(0,0,0,0.3)] transition-[height] duration-300 ${
        expanded ? "h-[calc(100vh-112px)] min-h-[720px]" : "h-[600px]"
      }`}
    >
      <header className="mx-6 mt-5 flex h-[48px] shrink-0 items-center justify-between rounded-[24px] bg-[#09232d] px-6 text-white shadow-[0_6px_6px_rgba(0,0,0,0.18)] max-sm:mx-4">
        <button
          ref={icpTriggerRef}
          type="button"
          aria-haspopup="menu"
          aria-expanded={isIcpMenuOpen}
          onClick={() => setIsIcpMenuOpen((current) => !current)}
          className="flex items-center gap-3 rounded-full px-2 py-1 transition hover:bg-white/10"
        >
          <Sparkles size={18} className="shrink-0" />
          <span className="max-w-[220px] truncate text-[21px] font-semibold">
            {icpProfiles.find((profile) => profile.isActive)?.name ?? "Smart Leads"}
          </span>
          <ChevronDown
            size={14}
            className={`text-white/50 transition-transform ${isIcpMenuOpen ? "rotate-180" : ""}`}
          />
        </button>
        <button
          type="button"
          aria-label={expanded ? "Minimize Smart Leads" : "Expand Smart Leads"}
          onClick={onToggleExpanded}
          className="grid size-8 place-items-center rounded-full text-white/70 transition hover:bg-white/10 hover:text-white"
        >
          {expanded ? <Minimize2 size={18} /> : <Expand size={18} />}
        </button>
      </header>

      {isIcpMenuOpen &&
        icpMenuPosition &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={icpMenuRef}
            role="menu"
            style={{ top: icpMenuPosition.top, left: icpMenuPosition.left, width: icpMenuPosition.width }}
            className="fixed z-50 max-h-[320px] overflow-y-auto rounded-[16px] border border-black/5 bg-white p-1.5 text-[#09232d] shadow-[0_16px_32px_rgba(9,35,45,0.18)]"
          >
            <p className="px-2.5 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-wide text-gray-400">
              ICP Builds
            </p>
            {isIcpProfilesLoading && (
              <p className="px-2.5 py-2 text-[12px] text-gray-400">Loading…</p>
            )}
            {!isIcpProfilesLoading && icpProfiles.length === 0 && (
              <p className="px-2.5 py-2 text-[12px] text-gray-400">No ICP builds yet.</p>
            )}
            {icpProfiles.map((profile) => {
              const isSwitchingToThis = activateIcpProfile.isPending && activateIcpProfile.variables === profile.id;
              return (
                <button
                  key={profile.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={profile.isActive}
                  disabled={activateIcpProfile.isPending}
                  onClick={() => {
                    if (profile.isActive) {
                      setIsIcpMenuOpen(false);
                      return;
                    }
                    activateIcpProfile.mutate(profile.id, { onSuccess: () => setIsIcpMenuOpen(false) });
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-[10px] px-2.5 py-2 text-left text-[12px] font-medium transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-60 ${
                    profile.isActive ? "bg-gray-100" : ""
                  }`}
                >
                  <span className="truncate">{profile.name}</span>
                  {isSwitchingToThis ? (
                    <Loader2 size={14} className="shrink-0 animate-spin text-gray-400" />
                  ) : (
                    profile.isActive && <Check size={14} className="shrink-0 text-[#16b37d]" />
                  )}
                </button>
              );
            })}
            <div className="mt-1 border-t border-gray-100 pt-1">
              <button
                type="button"
                disabled={!activeIcpId || clearChatHistory.isPending}
                onClick={() => {
                  clearChatHistory.mutate(undefined, {
                    onSuccess: () => {
                      setMessages(initialMessages);
                      nextMessageIdRef.current = 2;
                      setIsIcpMenuOpen(false);
                      toast.success("Chat history cleared for this ICP.");
                    },
                    onError: (error) =>
                      toast.error(getApiErrorMessage(error, "Could not clear chat history.")),
                  });
                }}
                className="w-full rounded-[10px] px-2.5 py-2 text-left text-[12px] font-medium text-[#616263] transition hover:bg-gray-100 disabled:opacity-60"
              >
                Clear chat history
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsIcpMenuOpen(false);
                  onOpenIcpBuilder();
                }}
                className="w-full rounded-[10px] px-2.5 py-2 text-left text-[12px] font-semibold text-[#09232d] transition hover:bg-gray-100"
              >
                Manage ICP Builds
              </button>
            </div>
          </div>,
          document.body
        )}

      <div
        ref={transcriptRef}
        className={`mx-auto mt-5 min-h-0 w-full flex-1 overflow-y-auto scroll-smooth px-6 pb-4 text-[#09232d] max-sm:px-4 ${
          expanded ? "max-w-[1100px]" : "max-w-[824px]"
        }`}
      >
        <div className="space-y-4">
          {messages.map((message, index) => (<SafeItem key={message.id ?? index} name="chat message">{() => {
            const pendingRunId =
              typeof message.meta?.discovery_run_id === "number"
                ? message.meta.discovery_run_id
                : null;
            const isPendingMessage = Boolean(message.meta?.pending);
            const isBackgroundPending =
              isPendingMessage &&
              !isThinking &&
              (pendingRunId == null ||
                backgroundRunIds.has(pendingRunId) ||
                sendMessage.waitMode === "background" ||
                hasPendingDiscovery);

            return (
            <div key={message.id} className={message.role === "user" ? "ml-auto max-w-[78%]" : "max-w-full"}>
              {message.role === "user" &&
                message.intent &&
                message.intent !== "freeform" &&
                message.intent in INTENT_MODE_CONFIG && (
                <div className="mb-1.5 flex justify-end">
                  <IntentModeChip intent={message.intent as ActionIntent} compact />
                </div>
              )}
              {message.role === "user" &&
                (message.intent === "generate_leads" || message.intent === "generate_more_leads") &&
                (message.searchCaption || message.entityMode) && (
                  <p className="mb-1.5 text-right text-[9px] leading-[12px] text-[#09232d]/55">
                    {message.searchCaption
                      ? `Searching: ${message.searchCaption}`
                      : "Searching from your ICP"}
                    {" · "}
                    Mode: {entityModeLabel(message.entityMode ?? "both")}
                  </p>
                )}
              {isBackgroundPending && (
                <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#09232d]/8 px-2 py-0.5 text-[8px] font-semibold text-[#09232d]/70">
                    <Loader2 size={10} className="animate-spin" />
                    {typeof message.meta?.progress_message === "string" && message.meta.progress_message
                      ? message.meta.progress_message
                      : message.meta?.awaiting_user_choice
                      ? "Still searching. Timeout is a last resort"
                      : "Processing in background"}
                  </span>
                  {typeof pendingRunId === "number" && Boolean(message.meta?.awaiting_user_choice) && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await cancelDiscoveryRun(pendingRunId);
                          toast.message("Lead search stopped.");
                          queryClient.invalidateQueries({
                            queryKey: SALES_ENGINE_CHAT_KEYS.history(activeIcpId),
                          });
                        } catch {
                          toast.error("Couldn’t stop the search. Try again.");
                        }
                      }}
                      className="rounded-[10px] border border-[#09232d]/15 bg-white px-2.5 py-0.5 text-[8px] font-semibold text-[#09232d] transition hover:bg-[#09232d]/5"
                    >
                      Stop searching
                    </button>
                  )}
                </div>
              )}
              {message.kind === "confirm-icp" ? (
                <IcpConfirmationCard
                  icpProfiles={icpProfiles}
                  isLoading={isIcpProfilesLoading}
                  isSwitching={activateIcpProfile.isPending}
                  switchingId={activateIcpProfile.variables}
                  isConfirming={isThinking}
                  entityMode={generateEntityMode}
                  onEntityModeChange={setGenerateEntityMode}
                  prospectCount={generateProspectCount}
                  onProspectCountChange={setGenerateProspectCount}
                  onSelectIcp={(id) => activateIcpProfile.mutate(id)}
                  onConfirm={confirmGenerateLeads}
                  onManageIcps={() => onOpenIcpBuilder()}
                />
              ) : (
                <div
                  className={
                    message.role === "user"
                      ? `rounded-[18px] bg-[#09232d] px-4 py-3 text-[12px] leading-[16px] text-white ${
                          message.failed ? "opacity-80 ring-1 ring-red-400/40" : ""
                        }`
                      : showWelcomeMessage && index === 0
                        ? "text-[12px] leading-[15px] text-[#09232d]"
                        : "rounded-[18px] bg-[#f8f8f8] px-4 py-3 text-[12px] leading-[16px] text-[#09232d]"
                  }
                >
                  <ChatMessageBody
                    content={message.body}
                    variant={message.role === "user" ? "user" : showWelcomeMessage && index === 0 ? "welcome" : "assistant"}
                  />
                </div>
              )}
              {message.role === "user" && message.failed && (
                <div className="mt-1.5 flex items-center justify-end gap-1.5">
                  <span className="text-[9px] font-medium text-[#9d9d9d]">Couldn’t send</span>
                  <button
                    type="button"
                    aria-label="Retry prompt"
                    title="Retry"
                    disabled={isThinking}
                    onClick={() => handleRetryFailedPrompt(message)}
                    className="grid size-6 place-items-center rounded-full text-[#616263] transition hover:bg-[#09232d]/8 hover:text-[#09232d] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <RotateCcw size={12} />
                  </button>
                </div>
              )}
              {message.role === "assistant" &&
                message.intent === "quick_research" &&
                !isPendingMessage && (
                  <ResearchSourcesList sources={researchSourcesFromMeta(message.meta)} />
                )}
              {message.leads && message.leads.length > 0 && (
                <LeadInlineResults
                  leads={message.leads}
                  onLeadsChange={(leads) => {
                    setMessages((current) =>
                      current.map((item) => (item.id === message.id ? { ...item, leads } : item))
                    );
                  }}
                  onNotRelevant={(lead) => {
                    setMessages((current) =>
                      current.map((item) =>
                        item.id === message.id
                          ? {
                              ...item,
                              leads: (item.leads ?? []).filter((entry) => entry.id !== lead.id),
                            }
                          : item
                      )
                    );
                    void submitLeadFeedback(lead.id).catch(() => undefined);
                    toast.message(`Marked “${lead.name}” as not relevant.`);
                  }}
                />
              )}
              {message.role === "assistant" &&
                (message.intent === "generate_leads" || message.intent === "generate_more_leads") &&
                !isPendingMessage &&
                (() => {
                  const degraded = message.meta?.retrieval_degraded as
                    | { web_search?: boolean; reason?: string }
                    | undefined;
                  if (!degraded?.web_search) return null;
                  const label =
                    degraded.reason === "credits_exhausted"
                      ? "Web search is out of credits"
                      : degraded.reason === "unauthorized"
                        ? "Web search key was rejected"
                        : degraded.reason === "rate_limited"
                          ? "Web search hit its rate limit"
                          : "Web search failed on every query";
                  return (
                    <div className="mt-2 rounded-[14px] border border-red-200/80 bg-red-50/70 px-3 py-2">
                      <p className="text-[10px] font-semibold text-[#09232d]">{label}</p>
                      <p className="mt-0.5 text-[10px] leading-[14px] text-[#09232d]/75">
                        These results came from the company database only, so location and
                        search-brief fit are unverified.
                      </p>
                    </div>
                  );
                })()}
              {message.role === "assistant" &&
                (message.intent === "generate_leads" || message.intent === "generate_more_leads") &&
                !isPendingMessage &&
                (() => {
                  const tighten = message.meta?.icp_tighten as
                    | { suggested?: boolean; reason?: string }
                    | undefined;
                  if (!tighten?.suggested) return null;
                  return (
                    <div className="mt-2 flex flex-wrap items-center gap-2 rounded-[14px] border border-amber-200/80 bg-amber-50/70 px-3 py-2">
                      <p className="flex-1 text-[10px] leading-[14px] text-[#09232d]/80">
                        {typeof tighten.reason === "string" && tighten.reason.trim()
                          ? tighten.reason
                          : "Few usable leads matched this ICP."}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenIcpBuilder(
                            activeIcpId ? { tightenProfileId: activeIcpId } : undefined
                          )
                        }
                        className="shrink-0 rounded-full border border-[#09232d]/20 bg-white px-3 py-1 text-[10px] font-semibold text-[#09232d] transition hover:bg-[#09232d]/5"
                      >
                        Tighten ICP
                      </button>
                    </div>
                  );
                })()}
              {message.role === "assistant" &&
                (message.intent === "generate_leads" || message.intent === "generate_more_leads") &&
                Boolean(message.leads?.length) &&
                !isPendingMessage &&
                !isThinking && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        handleSend("Generate more prospects for the same ICP", "generate_more_leads", {
                          entityMode: generateEntityMode,
                          count: generateProspectCount,
                        });
                      }}
                      className="rounded-full border border-[#c8f0ff] bg-[#e4faff] px-3 py-1.5 text-[10px] font-semibold text-[#09232d] transition hover:bg-[#d6f5ff]"
                    >
                      Generate more prospects
                    </button>
                    <div className="flex items-center gap-1">
                      {(
                        [
                          ["both", "Both"],
                          ["companies", "Companies"],
                          ["people", "People"],
                        ] as const
                      ).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => setGenerateEntityMode(value)}
                          className={`rounded-full px-2 py-0.5 text-[8px] font-semibold transition ${
                            generateEntityMode === value
                              ? "bg-[#09232d] text-white"
                              : "border border-[#d7d7d7] bg-white text-[#09232d]/70"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              {message.role === "assistant" &&
                message.intent === "create_outreach" &&
                message.meta?.outreach != null && (
                  <ChatOutreachReviewCard
                    draft={message.meta.outreach as OutreachDraft}
                    onReview={() =>
                      setOutreachPreview(
                        buildChatOutreachPreview(message.id, message.meta?.outreach as OutreachDraft)
                      )
                    }
                  />
                )}
              {message.role === "assistant" && message.kind !== "confirm-icp" && (
                <div className="mt-5 flex items-center gap-5 text-[#cfcfcf]">
                  <button type="button" aria-label="Helpful" className={message.feedback === "up" ? "text-[#09232d]" : ""} onClick={() => { setMessages((current) => current.map((item) => item.id === message.id ? { ...item, feedback: "up" } : item)); void submitChatFeedback(message.id, "up").catch(() => undefined); }}><ThumbsUp size={14} /></button>
                  <button type="button" aria-label="Not helpful" className={message.feedback === "down" ? "text-[#09232d]" : ""} onClick={() => { setMessages((current) => current.map((item) => item.id === message.id ? { ...item, feedback: "down" } : item)); void submitChatFeedback(message.id, "down").catch(() => undefined); }}><ThumbsDown size={14} /></button>
                  <button type="button" aria-label="Copy message" onClick={() => { void navigator.clipboard.writeText(message.body); toast.success("Copied."); }}><Copy size={14} /></button>
                </div>
              )}
            </div>
            );
          }}</SafeItem>))}
          {isThinking && sendMessage.processingState && (
            sendMessage.processingState.intent === "quick_research" ? (
              <ResearchProcessingPanel
                state={sendMessage.processingState}
                onDetachToBackground={handleDetachToBackground}
              />
            ) : (
              <ProcessingPanel
                state={sendMessage.processingState}
                onDetachToBackground={handleDetachToBackground}
                onStopSearching={handleStopSearching}
                onContinueWaiting={handleContinueWaiting}
              />
            )
          )}
          <div aria-hidden className="h-2" />
        </div>
      </div>

      <div
        className={`mx-auto mb-5 w-[calc(100%-88px)] shrink-0 rounded-[22px] border border-[#d7d7d7] bg-white shadow-sm max-sm:mb-4 max-sm:w-[calc(100%-32px)] ${
          expanded ? "max-w-[1100px]" : "max-w-[824px]"
        }`}
      >
        <div className="flex min-h-[43px] flex-wrap items-center gap-2 rounded-t-[22px] border-b border-[#ececec] px-5 py-1.5">
          <Plus size={21} className="shrink-0 text-[#09232d]" />
          {selectedIntent !== "freeform" && (
            <IntentModeChip intent={selectedIntent} onClear={clearIntent} />
          )}
          <input
            ref={inputRef}
            aria-label="Ask P23 Africa OS"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.shiftKey) return;
              event.preventDefault();
              if (draft.trim()) handleSend(draft, selectedIntent);
            }}
            className="h-8 min-w-[120px] flex-1 bg-white text-[10px] text-[#09232d] outline-none placeholder:text-[#b5b5b5]"
            placeholder={INTENT_PLACEHOLDERS[selectedIntent]}
          />
          <button
            type="button"
            aria-label="Send message"
            onClick={() => handleSend(draft, selectedIntent)}
            disabled={isThinking || !draft.trim()}
            className="se-primary grid size-[30px] shrink-0 place-items-center rounded-full bg-[#09232d] text-white disabled:opacity-60"
          >
            <Send size={15} fill="currentColor" />
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-4 px-4 py-4">
          <PromptButton
            icon={<Globe2 size={17} />}
            label="Quick Research"
            active={selectedIntent === "quick_research"}
            onSelect={() => selectIntent("quick_research")}
            tint={INTENT_MODE_CONFIG.quick_research.tint}
            disabled={isThinking}
          />
          <PromptButton
            icon={<UsersRound size={17} />}
            label="Generate New Prospects"
            active={selectedIntent === "generate_leads"}
            onSelect={() => selectIntent("generate_leads")}
            tint={INTENT_MODE_CONFIG.generate_leads.tint}
            disabled={isThinking}
          />
          <PromptButton
            icon={<Lightbulb size={17} />}
            label="Create Outreach Message"
            active={selectedIntent === "create_outreach"}
            onSelect={() => selectIntent("create_outreach")}
            tint={INTENT_MODE_CONFIG.create_outreach.tint}
            disabled={isThinking}
          />
        </div>
      </div>
    </section>

    <OutreachPreviewModal
      open={outreachPreview != null}
      onClose={() => setOutreachPreview(null)}
      activityId={outreachPreview?.activityId ?? null}
      channel={outreachPreview?.channel ?? "email"}
      initialSubject={outreachPreview?.subject}
      initialBody={outreachPreview?.body ?? ""}
      initialToEmail={outreachPreview?.toEmail}
      contextLabel={outreachPreview?.contextLabel}
      alignmentNote={outreachPreview?.alignmentNote}
      onConfigureSender={onOpenOutreachSettings}
      onSent={() => {
        const messageId = outreachPreview?.messageId;
        if (messageId != null) {
          setMessages((current) =>
            current.map((item) =>
              item.id === messageId
                ? {
                    ...item,
                    meta: {
                      ...item.meta,
                      outreach: { ...(item.meta?.outreach as OutreachDraft), sent: true },
                    },
                  }
                : item
            )
          );
        }
        setOutreachPreview(null);
      }}
    />
    </>
  );
}

export const DELIVERY_STATUS_BADGES: Record<string, { label: string; className: string }> = {
  queued: { label: "Queued", className: "bg-[#f59e0b]/20 text-[#92400e]" },
  sent: { label: "Sent", className: "bg-white/70 text-[#09232d]" },
  delivered: { label: "Delivered", className: "bg-[#16b37d]/20 text-[#087652]" },
  opened: { label: "Opened", className: "bg-[#2563eb]/15 text-[#1d4ed8]" },
  clicked: { label: "Clicked", className: "bg-[#7c3aed]/15 text-[#6d28d9]" },
  bounced: { label: "Bounced", className: "bg-[#ef4444]/15 text-[#b91c1c]" },
  dropped: { label: "Dropped", className: "bg-[#ef4444]/15 text-[#b91c1c]" },
  spam: { label: "Marked spam", className: "bg-[#ef4444]/15 text-[#b91c1c]" },
  unsubscribed: { label: "Unsubscribed", className: "bg-[#f59e0b]/20 text-[#92400e]" },
  failed: { label: "Failed", className: "bg-[#ef4444]/15 text-[#b91c1c]" },
};