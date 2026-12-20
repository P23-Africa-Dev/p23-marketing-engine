"use client";

import { SafeItem, SafeSection } from "@/components/ui/safe-boundary";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import { PAGE_SIZE, ProspectPagination } from "@/components/ui/prospect-pagination";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { OutreachPreviewModal } from "./outreach-preview-modal";
import {
  AddToCrmPipelineModal,
  CreateOutreachConfirmModal,
  SetReminderConfirmModal,
} from "./crm-action-modals";
import { SocialScanPanel } from "./social-scan-panel";
import { ScanRunSummaryPanel } from "./scan-run-summary-panel";
import { SocialOpportunityEmptyState, SocialSignalsEmptyState } from "./social-listening-empty-states";
import { SocialOpportunityDetailSkeleton, SocialSignalsTableSkeleton } from "./social-scan-skeletons";
import { SearchableSelect, type SelectOption } from "@/components/ui/searchable-select";
import { useActiveIcpProfile } from "@/hooks/use-sales-engine-icp";
import { isMissingActiveIcp } from "@/hooks/use-sales-engine-chat";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useCreateSignalOutreach,
  useDismissSignal,
  useSetSignalReminder,
  useSignalTypes,
  useSocialListeningBootstrap,
  useSocialListeningSignals,
  useSyncSignalToCrm,
  useTriggerSocialListeningRun,
} from "@/hooks/use-sales-engine-social-listening";
import { getSocialListeningEmptyState } from "@/lib/social-listening-empty-state";
import {
  useSocialListeningSettings,
  useUpdateSocialListeningSettings,
} from "@/hooks/use-sales-engine-social-settings";
import { getApiErrorMessage } from "@/lib/api/errors";
import {
  fetchSocialFilters,
  formatRelativeTime,
  isFreshSignal,
  normalizeOutreachSubjectBody,
  normalizeRecommendedAction,
  syncSocialSignalsBatch,
  type FreshnessWindowDays,
  type SocialListeningSettings,
} from "@/lib/api/sales-engine";
import {
  Check,
  CircleCheck,
  Clock,
  Copy,
  Loader2,
  MessageCircle,
  MoreVertical,
  RefreshCw,
  Search,
  Send,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  User,
  UserPlus,
  ListChecks,
  X,
} from "lucide-react";
import { useSalesEngineCrmPipelines } from "@/hooks/use-sales-engine-pipelines";
import {
  CompanyBuildingIcon,
  INTENT_SETTING_OPTIONS,
  MetricCard,
  OutreachPreviewState,
  ReminderList,
  SOURCE_SETTING_OPTIONS,
  SocialSignal,
  SocialStatCard,
  formatChange,
  formatPostedDate,
  getIntentColor,
  intentFilterOptions,
  legacySignalTypeFilterOptions,
  matchedIcpFieldLabels,
  primarySignalTypeLabel,
  scoreBand,
  sourceFilterOptions,
} from "./sales-engine-shared";

/**
 * Smart Lead search stays flexible on purpose — a typed question can surface
 * strong matches outside the saved ICP, explained via icp_relevance_reason.
 * Social Listening scans are always ICP-driven with no live query behind
 * them, so they apply the ICP filter strictly: nothing outside your filter
 * criteria appears there. See backend_implementation_plan.md Phase 2.1.
 */
function SourceBadge({ sourceIcon }: { sourceIcon: string }) {
  const isLinkedIn = sourceIcon === "in";
  const isReddit = sourceIcon === "r";
  const isGoogle = sourceIcon === "G" || sourceIcon.toLowerCase() === "google";
  const isMeta =
    sourceIcon === "f" ||
    sourceIcon.toLowerCase() === "meta" ||
    sourceIcon.toLowerCase() === "facebook";

  if (isGoogle) {
    return (
      <span
        aria-label="Google Search"
        className="grid size-[22px] shrink-0 place-items-center rounded-[6px] bg-white text-[11px] font-bold shadow-sm border border-gray-200"
      >
        <svg viewBox="0 0 24 24" className="size-3.5" aria-hidden="true">
          <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z" />
          <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z" />
          <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.98 0 12s.45 3.82 1.25 5.42l4.03-3.15z" />
          <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z" />
        </svg>
      </span>
    );
  }

  if (isMeta) {
    return (
      <span
        aria-label="Meta"
        className="grid size-[22px] shrink-0 place-items-center rounded-full bg-[#1877F2] text-[10px] font-bold text-white"
      >
        f
      </span>
    );
  }

  return (
    <span
      className={`grid size-[22px] shrink-0 place-items-center rounded-full text-[10px] font-bold text-white ${
        isLinkedIn ? "bg-[#0a66c2]" : isReddit ? "bg-[#ff4500]" : "bg-black"
      }`}
    >
      {sourceIcon}
    </span>
  );
}

function ScoreGauge({
  score,
  dark = false,
  compact = false,
}: {
  score: number;
  dark?: boolean;
  compact?: boolean;
}) {
  if (compact) {
    return (
      <div className="flex flex-col items-center">
        <div className="relative grid size-[30px] place-items-center">
          <span
            className={`sales-gauge-spin absolute inset-0 rounded-full border-[2.5px] border-[#2ae9c9] border-l-transparent rotate-[-35deg] ${
              dark ? "bg-[#153841]" : "bg-white"
            }`}
          />
          <span
            className={`absolute inset-[3.5px] rounded-full ${dark ? "bg-[#14343e]" : "bg-white"}`}
          />
          <span className={`relative text-[8px] font-semibold ${dark ? "text-white" : "text-[#09232d]"}`}>{score}%</span>
        </div>
        <span className={`mt-0.5 text-[7px] leading-tight ${dark ? "text-white/80" : "text-[#616263]"}`}>{scoreBand(score)}</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative grid size-[43px] place-items-center">
        <span
          className={`sales-gauge-spin absolute inset-0 rounded-full border-[4px] border-[#2ae9c9] border-l-transparent rotate-[-35deg] ${
            dark ? "bg-[#153841]" : "bg-white"
          }`}
        />
        <span
          className={`absolute inset-[7px] rounded-full ${dark ? "bg-[#14343e]" : "bg-white"}`}
        />
        <span className={`relative text-[9px] font-semibold ${dark ? "text-white" : "text-[#09232d]"}`}>{score}%</span>
      </div>
      <span className={`text-[9px] ${dark ? "text-white/80" : "text-[#616263]"}`}>{scoreBand(score)}</span>
    </div>
  );
}

function SignalActionMenu({
  signal,
  isActive = false,
  onRemove,
  onSelect,
  onCreateOutreach,
  onAddToCrm,
  onSetReminder,
}: {
  signal: SocialSignal;
  isActive?: boolean;
  onRemove?: (id: number) => void;
  onSelect?: (signal: SocialSignal) => void;
  onCreateOutreach?: (signal: SocialSignal) => void;
  onAddToCrm?: (signal: SocialSignal) => void;
  onSetReminder?: (signal: SocialSignal) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  const updatePosition = () => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const menuWidth = 150;
    const menuHeight = 155;
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow < menuHeight ? rect.top - menuHeight : rect.bottom + 4;
    const left = Math.max(12, rect.right - menuWidth);
    setPosition({ top, left });
  };

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        buttonRef.current &&
        !buttonRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    }
    function handleScroll() {
      setIsOpen(false);
    }
    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", handleScroll);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleScroll);
    };
  }, [isOpen]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label="Signal actions"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={(e) => {
          e.stopPropagation();
          onSelect?.(signal);
          setIsOpen((prev) => !prev);
        }}
        className={`grid size-6 place-items-center rounded-full transition cursor-pointer ${
          isActive
            ? "hover:bg-white/20 text-white"
            : "hover:bg-black/10 text-[#616263]"
        } ${isOpen ? (isActive ? "bg-white/20" : "bg-black/10") : ""}`}
      >
        <MoreVertical
          size={16}
          className={`transition-colors ${isActive ? "text-white" : "text-[#616263]"}`}
        />
      </button>

      {isOpen &&
        position &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{ top: position.top, left: position.left }}
            className="fixed z-50 w-[150px] rounded-[14px] border border-black/10 bg-white p-1.5 text-[#09232d] shadow-[0_12px_28px_rgba(9,35,45,0.18)]"
          >
            <button
              type="button"
              role="menuitem"
              onClick={(e) => {
                e.stopPropagation();
                setIsOpen(false);
                if (onCreateOutreach) {
                  onCreateOutreach(signal);
                } else {
                  toast.success(`Opening outreach composer for ${signal.company} (${signal.profile})…`);
                }
              }}
              className="flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-left text-[11px] font-medium text-[#09232d] transition hover:bg-gray-100 cursor-pointer"
            >
              <Send size={13} className="shrink-0 text-[#09232d]" />
              <span>Outreach</span>
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={Boolean(signal.native_crm_saved)}
              onClick={(e) => {
                e.stopPropagation();
                setIsOpen(false);
                if (signal.native_crm_saved) return;
                if (onAddToCrm) {
                  onAddToCrm(signal);
                } else {
                  toast.success(`Added ${signal.company} to CRM pipeline.`);
                }
              }}
              className="flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-left text-[11px] font-medium text-[#09232d] transition hover:bg-gray-100 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
            >
              <UserPlus size={13} className="shrink-0 text-[#09232d]" />
              <span>{signal.native_crm_saved ? "Already in CRM" : "Add to CRM"}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={(e) => {
                e.stopPropagation();
                setIsOpen(false);
                if (onSetReminder) {
                  onSetReminder(signal);
                } else {
                  toast.success(`Reminder set for ${signal.company}.`);
                }
              }}
              className="flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-left text-[11px] font-medium text-[#09232d] transition hover:bg-gray-100 cursor-pointer"
            >
              <Clock size={13} className="shrink-0 text-[#09232d]" />
              <span>Set Reminder</span>
            </button>
            <div className="my-1 border-t border-gray-100" />
            <button
              type="button"
              role="menuitem"
              onClick={(e) => {
                e.stopPropagation();
                setIsOpen(false);
                if (onRemove) {
                  onRemove(signal.id);
                } else {
                  toast.success(`Signal from ${signal.company} removed.`);
                }
              }}
              className="flex w-full items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-left text-[11px] font-medium text-red-600 transition hover:bg-red-50 cursor-pointer"
            >
              <Trash2 size={13} className="shrink-0 text-red-500" />
              <span>Remove</span>
            </button>
          </div>,
          document.body
        )}
    </>
  );
}

function SocialSignalRow({
  signal,
  isActive = false,
  selected = false,
  selectionMode = false,
  onToggleSelect,
  onSelect,
  onRemoveSignal,
  onCreateOutreach,
  onAddToCrm,
  onSetReminder,
}: {
  signal: SocialSignal;
  isActive?: boolean;
  selected?: boolean;
  selectionMode?: boolean;
  onToggleSelect?: (signal: SocialSignal) => void;
  onSelect: (signal: SocialSignal) => void;
  onRemoveSignal?: (id: number) => void;
  onCreateOutreach?: (signal: SocialSignal) => void;
  onAddToCrm?: (signal: SocialSignal) => void;
  onSetReminder?: (signal: SocialSignal) => void;
}) {
  const isIndividual =
    signal.entityType === "individual" || (signal.company ?? "").toLowerCase() === "individual";
  const fresh = isFreshSignal(signal.posted_at);
  const inCrm = Boolean(signal.native_crm_saved);

  return (
    <tr
      onClick={() => onSelect(signal)}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(signal);
        }
      }}
      className={`se-table-row ${isActive ? "se-table-row-active" : ""} group cursor-pointer outline-none ${
        isActive
          ? "text-white"
          : "text-[#616263]"
      }`}
    >
      {selectionMode && (
        <td className="w-9 rounded-l-[20px] px-2 py-2.5">
          <input
            type="checkbox"
            checked={selected}
            disabled={inCrm}
            aria-label={`Select ${signal.profile || signal.company}`}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => {
              e.stopPropagation();
              onToggleSelect?.(signal);
            }}
            className="ml-2 size-3.5 cursor-pointer accent-[#09232d] disabled:cursor-not-allowed disabled:opacity-40"
          />
        </td>
      )}
      <td className={`px-3 py-2.5 ${selectionMode ? "" : "rounded-l-[20px]"}`}>
        <div className="flex min-w-0 items-start gap-2.5">
          <SourceBadge sourceIcon={signal.sourceIcon} />
          <div className="min-w-0 flex-1">
            <div className="mb-1 flex flex-wrap items-center gap-1">
              {fresh && (
                <span
                  className={`inline-flex rounded-full px-1.5 py-0.5 text-[7px] font-semibold uppercase tracking-wide ${
                    isActive
                      ? "bg-[#8dec66]/25 text-[#8dec66]"
                      : "bg-[#e8f8df] text-[#2f6b1f]"
                  }`}
                >
                  Fresh
                </span>
              )}
              {inCrm && (
                <span
                  className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[7px] font-semibold ${
                    isActive
                      ? "bg-[#8dec66]/25 text-[#8dec66]"
                      : "bg-[#16b37d]/10 text-[#087652]"
                  }`}
                >
                  <CircleCheck size={9} />
                  In CRM
                </span>
              )}
            </div>
            <p
              className={`line-clamp-3 text-[9px] leading-[11px] transition-colors ${
                isActive ? "text-white" : "text-[#616263]"
              }`}
            >
              {signal.signal}
            </p>
          </div>
        </div>
      </td>
      <td className="whitespace-nowrap px-2 py-2.5 align-middle">
        <p className="text-[8px] leading-[11px]">{signal.source}</p>
        <p
          className={`mt-0.5 text-[7.5px] leading-[10px] transition-colors ${
            isActive ? "text-white/70" : "text-[#616263]/70"
          }`}
        >
          {formatPostedDate(signal.posted_at) || formatRelativeTime(signal.posted_at) || "Date unknown"}
        </p>
      </td>
      <td className="px-2 py-2.5 align-middle">
        <p className="max-w-[75px] text-[8px] leading-[11px] line-clamp-2">{signal.persona}</p>
      </td>
      <td className="px-2 py-2.5 align-middle">
        <div className="flex min-w-0 max-w-[125px] items-center gap-1.5">
          {isIndividual ? (
            <User
              size={16}
              className={`shrink-0 transition-colors ${
                isActive ? "text-white" : "text-[#616263]"
              }`}
            />
          ) : (
            <CompanyBuildingIcon
              className={`size-4 shrink-0 transition-colors ${
                isActive ? "text-white" : "text-[#616263]"
              }`}
            />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[8.5px] font-semibold leading-[11px]">{signal.company}</p>
            {signal.location && (
              <p className="truncate text-[7.5px] leading-[10px] opacity-80">{signal.location}</p>
            )}
          </div>
        </div>
      </td>
      <td className="whitespace-nowrap px-2 py-2.5 align-middle">
        <div className="flex flex-col items-start gap-1">
          <span
            className="inline-flex whitespace-nowrap rounded-full px-1.5 py-0.5 text-[7px] font-semibold text-white"
            style={{ backgroundColor: getIntentColor(primarySignalTypeLabel(signal)) }}
          >
            {primarySignalTypeLabel(signal)}
          </span>
        </div>
      </td>
      <td className="px-1.5 py-2.5 align-middle">
        <ScoreGauge score={signal.score} dark={isActive} compact />
        {signal.opportunityTier === "possible" && (
          <span
            className="mt-1 block text-center text-[8px] font-medium text-[#9a6b00]"
            title="A real opening that scored below your minimum. Worth a look."
          >
            Possible opening
          </span>
        )}
      </td>
      <td className="rounded-r-[20px] px-2.5 py-2.5 align-middle">
        <div className="flex items-center justify-center gap-1.5">
          <button
            type="button"
            aria-label={`Message ${signal.profile || signal.company}`}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(signal);
              if (onCreateOutreach) {
                onCreateOutreach(signal);
              } else {
                toast.info(`Opening message composer for ${signal.profile || signal.company}…`);
              }
            }}
            className={`grid size-6 place-items-center rounded-full transition cursor-pointer ${
              isActive ? "hover:bg-white/20" : "hover:bg-black/10"
            }`}
          >
            <MessageCircle
              size={14}
              className={`transition-colors ${
                isActive ? "text-white" : "text-[#616263]"
              }`}
            />
          </button>
          <SignalActionMenu
            signal={signal}
            isActive={isActive}
            onRemove={onRemoveSignal}
            onSelect={onSelect}
            onCreateOutreach={onCreateOutreach}
            onAddToCrm={onAddToCrm}
            onSetReminder={onSetReminder}
          />
        </div>
      </td>
    </tr>
  );
}

function SocialSignalsTable({
  signals,
  activeSignalId,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  onClearSelection,
  onBulkAddToCrm,
  isBulkSyncing,
  onHoverSignal,
  onRemoveSignal,
  onCreateOutreach,
  onAddToCrm,
  onSetReminder,
  page,
  onPageChange,
  hasActiveFilters,
  onClearFilter,
  isLoading,
  isScanning,
  emptyState,
  onEmptyScanNow,
  onEmptyOpenSettings,
  enabledSources,
  scanPanel,
  lastRunSummary,
}: {
  signals: SocialSignal[];
  activeSignalId?: number | null;
  selectedIds: number[];
  onToggleSelect: (signal: SocialSignal) => void;
  onToggleSelectAll: () => void;
  onClearSelection: () => void;
  onBulkAddToCrm: () => void;
  isBulkSyncing?: boolean;
  onHoverSignal: (signal: SocialSignal) => void;
  onRemoveSignal?: (id: number) => void;
  onCreateOutreach?: (signal: SocialSignal) => void;
  onAddToCrm?: (signal: SocialSignal) => void;
  onSetReminder?: (signal: SocialSignal) => void;
  page: number;
  onPageChange: Dispatch<SetStateAction<number>>;
  hasActiveFilters: boolean;
  onClearFilter: () => void;
  isLoading?: boolean;
  isScanning?: boolean;
  emptyState?: ReturnType<typeof getSocialListeningEmptyState>;
  onEmptyScanNow?: () => void;
  onEmptyOpenSettings?: () => void;
  enabledSources?: string[];
  scanPanel?: ReactNode;
  lastRunSummary?: ReactNode;
}) {
  const [selectionMode, setSelectionMode] = useState(false);
  const currentList = signals;
  const totalItems = currentList.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const paginatedList = currentList.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const empty = totalItems === 0;
  const showSkeleton = (isLoading || isScanning) && signals.length === 0;
  const skeletonRows = isScanning ? 5 : 4;
  const selectableSignals = signals.filter((signal) => !signal.native_crm_saved);
  const allSelectableSelected =
    selectableSignals.length > 0 &&
    selectableSignals.every((signal) => selectedIds.includes(signal.id));

  const exitSelectionMode = () => {
    setSelectionMode(false);
    onClearSelection();
  };

  return (
    <section className="se-surface flex flex-1 min-h-0 flex-col rounded-[30px] bg-white p-2 shadow-[0_8px_12px_6px_rgba(0,0,0,0.15),0_4px_4px_rgba(0,0,0,0.3)] overflow-hidden">
      {isScanning && scanPanel}
      {!isScanning && lastRunSummary}
      <div className="mb-2 flex items-center justify-end gap-2 px-2 pt-1">
        {selectionMode ? (
          <div className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-[14px] border border-[#09232d]/10 bg-[#f8f8f8] px-3 py-2">
            <p className="text-[9px] font-medium text-[#616263]">
              {selectedIds.length > 0
                ? `${selectedIds.length} signal${selectedIds.length === 1 ? "" : "s"} selected`
                : "Select signals to add to CRM"}
            </p>
            <div className="flex shrink-0 items-center gap-1.5">
              {selectedIds.length > 0 && (
                <button
                  type="button"
                  disabled={isBulkSyncing}
                  onClick={onBulkAddToCrm}
                  className="se-primary rounded-full bg-[#09232d] px-3 py-1 text-[8px] font-semibold text-white disabled:opacity-60"
                >
                  {isBulkSyncing ? "Adding…" : `Add ${selectedIds.length} to CRM`}
                </button>
              )}
              <button
                type="button"
                onClick={exitSelectionMode}
                className="se-control inline-flex h-6 items-center gap-1 rounded-full border border-[#d1d1d1] bg-white px-2.5 text-[8px] font-semibold text-[#09232d] transition hover:bg-[#f3f3f3]"
              >
                <X size={10} />
                Done
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setSelectionMode(true)}
            disabled={signals.length === 0}
            className="se-control inline-flex h-7 items-center gap-1.5 rounded-[10px] border border-[#d1d1d1] bg-[#f8f8f8] px-2.5 text-[9px] font-medium text-[#34373c] transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ListChecks size={13} />
            Select
          </button>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden pr-1.5 [&::-webkit-scrollbar]:w-[3px] [&::-webkit-scrollbar]:h-0 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-gray-200 hover:[&::-webkit-scrollbar-thumb]:bg-gray-300 [&::-webkit-scrollbar-button]:hidden [scrollbar-width:thin] [scrollbar-color:#e5e7eb_transparent]">
        <table className="se-table w-full border-separate border-spacing-y-2">
          <thead className="sticky top-0 z-10 bg-white">
            <tr className="text-[9px] font-semibold text-[#333333]">
              {selectionMode && (
                <th className="w-9 bg-white px-2 py-1 text-left">
                  <input
                    type="checkbox"
                    checked={allSelectableSelected}
                    disabled={selectableSignals.length === 0}
                    aria-label="Select all unsynced signals"
                    onChange={onToggleSelectAll}
                    className="ml-2 size-3.5 cursor-pointer accent-[#09232d] disabled:cursor-not-allowed disabled:opacity-40"
                  />
                </th>
              )}
              <th className="bg-white px-3 py-1 text-left">Signal</th>
              <th className="whitespace-nowrap bg-white px-2 py-1 text-left">Source</th>
              <th className="bg-white px-2 py-1 text-left">Persona</th>
              <th className="bg-white px-2 py-1 text-left">Company</th>
              <th className="whitespace-nowrap bg-white px-2 py-1 text-left">Intent</th>
              <th className="whitespace-nowrap bg-white px-1.5 py-1 text-center">Score</th>
              <th className="whitespace-nowrap bg-white px-2.5 py-1 text-center">Action</th>
            </tr>
          </thead>
          <tbody>
            {paginatedList.map((signal) => (
              <SafeItem key={signal.id} name="signal">{() => (
              <SocialSignalRow
                signal={signal}
                isActive={signal.id === activeSignalId}
                selected={selectedIds.includes(signal.id)}
                selectionMode={selectionMode}
                onToggleSelect={onToggleSelect}
                onSelect={onHoverSignal}
                onRemoveSignal={onRemoveSignal}
                onCreateOutreach={onCreateOutreach}
                onAddToCrm={onAddToCrm}
                onSetReminder={onSetReminder}
              />
              )}</SafeItem>
            ))}
            {showSkeleton && (
              <SocialSignalsTableSkeleton rows={skeletonRows} selectionMode={selectionMode} />
            )}
          </tbody>
        </table>
        {!isLoading && !isScanning && empty && !hasActiveFilters && emptyState && (
          <SocialSignalsEmptyState
            state={emptyState}
            enabledSources={enabledSources}
            onScanNow={onEmptyScanNow}
            onOpenSettings={onEmptyOpenSettings}
          />
        )}
      </div>
      {!isLoading && !isScanning && empty && hasActiveFilters && (
        <div className="px-4 py-6 text-center text-[12px] text-[#616263]">
          <p>No signals match your search or filters.</p>
          <button type="button" onClick={onClearFilter} className="se-control mt-3 rounded-full border px-3 py-2">
            Clear filter
          </button>
        </div>
      )}
      <ProspectPagination page={page} totalItems={totalItems} entityLabel="signals" setPage={onPageChange} />
    </section>
  );
}

function SocialListeningFilters({
  search,
  source,
  signalType,
  intent,
  signalTypeOptions,
  onSearchChange,
  onSourceChange,
  onSignalTypeChange,
  onIntentChange,
  onOpenSettings,
  onRefresh,
  isScanning,
  isScanPending,
}: {
  search: string;
  source: string;
  signalType: string;
  intent: string;
  signalTypeOptions: SelectOption[];
  onSearchChange: (value: string) => void;
  onSourceChange: (value: string) => void;
  onSignalTypeChange: (value: string) => void;
  onIntentChange: (value: string) => void;
  onOpenSettings: () => void;
  onRefresh: () => void;
  isScanning?: boolean;
  isScanPending?: boolean;
}) {
  const refreshBusy = isScanning || isScanPending;
  const socialFilters = useQuery({ queryKey: ["sales-engine", "social-filters"], queryFn: fetchSocialFilters, retry: false });
  const sourceOptions = [
    { value: "all", label: "All Sources" },
    ...(socialFilters.data?.sources?.length
      ? socialFilters.data.sources.map((item) => ({ value: item.value, label: `${item.label || item.value} (${item.count})` }))
      : sourceFilterOptions.filter((item) => item.value !== "all")),
  ];
  const intentOptions = [
    { value: "all", label: "All Intent" },
    ...(socialFilters.data?.buying_stages?.length
      ? socialFilters.data.buying_stages.map((item) => ({ value: item.value, label: `${item.value} (${item.count})` }))
      : intentFilterOptions.filter((item) => item.value !== "all")),
  ];
  return (
    <div className="flex flex-nowrap items-center gap-2 xl:gap-2.5 overflow-x-auto py-1">
      <label className="flex h-9 w-[150px] xl:w-[170px] shrink-0 items-center gap-2 rounded-full bg-white px-3.5 shadow-[0_1px_3px_1px_rgba(0,0,0,0.12),0_1px_2px_rgba(0,0,0,0.18)]">
        <Search size={14} className="shrink-0 text-[#09232d]" />
        <input
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          className="min-w-0 flex-1 bg-transparent text-[10px] text-[#09232d] outline-none placeholder:text-[#616263]"
          placeholder="Search"
        />
      </label>
      <SearchableSelect
        value={source}
        onChange={onSourceChange}
        options={sourceOptions}
        className="se-control h-8 min-w-[96px] shrink-0 rounded-[10px] border border-[#d1d1d1] bg-[#f8f8f8] px-2.5 text-[10px] text-[#34373c]"
      />
      <SearchableSelect
        value={signalType}
        onChange={onSignalTypeChange}
        options={signalTypeOptions}
        className="se-control h-8 min-w-[110px] shrink-0 rounded-[10px] border border-[#d1d1d1] bg-[#f8f8f8] px-2.5 text-[10px] text-[#34373c]"
      />
      <SearchableSelect
        value={intent}
        onChange={onIntentChange}
        options={intentOptions}
        className="se-control h-8 min-w-[90px] shrink-0 rounded-[10px] border border-[#d1d1d1] bg-[#f8f8f8] px-2.5 text-[10px] text-[#34373c]"
      />
      <button
        type="button"
        onClick={onOpenSettings}
        className="se-control flex h-8 shrink-0 items-center gap-1.5 rounded-[10px] border border-[#d1d1d1] bg-[#f8f8f8] px-2.5 text-[10px] text-[#34373c] transition-colors hover:bg-gray-100 cursor-pointer"
      >
        <SlidersHorizontal size={13} />
        Filter
      </button>
      <button
        type="button"
        onClick={onRefresh}
        disabled={refreshBusy}
        className="se-control flex h-8 shrink-0 items-center gap-1.5 rounded-[10px] border border-[#d1d1d1] bg-[#f8f8f8] px-3 text-[10px] font-medium text-[#34373c] transition-colors hover:bg-gray-100 disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed"
      >
        {refreshBusy ? (
          <Loader2 size={13} className="animate-spin text-[#09232d]" />
        ) : (
          <RefreshCw size={13} className="text-[#09232d]" />
        )}
        <span>{refreshBusy ? "Refreshing…" : "Refresh"}</span>
      </button>
      <button
        type="button"
        onClick={onOpenSettings}
        className="se-primary flex h-8 shrink-0 items-center gap-1.5 rounded-[10px] border border-[#d1d1d1] bg-[#09232d] px-3 text-[10px] font-medium text-white transition-colors hover:bg-[#0f3340] cursor-pointer"
      >
        <Sparkles size={13} />
        Listen Settings
      </button>
    </div>
  );
}

function SocialOpportunityDetail({
  signal,
  onCreateOutreach,
  onSetReminder,
  onSyncToCrm,
  isCreatingOutreach,
  isSettingReminder,
  isSyncingToCrm,
  outreachSent,
}: {
  signal: SocialSignal;
  onCreateOutreach: () => void;
  onSetReminder: () => void;
  onSyncToCrm: () => void;
  isCreatingOutreach?: boolean;
  isSettingReminder?: boolean;
  isSyncingToCrm?: boolean;
  outreachSent?: boolean;
}) {
  const isIndividual =
    signal.entityType === "individual" || (signal.company ?? "").toLowerCase() === "individual";
  const [hasCopiedMessage, setHasCopiedMessage] = useState(false);
  const [expandedSignalId, setExpandedSignalId] = useState<number | null>(null);
  const showFullSignal = expandedSignalId === signal.id;
  const recommendedAction = normalizeRecommendedAction(
    signal.recommendedAction ?? {
      title: "Reach out soon",
      detail: "this prospect may be actively looking for solutions.",
    }
  );
  const personalRecommendedAction = signal.personalRecommendedAction
    ? normalizeRecommendedAction(signal.personalRecommendedAction)
    : null;
  const hasDistinctPersonalAction =
    personalRecommendedAction &&
    (personalRecommendedAction.title !== recommendedAction.title ||
      personalRecommendedAction.detail !== recommendedAction.detail);

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(signal.suggestedMessage);
      setHasCopiedMessage(true);
      toast.success("AI suggested message copied to clipboard!");
      window.setTimeout(() => setHasCopiedMessage(false), 2000);
    } catch {
      toast.error("Failed to copy message.");
    }
  };

  const postHref = signal.post_url || null;
  const postedDateLabel =
    formatPostedDate(signal.posted_at) || formatRelativeTime(signal.posted_at) || "Date unknown";
  const icpMatched = matchedIcpFieldLabels(signal.icpFilter);

  return (
    <aside className="se-surface flex h-full min-h-0 flex-col overflow-hidden rounded-[30px] bg-white shadow-[0_8px_12px_6px_rgba(0,0,0,0.15),0_4px_4px_rgba(0,0,0,0.3)]">
      <div className="relative min-h-[175px] shrink-0 bg-[#0b242e] px-7 pb-5 pt-8 text-white">
        <div className="absolute right-7 top-8">
          <ScoreGauge score={signal.score} dark />
        </div>
        <SourceBadge sourceIcon={signal.sourceIcon} />
        <p
          className="mt-3 max-w-[250px] text-[10px] font-normal leading-[13px] text-white"
          title={showFullSignal ? undefined : `Full Signal: ${signal.signal}`}
        >
          {showFullSignal ? signal.signal : (signal.summary || signal.description)}
        </p>
        <div className="mt-2 flex items-center gap-3">
          {postHref ? (
            <a
              href={postHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 text-[10px] italic text-white/90 transition-opacity hover:opacity-100 hover:text-white cursor-pointer"
            >
              <span className="underline underline-offset-2">See source</span>
              <span className="not-italic no-underline">→</span>
            </a>
          ) : (
            <span className="text-[10px] italic text-white/50">Source URL missing</span>
          )}
          {signal.summary && signal.summary !== signal.signal && (
            <button
              type="button"
              onClick={() => setExpandedSignalId(showFullSignal ? null : signal.id)}
              className="text-[10px] italic text-white/70 underline underline-offset-2 transition-opacity hover:opacity-100 hover:text-white cursor-pointer"
            >
              {showFullSignal ? "Show Summary" : "Show Full"}
            </button>
          )}
        </div>
        <p className="mt-2 text-[9px] font-normal text-[#d0d0d0]">
          {signal.source} • {postedDateLabel}
          {isFreshSignal(signal.posted_at) ? " • Fresh" : ""}
        </p>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
        <div className="grid grid-cols-2 border-b border-[#e9e9e9] px-5 py-3 text-[#616263]">
          <div className="flex items-center gap-2 border-r border-[#e9e9e9] pr-4">
            <Image
              src="/avatars/male-avatar.png"
              alt=""
              width={25}
              height={25}
              className="size-[25px] rounded-full object-cover"
            />
            <div>
              {signal.author_profile_url ? (
                <a
                  href={signal.author_profile_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="text-[10px] font-semibold leading-[12px] text-[#09232d] underline underline-offset-2 hover:text-[#087652]"
                >
                  {signal.profile}
                </a>
              ) : (
                <p className="text-[10px] font-semibold leading-[12px]">{signal.profile}</p>
              )}
              <p className="text-[10px] font-normal leading-[12px]">{signal.persona}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 pl-4">
            {isIndividual ? (
              <User size={22} className="shrink-0 text-[#616263]" />
            ) : (
              <CompanyBuildingIcon className="size-[22px] shrink-0 text-[#616263]" />
            )}
            <div>
              <p className="text-[10px] font-semibold leading-[12px]">{signal.company}</p>
              <p className="whitespace-pre-line text-[10px] font-normal leading-[12px]">
                {signal.location || (isIndividual ? "Individual profile" : "Public profile")}
              </p>
            </div>
          </div>
        </div>

        <div className="border-b border-[#e9e9e9] px-5 py-3 text-[#616263]">
          <p className="mb-2 text-[10px] font-semibold leading-[12px]">Why this is an opportunity</p>
          {signal.whyThisMattersToYou && (
            <p className="mb-2 text-[10px] font-medium leading-[13px] text-[#09232d]">
              {signal.whyThisMattersToYou}
            </p>
          )}
          {(signal.benefits && signal.benefits.length > 0 ? signal.benefits : signal.reasons).map((item) => (
            <div key={item} className="flex items-center gap-1.5 py-0.5 text-[10px] font-normal leading-[12px]">
              <CircleCheck size={17} className="shrink-0 text-[#57c946]" />
              {item}
            </div>
          ))}
        </div>

        <div className="border-b border-[#e9e9e9] px-5 py-3 text-[#616263]">
          <p className="mb-3 text-[10px] font-semibold leading-[12px]">Intent & Context</p>
          <div className="grid grid-cols-2 gap-x-6 gap-y-3">
            {(
              [
                ["Signal Type", primarySignalTypeLabel(signal)],
                ["Buying Stage", signal.buyingStage],
                ["Problem", signal.problem],
                ["Urgency", signal.urgency],
                signal.territory ? ["Territory", signal.territory] : null,
              ] as Array<[string, string] | null>
            )
              .filter((row): row is [string, string] => row !== null)
              .map(([label, value]) => (
                <div key={label}>
                  <p className="text-[10px] font-normal leading-[12px]">{label}</p>
                  <p className="text-[10px] font-semibold leading-[12px]">{value}</p>
                </div>
              ))}
          </div>
        </div>

        {icpMatched.length > 0 && (
          <div className="border-b border-[#e9e9e9] px-5 py-3 text-[#616263]">
            <p className="mb-1.5 text-[10px] font-semibold leading-[12px]">ICP filter</p>
            <p className="text-[10px] leading-[13px]">
              Matched: {icpMatched.join(", ")}
            </p>
          </div>
        )}

        {signal.namedPeople && signal.namedPeople.length > 0 && (
          <div className="border-b border-[#e9e9e9] px-5 py-3 text-[#616263]">
            <p className="mb-2 text-[10px] font-semibold leading-[12px]">Named in this signal</p>
            <div className="flex flex-wrap gap-1.5">
              {signal.namedPeople.map((person) => (
                <span
                  key={person}
                  className="inline-flex items-center gap-1 rounded-[6px] border border-[#e2e2e2] bg-white px-2 py-0.5 text-[9px] font-semibold text-[#09232d]"
                >
                  {person}
                </span>
              ))}
            </div>
          </div>
        )}

        {signal.enrichment && (
          <div className="border-b border-[#e9e9e9] px-5 py-3 text-[#616263]">
            <p className="mb-1.5 text-[10px] font-semibold leading-[12px]">Contact Enrichment</p>
            {signal.enrichment.status === "not_attempted" ? (
              <p className="inline-flex items-center gap-1.5 text-[10px] font-medium text-[#616263]">
                <Loader2 size={12} className="animate-spin" />
                Looking up contacts…
              </p>
            ) : signal.enrichment.status === "attempted_found" ? (
              <p className="inline-flex items-center gap-1.5 text-[10px] font-medium text-[#087652]">
                <CircleCheck size={14} className="shrink-0 text-[#57c946]" />
                Contact found
              </p>
            ) : (
              <p className="text-[10px] font-medium text-[#616263]">
                We checked our contact database and couldn&apos;t verify a person at this company yet.
              </p>
            )}
            {signal.enrichment.contacts && signal.enrichment.contacts.length > 0 && (
              <div className="mt-2 space-y-1.5">
                {signal.enrichment.contacts.map((contact, index) => {
                  const found = contact.foundEmail || contact.foundPhone;
                  return (
                    <div
                      key={`${contact.personName ?? "contact"}-${index}`}
                      className="flex items-start justify-between gap-2 rounded-[8px] border border-[#eee] bg-[#fafafa] px-2 py-1.5"
                    >
                      <div className="min-w-0">
                        <p className="text-[9px] font-semibold text-[#09232d]">
                          {contact.personName || "Role-based search"}
                        </p>
                        <p className="text-[8px] text-[#616263]">
                          {found
                            ? [contact.foundEmail ? "email" : null, contact.foundPhone ? "phone" : null]
                                .filter(Boolean)
                                .join(", ")
                            : "not found"}
                          {contact.provider ? `, ${contact.provider}` : ""}
                          {contact.tier ? `, ${contact.tier}` : ""}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-1.5 py-0.5 text-[7px] font-semibold ${
                          found ? "bg-[#16b37d]/10 text-[#087652]" : "bg-[#f3f3f3] text-[#616263]"
                        }`}
                      >
                        {found ? "Found" : "Not found"}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {(signal.industry || (signal.keyTopics && signal.keyTopics.length > 0)) && (
          <div className="border-b border-[#e9e9e9] px-5 py-3 text-[#616263]">
            <p className="mb-2 text-[10px] font-semibold leading-[12px]">Prospect Intelligence</p>
            {signal.industry && (
              <p className="mb-2 text-[10px] leading-[13px]">
                <span className="font-semibold">Industry:</span> {signal.industry}
              </p>
            )}
            {signal.keyTopics && signal.keyTopics.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {signal.keyTopics.map((topic) => (
                  <span
                    key={topic}
                    className="inline-flex rounded-full bg-[#f1f3f4] px-2.5 py-0.5 text-[9px] font-medium text-[#494c4e]"
                  >
                    #{topic}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {signal.competitors && signal.competitors.length > 0 && (
          <div className="border-b border-[#e9e9e9] px-5 py-3 text-[#616263]">
            <p className="mb-1.5 text-[10px] font-semibold leading-[12px]">Mentioned Tools & Vendors</p>
            <div className="flex flex-wrap gap-1.5">
              {signal.competitors.map((comp) => (
                <span
                  key={comp}
                  className="inline-flex items-center gap-1 rounded-[6px] border border-[#e2e2e2] bg-white px-2 py-0.5 text-[9px] font-semibold text-[#09232d]"
                >
                  {comp}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-[5px] px-2 py-2">
          {hasDistinctPersonalAction && personalRecommendedAction && (
            <div className="rounded-[10px] border border-[#cdeee0] bg-[#f0fdf7] px-3.5 py-2 text-[#616263] shadow-[inset_0_1px_4px_rgba(12,12,13,0.05)]">
              <p className="text-[10px] font-bold leading-[12px] text-[#09232d]">Your Next Step</p>
              {personalRecommendedAction.title && (
                <p className="mt-1 text-[9px] font-semibold leading-[12px]">{personalRecommendedAction.title}</p>
              )}
              {personalRecommendedAction.detail && (
                <p className="mt-0.5 text-[9px] leading-[12px]">{personalRecommendedAction.detail}</p>
              )}
            </div>
          )}
          <div className="rounded-[10px] border border-[#e8e5e5] bg-[#f7f6f6] px-3.5 py-2 text-[#616263] shadow-[inset_0_1px_4px_rgba(12,12,13,0.05)]">
            <p className="text-[10px] font-bold leading-[12px]">Recommended Action</p>
            {recommendedAction.title && (
              <p className="mt-1 text-[9px] font-semibold leading-[12px]">{recommendedAction.title}</p>
            )}
            {recommendedAction.detail && (
              <p className="mt-0.5 text-[9px] leading-[12px]">{recommendedAction.detail}</p>
            )}
            {!recommendedAction.title && !recommendedAction.detail && (
              <p className="mt-1 text-[9px] leading-[12px]">
                Reach out within 24 hours. This prospect may be actively looking for solutions.
              </p>
            )}
          </div>
          <div className="rounded-[10px] border border-[#e8e5e5] bg-white px-3.5 py-2 text-[#616263] shadow-[inset_0_1px_4px_rgba(12,12,13,0.05)]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-bold leading-[12px]">AI Suggested Message</p>
              <button
                type="button"
                aria-label="Copy AI suggested message"
                onClick={handleCopyMessage}
                className="grid size-5 place-items-center rounded-[4px] text-[#9d9d9d] transition-colors hover:bg-gray-100 hover:text-[#09232d] cursor-pointer"
              >
                {hasCopiedMessage ? (
                  <Check size={13} className="text-[#16b37d]" />
                ) : (
                  <Copy size={13} />
                )}
              </button>
            </div>
            <p className="mt-1 whitespace-pre-line text-[9px] leading-[12px]">{signal.suggestedMessage}</p>
          </div>
          {outreachSent && (
            <p className="rounded-[10px] border border-[#cdeee0] bg-[#f0fdf7] px-3.5 py-2 text-[9px] font-semibold text-[#087652]">
              ✓ Sent
            </p>
          )}
          {signal.followUpStrategy && (
            <div className="rounded-[10px] border border-[#e8e5e5] bg-[#fcfcfc] px-3.5 py-2 text-[#616263] shadow-[inset_0_1px_4px_rgba(12,12,13,0.05)]">
              <p className="text-[10px] font-bold leading-[12px]">Follow up Strategy</p>
              <p className="mt-1 text-[9px] leading-[12px]">{signal.followUpStrategy}</p>
            </div>
          )}
        </div>
      </div>

      <div className="mt-auto shrink-0 flex items-center gap-[17px] border-t border-[#e9e9e9] bg-[#f7f7f7] px-6 py-4">
        <button
          type="button"
          disabled={isCreatingOutreach}
          onClick={onCreateOutreach}
          className="se-primary h-8 rounded-[10px] border border-[#d1d1d1] bg-[#09232d] px-3 text-[10px] font-medium text-white transition hover:bg-[#0f3340] cursor-pointer disabled:opacity-60"
        >
          {isCreatingOutreach ? "Creating…" : "Create Outreach"}
        </button>
        <button
          type="button"
          disabled={isSettingReminder}
          onClick={onSetReminder}
          className="se-control h-8 rounded-[10px] border border-[#d1d1d1] bg-[#f8f8f8] px-3 text-[10px] text-[#34373c] transition hover:bg-gray-100 cursor-pointer disabled:opacity-60"
        >
          {isSettingReminder ? "Saving…" : "Set Reminder"}
        </button>
        {signal.native_crm_saved ? (
          <div className="inline-flex h-8 items-center gap-1.5 rounded-[10px] border border-[#cdeee0] bg-[#f0fdf7] px-3 text-[10px] font-semibold text-[#087652]">
            <CircleCheck size={14} />
            <span>
              In CRM
              {signal.f23_lead_id ? ` (#${signal.f23_lead_id})` : ""}
            </span>
          </div>
        ) : (
          <button
            type="button"
            disabled={isSyncingToCrm}
            onClick={onSyncToCrm}
            className="se-control h-8 rounded-[10px] border border-[#d1d1d1] bg-[#f8f8f8] px-3 text-[10px] text-[#34373c] transition hover:bg-gray-100 cursor-pointer disabled:opacity-60"
          >
            {isSyncingToCrm ? "Adding…" : "Add to CRM"}
          </button>
        )}
      </div>
    </aside>
  );
}

function ListeningSettingsModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const { data: settings, isLoading } = useSocialListeningSettings(isOpen);
  const updateSettings = useUpdateSocialListeningSettings();
  const triggerRun = useTriggerSocialListeningRun();

  const [enabledSources, setEnabledSources] = useState<string[]>([]);
  const [metaPageIdsText, setMetaPageIdsText] = useState("");
  const [cadenceDays, setCadenceDays] = useState<14 | 30>(14);
  const [minScore, setMinScore] = useState(70);
  const [freshnessWindowDays, setFreshnessWindowDays] = useState<FreshnessWindowDays>(30);
  const [intentFilters, setIntentFilters] = useState<string[]>([]);
  const [crmDestination, setCrmDestination] = useState<SocialListeningSettings["crm_destination"]>("qualified_pipeline");
  const [outreachChannel, setOutreachChannel] = useState<SocialListeningSettings["outreach_channel_default"]>("email");

  useEffect(() => {
    if (!settings) return;
    // Hydrate editable form fields from the latest settings query payload.
    /* eslint-disable react-hooks/set-state-in-effect -- sync form draft from server settings */
    setEnabledSources(settings.enabled_sources ?? []);
    setMetaPageIdsText((settings.meta_page_ids ?? []).join("\n"));
    setCadenceDays(settings.cadence_days ?? 14);
    setMinScore(settings.min_score ?? 70);
    setFreshnessWindowDays(Math.min(settings.freshness_window_days ?? 30, 30) as FreshnessWindowDays);
    setIntentFilters(settings.intent_filters ?? []);
    setCrmDestination(settings.crm_destination ?? "qualified_pipeline");
    setOutreachChannel(settings.outreach_channel_default ?? "email");
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [settings]);

  const handleSave = async () => {
    try {
      const metaPageIds = metaPageIdsText
        .split(/[\n,]+/)
        .map((item) => item.trim().replace(/^@/, ""))
        .filter(Boolean);

      await updateSettings.mutateAsync({
        enabled_sources: enabledSources,
        meta_page_ids: metaPageIds,
        cadence_days: cadenceDays,
        min_score: minScore,
        freshness_window_days: freshnessWindowDays,
        intent_filters: intentFilters,
        crm_destination: crmDestination,
        outreach_channel_default: outreachChannel,
      });
      await triggerRun.mutateAsync(true);
      toast.success("Listening settings saved. A refresh run has been queued.");
      onClose();
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Could not save listening settings."));
    }
  };

  const toggleSource = (key: string) => {
    setEnabledSources((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
    );
  };

  const toggleIntent = (key: string) => {
    setIntentFilters((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
    );
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 18 }}
            transition={{ type: "spring", duration: 0.32 }}
            className="relative z-10 flex max-h-[88vh] w-full max-w-[560px] flex-col overflow-hidden rounded-[28px] border border-white/10 bg-[#0b242e] text-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-white/10 px-6 py-5">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-white/40">
                  Social Listening
                </p>
                <h3 className="mt-1 text-[18px] font-semibold">Listen Settings</h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="grid size-9 place-items-center rounded-full bg-white/5 text-white/70 transition hover:bg-white/10 hover:text-white"
                aria-label="Close listen settings"
              >
                <X size={18} />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
              {isLoading ? (
                <div className="flex items-center justify-center py-10 text-[13px] text-white/60">
                  <Loader2 size={18} className="mr-2 animate-spin" />
                  Loading settings…
                </div>
              ) : (
                <>
              <section className="rounded-[18px] border border-white/10 bg-white/[0.04] p-4">
                <p className="text-[13px] font-semibold">Sources monitored</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {SOURCE_SETTING_OPTIONS.filter(
                    (sourceOption) =>
                      settings?.source_availability?.find((item) => item.key === sourceOption.key)?.offered !== false
                  ).map((sourceOption) => {
                    const availability = settings?.source_availability?.find((item) => item.key === sourceOption.key);
                    const temporarilyDown =
                      enabledSources.includes(sourceOption.key) && availability?.available === false;
                    return (
                      <label
                        key={sourceOption.key}
                        className="flex items-center gap-2 rounded-[12px] bg-white/[0.05] px-3 py-2 text-[12px] text-white/75"
                      >
                        <input
                          type="checkbox"
                          checked={enabledSources.includes(sourceOption.key)}
                          onChange={() => toggleSource(sourceOption.key)}
                          className="accent-[#8dec66]"
                        />
                        <span className="min-w-0 flex-1">{sourceOption.label}</span>
                        {temporarilyDown && (
                          <span
                            className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-white/55"
                            title="We'll keep scanning your other sources and pick this one up again automatically."
                          >
                            Temporarily unavailable
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
                {enabledSources.includes("meta_graph_pages") && (
                  <div className="mt-4">
                    <label
                      htmlFor="meta-page-ids"
                      className="text-[12px] font-medium text-white/80"
                    >
                      Meta Pages to monitor
                    </label>
                    <p className="mt-1 text-[11px] leading-[15px] text-white/45">
                      Page name, @username or ID — one per line. We&apos;ll watch these pages for new posts.
                    </p>
                    <textarea
                      id="meta-page-ids"
                      value={metaPageIdsText}
                      onChange={(event) => setMetaPageIdsText(event.target.value)}
                      rows={4}
                      placeholder={"AcmeCorp\n123456789\ncompetitor-page"}
                      className="mt-2 w-full resize-y rounded-[12px] border border-white/10 bg-white/[0.05] px-3 py-2 text-[12px] text-white/85 outline-none placeholder:text-white/30 focus:border-[#8dec66]/40"
                    />
                  </div>
                )}
              </section>

              <section className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-[18px] border border-white/10 bg-white/[0.04] p-4">
                  <p className="text-[13px] font-semibold">Refresh cadence</p>
                  <div className="mt-3 space-y-2 text-[12px] text-white/70">
                    {[
                      { label: "Every 14 days", value: 14 as const },
                      { label: "Every 30 days", value: 30 as const },
                    ].map((cadence) => (
                      <label key={cadence.value} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="social-listening-cadence"
                          checked={cadenceDays === cadence.value}
                          onChange={() => setCadenceDays(cadence.value)}
                          className="accent-[#8dec66]"
                        />
                        {cadence.label}
                      </label>
                    ))}
                  </div>
                </div>

                <div className="rounded-[18px] border border-white/10 bg-white/[0.04] p-4">
                  <p className="text-[13px] font-semibold">Opportunity threshold</p>
                  <div className="mt-4">
                    <input
                      type="range"
                      min="40"
                      max="90"
                      value={minScore}
                      onChange={(event) => setMinScore(Number(event.target.value))}
                      className="w-full accent-[#8dec66]"
                    />
                    <div className="mt-2 flex justify-between text-[11px] text-white/45">
                      <span>Broad</span>
                      <span>{minScore}% score</span>
                      <span>Strict</span>
                    </div>
                  </div>
                </div>
              </section>

              <section className="rounded-[18px] border border-white/10 bg-white/[0.04] p-4">
                <p className="text-[13px] font-semibold">Freshness window</p>
                <p className="mt-1 text-[11px] leading-[15px] text-white/45">
                  Only keep opportunities dated within this window. Searches also prefer recent posts.
                </p>
                <div className="mt-3 flex flex-wrap gap-2 text-[12px] text-white/70">
                  {[
                    { label: "Last 7 days", value: 7 as const },
                    { label: "Last 14 days", value: 14 as const },
                    { label: "Last 30 days", value: 30 as const },
                  ].map((option) => (
                    <label
                      key={option.value}
                      className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-3 py-2"
                    >
                      <input
                        type="radio"
                        name="social-listening-freshness"
                        checked={freshnessWindowDays === option.value}
                        onChange={() => setFreshnessWindowDays(option.value)}
                        className="accent-[#8dec66]"
                      />
                      {option.label}
                    </label>
                  ))}
                </div>
              </section>

              <section className="rounded-[18px] border border-white/10 bg-white/[0.04] p-4">
                <p className="text-[13px] font-semibold">Intent signals</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {INTENT_SETTING_OPTIONS.map((intentOption) => (
                    <label
                      key={intentOption.key}
                      className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.05] px-3 py-2 text-[12px] text-white/75"
                    >
                      <input
                        type="checkbox"
                        checked={intentFilters.includes(intentOption.key)}
                        onChange={() => toggleIntent(intentOption.key)}
                        className="accent-[#8dec66]"
                      />
                      {intentOption.label}
                    </label>
                  ))}
                </div>
              </section>

              <section className="rounded-[18px] border border-white/10 bg-white/[0.04] p-4">
                <p className="text-[13px] font-semibold">Routing rules</p>
                <div className="mt-3 grid gap-3 text-[12px] text-white/70 sm:grid-cols-2">
                  <label>
                    CRM destination
                    <SearchableSelect
                      value={crmDestination}
                      onChange={(next) =>
                        setCrmDestination(next as SocialListeningSettings["crm_destination"])
                      }
                      options={[
                        { value: "qualified_pipeline", label: "Qualified leads pipeline" },
                        { value: "human_review", label: "Human review queue" },
                      ]}
                      variant="enterprise"
                      className="mt-1 h-10 w-full rounded-[10px] border border-white/10 bg-[#14343e] px-3 text-white outline-none"
                    />
                  </label>
                  <label>
                    Outreach channel
                    <SearchableSelect
                      value={outreachChannel}
                      onChange={(next) =>
                        setOutreachChannel(
                          next as SocialListeningSettings["outreach_channel_default"]
                        )
                      }
                      options={[
                        { value: "email", label: "Email first" },
                        { value: "human_follow_up", label: "Human follow up" },
                      ]}
                      variant="enterprise"
                      className="mt-1 h-10 w-full rounded-[10px] border border-white/10 bg-[#14343e] px-3 text-white outline-none"
                    />
                  </label>
                </div>
              </section>
                </>
              )}
            </div>

            <div className="flex gap-3 border-t border-white/10 px-6 py-4">
              <button
                type="button"
                onClick={onClose}
                className="h-11 flex-1 rounded-[14px] bg-white/5 text-[13px] font-semibold text-white transition hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={updateSettings.isPending || triggerRun.isPending}
                onClick={handleSave}
                className="se-primary h-11 flex-1 rounded-[14px] bg-[#8dec66] text-[13px] font-semibold text-[#09232d] transition hover:bg-[#9bff73] disabled:opacity-60"
              >
                {updateSettings.isPending ? "Saving…" : "Save Settings"}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function SocialListeningTab({
  onOpenIcpBuilder,
  onOpenOutreachSettings,
}: {
  onOpenIcpBuilder: (opts?: { tightenProfileId?: string }) => void;
  onOpenOutreachSettings?: () => void;
}) {
  const { data: activeProfile } = useActiveIcpProfile();
  const { data: listenSettings } = useSocialListeningSettings();
  const { data: discreteSignalTypes = [] } = useSignalTypes();
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [source, setSource] = useState("all");
  const [signalType, setSignalType] = useState("all");
  const [intent, setIntent] = useState("all");
  const [page, setPage] = useState(1);
  const [activeSignalId, setActiveSignalId] = useState<number | null>(null);
  const [selectedSignalIds, setSelectedSignalIds] = useState<number[]>([]);
  const [isBulkSyncing, setIsBulkSyncing] = useState(false);
  // Settings → Business rules links here with ?settings=listening.
  const listeningParams = useSearchParams();
  const [isSettingsOpen, setIsSettingsOpen] = useState(listeningParams.get("settings") === "listening");
  const [pollEnrichment, setPollEnrichment] = useState(false);
  const queryClient = useQueryClient();
  const perPage = 50;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const handleSourceChange = (value: string) => {
    setSource(value);
    setPage(1);
    setSelectedSignalIds([]);
  };

  const handleSignalTypeChange = (value: string) => {
    setSignalType(value);
    setPage(1);
    setSelectedSignalIds([]);
  };

  const handleIntentChange = (value: string) => {
    setIntent(value);
    setPage(1);
    setSelectedSignalIds([]);
  };

  const { metrics, metricsLoading, latestRun, isScanning, bootstrap } =
    useSocialListeningBootstrap();
  const triggerRun = useTriggerSocialListeningRun();
  const {
    data: signalsResult,
    isLoading: signalsLoading,
    error: signalsError,
  } = useSocialListeningSignals(
    {
      page: 1,
      per_page: perPage,
      search: debouncedSearch,
      source,
      signal_type: signalType,
      buying_stage: intent,
    },
    { fetchAll: true, refetchInterval: isScanning || pollEnrichment ? 5000 : false }
  );

  const createOutreach = useCreateSignalOutreach();
  const setReminder = useSetSignalReminder();
  const syncToCrm = useSyncSignalToCrm();
  const dismissSignalMutation = useDismissSignal();
  const { pipelines, isLoading: pipelinesLoading, isError: pipelinesError, refetch: retryPipelines } = useSalesEngineCrmPipelines();
  const [outreachPreview, setOutreachPreview] = useState<OutreachPreviewState | null>(null);
  const [sentOutreachSignalIds, setSentOutreachSignalIds] = useState<Set<number>>(new Set());
  const [pendingOutreachSignal, setPendingOutreachSignal] = useState<SocialSignal | null>(null);
  const [pendingReminderSignal, setPendingReminderSignal] = useState<SocialSignal | null>(null);
  const [pendingCrmSignal, setPendingCrmSignal] = useState<SocialSignal | null>(null);
  const [reminderAtLabel, setReminderAtLabel] = useState("in 24 hours");

  const signals = useMemo(() => signalsResult?.items ?? [], [signalsResult?.items]);

  useEffect(() => {
    const pending = signals.some(
      (signal) => (signal.enrichment?.status ?? "not_attempted") === "not_attempted"
    );
    const finishedAt = latestRun?.finished_at ? new Date(latestRun.finished_at).getTime() : 0;
    const runJustFinished =
      latestRun?.status === "completed" && finishedAt > 0 && Date.now() - finishedAt < 120_000;
    setPollEnrichment(pending && (isScanning || runJustFinished));
  }, [signals, isScanning, latestRun]);

  const signalTypeOptions = useMemo<SelectOption[]>(() => {
    const discrete = discreteSignalTypes.map((type) => ({
      value: type.key,
      label: type.label,
    }));
    if (discrete.length === 0) return legacySignalTypeFilterOptions;
    // Most signals come from the general opportunity search and carry no
    // discrete type key, so their labels must stay filterable alongside packs.
    const discreteLabels = new Set(discrete.map((option) => option.label.toLowerCase()));
    const general = legacySignalTypeFilterOptions.filter(
      (option) => option.value !== "all" && !discreteLabels.has(option.label.toLowerCase())
    );
    return [{ value: "all", label: "All Signal Type" }, ...general, ...discrete];
  }, [discreteSignalTypes]);

  const visibleSelectedIds = useMemo(
    () =>
      selectedSignalIds.filter((id) =>
        signals.some((signal) => signal.id === id && !signal.native_crm_saved)
      ),
    [selectedSignalIds, signals]
  );

  const effectiveActiveSignalId = useMemo(() => {
    if (signals.length === 0) return null;
    if (activeSignalId != null && signals.some((signal) => signal.id === activeSignalId)) {
      return activeSignalId;
    }
    return null;
  }, [signals, activeSignalId]);

  const activeSignal =
    signals.find((signal) => signal.id === effectiveActiveSignalId) ?? signals[0];

  const openReminderConfirm = (signal: SocialSignal) => {
    const when = new Date(Date.now() + 24 * 60 * 60 * 1000);
    setReminderAtLabel(
      when.toLocaleString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    );
    setPendingReminderSignal(signal);
  };

  const hasActiveFilters =
    debouncedSearch.length > 0 ||
    source !== "all" ||
    signalType !== "all" ||
    intent !== "all";

  const emptyState = getSocialListeningEmptyState(
    latestRun,
    metrics?.last_run_at,
    isScanning,
    hasActiveFilters,
    {
      signalTypeLabel:
        signalType !== "all"
          ? signalTypeOptions.find((option) => option.value === signalType)?.label ?? signalType
          : null,
      freshnessWindowDays: listenSettings?.freshness_window_days ?? 30,
    }
  );

  const icpContext = useMemo(
    () => ({
      industries: activeProfile?.config.industries,
      territories: activeProfile?.config.territories,
      name: activeProfile?.name,
    }),
    [activeProfile]
  );

  const scanPanel = isScanning ? (
    <SocialScanPanel
      stages={latestRun?.stages}
      signalsFound={Math.max(latestRun?.signals_created ?? 0, signals.length)}
      enabledSources={listenSettings?.enabled_sources ?? []}
      startedAt={latestRun?.started_at}
      icpContext={icpContext}
    />
  ) : null;

  const handleRefresh = () => {
    triggerRun.mutate(true, {
      onSuccess: () => toast.success("Social listening refresh queued."),
      onError: (error) =>
        toast.error(getApiErrorMessage(error, "Could not refresh social listening data.")),
    });
  };

  const executeCreateOutreach = (signal: SocialSignal) => {
    createOutreach.mutate(
      { id: signal.id },
      {
        onSuccess: (result) => {
          const contextName = signal.profile || signal.company || "Social prospect";
          const normalized = normalizeOutreachSubjectBody(result.body, result.subject);
          setOutreachPreview({
            activityId: result.activity_id ?? null,
            channel: result.channel === "whatsapp" ? "whatsapp" : "email",
            subject: normalized.subject,
            body: normalized.body,
            toEmail: result.to_email ?? "",
            contextLabel: `Re: ${contextName}`,
            signalId: signal.id,
          });
          setPendingOutreachSignal(null);
          toast.success("Outreach drafted and ready for review before sending.");
        },
        onError: (error) =>
          toast.error(getApiErrorMessage(error, "Could not create outreach draft.")),
      }
    );
  };

  const executeSetReminder = (signal: SocialSignal, remindAt?: string) => {
    const actionNote = normalizeRecommendedAction(signal.recommendedAction);
    setReminder.mutate(
      {
        id: signal.id,
        note: [actionNote.title, actionNote.detail].filter(Boolean).join(". ") || undefined,
        remind_at: remindAt,
      },
      {
        onSuccess: () => {
          setPendingReminderSignal(null);
          toast.success("Reminder scheduled.");
        },
        onError: (error) =>
          toast.error(getApiErrorMessage(error, "Could not set reminder.")),
      }
    );
  };

  const executeSyncToCrm = (signal: SocialSignal, pipelineId?: string) => {
    if (signal.native_crm_saved) {
      toast.message(`"${signal.profile || signal.company}" is already in CRM.`);
      setPendingCrmSignal(null);
      return;
    }
    syncToCrm.mutate(
      { id: signal.id, pipeline_id: pipelineId },
      {
        onSuccess: () => {
          toast.success(`Added "${signal.profile || signal.company}" to CRM.`);
          setSelectedSignalIds((current) => current.filter((id) => id !== signal.id));
          setPendingCrmSignal(null);
        },
        onError: (error) =>
          toast.error(getApiErrorMessage(error, "Could not sync signal to CRM.")),
      }
    );
  };

  const reminderNoteForPending = pendingReminderSignal
    ? (() => {
        const actionNote = normalizeRecommendedAction(pendingReminderSignal.recommendedAction);
        return [actionNote.title, actionNote.detail].filter(Boolean).join(". ");
      })()
    : "";

  const handleToggleSelect = (signal: SocialSignal) => {
    if (signal.native_crm_saved) return;
    setSelectedSignalIds((current) =>
      current.includes(signal.id)
        ? current.filter((id) => id !== signal.id)
        : [...current, signal.id]
    );
  };

  const handleToggleSelectAll = () => {
    const selectable = signals.filter((signal) => !signal.native_crm_saved).map((signal) => signal.id);
    const allSelected =
      selectable.length > 0 && selectable.every((id) => visibleSelectedIds.includes(id));
    setSelectedSignalIds(allSelected ? [] : selectable);
  };

  const [bulkCrmConfirmOpen, setBulkCrmConfirmOpen] = useState(false);

  const handleBulkAddToCrm = async (pipelineId: string) => {
    const pending = signals.filter(
      (signal) => visibleSelectedIds.includes(signal.id) && !signal.native_crm_saved
    );
    if (pending.length === 0) return;

    setIsBulkSyncing(true);
    try {
      const result = await syncSocialSignalsBatch(pending.map((signal) => signal.id), pipelineId);
      const successCount = result.synced.length;
      const errorCount = result.errors.length;
      if (errorCount === 0) {
        const added = new Set(pending.map((signal) => signal.id));
        setSelectedSignalIds((current) => current.filter((id) => !added.has(id)));
      }
      void queryClient.invalidateQueries({ queryKey: ["sales-engine", "social-listening"] });
      void queryClient.invalidateQueries({ queryKey: ["crm"] });
      if (successCount > 0) {
        toast.success(
          `Added ${successCount} poster${successCount === 1 ? "" : "s"} to CRM.`
        );
      }
      if (errorCount > 0) {
        toast.error(`Could not sync ${errorCount} signal${errorCount === 1 ? "" : "s"}.`);
      }
      setBulkCrmConfirmOpen(false);
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Could not sync signals to CRM."));
    } finally {
      setIsBulkSyncing(false);
    }
  };

  const handleRemoveSignal = (id: number) => {
    dismissSignalMutation.mutate(id, {
      onSuccess: () => {
        toast.success("Signal removed.");
        if (activeSignalId === id) {
          setActiveSignalId(null);
        }
      },
      onError: (error) =>
        toast.error(getApiErrorMessage(error, "Could not remove signal.")),
    });
  };

  const statCards: SocialStatCard[] = [
    {
      title: "Signals Detected",
      value: (metrics?.signals_detected ?? 0).toLocaleString(),
      percent: formatChange(metrics?.signals_detected_change_percent ?? metrics?.percent_change),
      unit: "Signals",
      active: true,
    },
    {
      title: "High Opportunities",
      value: (metrics?.high_opportunities ?? 0).toLocaleString(),
      percent: formatChange(metrics?.high_opportunities_change_percent),
      unit: "Opportunities",
    },
    {
      title: "Added to CRM",
      value: (metrics?.added_to_crm ?? 0).toLocaleString(),
      percent: formatChange(metrics?.added_to_crm_change_percent),
      unit: "Opportunities",
    },
  ];

  if (!activeProfile) {
    return (
      <div className="se-surface flex min-h-[645px] flex-col items-center justify-center rounded-[30px] bg-white px-8 py-16 text-center shadow-[0_8px_12px_6px_rgba(0,0,0,0.15),0_4px_4px_rgba(0,0,0,0.3)]">
        <p className="max-w-md text-[14px] font-medium text-[#616263]">
          Activate an ICP profile to start social listening against your target market.
        </p>
        <button
          type="button"
          onClick={() => onOpenIcpBuilder()}
          className="se-primary mt-5 h-11 rounded-[14px] bg-[#09232d] px-5 text-sm font-medium text-white transition-colors hover:bg-[#0c2e3b]"
        >
          Open ICP Builder
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)_406px] items-stretch gap-[25px] max-xl:grid-cols-1 xl:h-[700px]">
        <div className="flex h-full min-h-0 flex-col gap-[17px]">
          <div className="shrink-0 grid grid-cols-3 items-start gap-[25px] max-lg:grid-cols-2 max-sm:grid-cols-1">
            {statCards.map((card) => (
              <MetricCard
                key={card.title}
                title={card.title}
                value={metricsLoading && !isScanning ? "—" : card.value}
                percent={metricsLoading && !isScanning ? "—" : card.percent}
                active={card.active}
                unit={card.unit}
                isScanning={isScanning && card.active}
              />
            ))}
          </div>
          <ReminderList />
          <div className="shrink-0">
            <SocialListeningFilters
              search={search}
              source={source}
              signalType={signalType}
              intent={intent}
              signalTypeOptions={signalTypeOptions}
              onSearchChange={(value) => { setSearch(value); setPage(1); }}
              onSourceChange={handleSourceChange}
              onSignalTypeChange={handleSignalTypeChange}
              onIntentChange={handleIntentChange}
              onOpenSettings={() => setIsSettingsOpen(true)}
              onRefresh={handleRefresh}
              isScanning={isScanning}
              isScanPending={triggerRun.isPending || bootstrap.isPending}
            />
          </div>
          {signalsError && isMissingActiveIcp(signalsError) ? (
            <div className="se-surface flex flex-1 items-center justify-center rounded-[30px] bg-white p-8 text-[13px] text-[#616263]">
              Select an active ICP profile first. Open ICP Builder to create or activate one.
            </div>
          ) : (
            <SafeSection name="signals" label="your signals" className="flex-1">
            <SocialSignalsTable
              signals={signals}
              activeSignalId={effectiveActiveSignalId}
              selectedIds={visibleSelectedIds}
              onToggleSelect={handleToggleSelect}
              onToggleSelectAll={handleToggleSelectAll}
              onClearSelection={() => setSelectedSignalIds([])}
              onBulkAddToCrm={() => setBulkCrmConfirmOpen(true)}
              isBulkSyncing={isBulkSyncing}
              onHoverSignal={(signal) => setActiveSignalId(signal.id)}
              onRemoveSignal={handleRemoveSignal}
              onCreateOutreach={setPendingOutreachSignal}
              onAddToCrm={setPendingCrmSignal}
              onSetReminder={openReminderConfirm}
              page={page}
              hasActiveFilters={hasActiveFilters || search.trim().length > 0}
              onClearFilter={() => {
                setSearch("");
                setDebouncedSearch("");
                setSource("all");
                setSignalType("all");
                setIntent("all");
                setPage(1);
              }}
              onPageChange={setPage}
              isLoading={signalsLoading}
              isScanning={isScanning}
              emptyState={emptyState}
              onEmptyScanNow={handleRefresh}
              onEmptyOpenSettings={() => setIsSettingsOpen(true)}
              enabledSources={listenSettings?.enabled_sources}
              scanPanel={scanPanel}
              lastRunSummary={<ScanRunSummaryPanel run={latestRun} />}
            />
            </SafeSection>
          )}
        </div>
        {activeSignal ? (
          <SafeSection key={activeSignal.id} name="signal-detail" label="signal details">
          <SocialOpportunityDetail
            signal={activeSignal}
            isCreatingOutreach={createOutreach.isPending && pendingOutreachSignal?.id === activeSignal.id}
            isSettingReminder={setReminder.isPending && pendingReminderSignal?.id === activeSignal.id}
            isSyncingToCrm={syncToCrm.isPending && pendingCrmSignal?.id === activeSignal.id}
            onCreateOutreach={() => setPendingOutreachSignal(activeSignal)}
            onSetReminder={() => openReminderConfirm(activeSignal)}
            onSyncToCrm={() => setPendingCrmSignal(activeSignal)}
            outreachSent={sentOutreachSignalIds.has(activeSignal.id)}
          />
          </SafeSection>
        ) : isScanning ? (
          <SocialOpportunityDetailSkeleton />
        ) : (
          <SocialOpportunityEmptyState />
        )}
      </div>
      <ListeningSettingsModal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
      <AddToCrmPipelineModal
        isOpen={bulkCrmConfirmOpen}
        onClose={() => { if (!isBulkSyncing) setBulkCrmConfirmOpen(false); }}
        prospectName={`${visibleSelectedIds.length} selected prospects`}
        pipelines={pipelines}
        isLoading={pipelinesLoading} isError={pipelinesError} onRetry={() => { void retryPipelines(); }}
        isConfirming={isBulkSyncing}
        onConfirm={(id) => { void handleBulkAddToCrm(id); }}
      />
      <CreateOutreachConfirmModal
        key={pendingOutreachSignal ? `outreach-${pendingOutreachSignal.id}` : "outreach-modal"}
        isOpen={pendingOutreachSignal != null}
        onClose={() => setPendingOutreachSignal(null)}
        prospectName={pendingOutreachSignal?.profile || pendingOutreachSignal?.company || "Prospect"}
        company={pendingOutreachSignal?.company || "—"}
        channel={
          listenSettings?.outreach_channel_default === "human_follow_up"
            ? "Human follow up"
            : "Email"
        }
        suggestedMessage={pendingOutreachSignal?.suggestedMessage || ""}
        source={pendingOutreachSignal?.source || ""}
        intent={pendingOutreachSignal?.intent || ""}
        isConfirming={createOutreach.isPending}
        onConfirm={() => pendingOutreachSignal && executeCreateOutreach(pendingOutreachSignal)}
      />
      <SetReminderConfirmModal
        key={pendingReminderSignal ? `reminder-${pendingReminderSignal.id}` : "reminder-modal"}
        isOpen={pendingReminderSignal != null}
        onClose={() => setPendingReminderSignal(null)}
        prospectName={pendingReminderSignal?.profile || pendingReminderSignal?.company || "Prospect"}
        company={pendingReminderSignal?.company || "—"}
        remindAtLabel={reminderAtLabel}
        note={reminderNoteForPending}
        isConfirming={setReminder.isPending}
        onConfirm={(remindAt) => pendingReminderSignal && executeSetReminder(pendingReminderSignal, remindAt)}
      />
      <AddToCrmPipelineModal
        key={pendingCrmSignal ? `crm-${pendingCrmSignal.id}` : "crm-modal"}
        isOpen={pendingCrmSignal != null}
        onClose={() => setPendingCrmSignal(null)}
        prospectName={pendingCrmSignal?.profile || pendingCrmSignal?.company || null}
        pipelines={pipelines}
        isLoading={pipelinesLoading} isError={pipelinesError} onRetry={() => { void retryPipelines(); }}
        isConfirming={syncToCrm.isPending}
        onConfirm={(pipelineId) =>
          pendingCrmSignal && executeSyncToCrm(pendingCrmSignal, pipelineId)
        }
      />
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
          if (outreachPreview?.signalId != null) {
            setSentOutreachSignalIds((current) => new Set(current).add(outreachPreview.signalId!));
          }
          setOutreachPreview(null);
        }}
      />
    </>
  );
}