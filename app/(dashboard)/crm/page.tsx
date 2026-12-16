"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  DndContext,
  DragEndEvent,
  DragOverEvent,
  DragOverlay,
  DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useQueryClient } from "@tanstack/react-query";
import { differenceInDays, parseISO } from "date-fns";
import {
  BookmarkPlus,
  ChevronDown,
  Clock,
  Flame,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useAuthStore } from "@/store/auth";
import { getActiveCompanyContext } from "@/lib/company-context";
import {
  useCrmAssignees,
  useCrmLeadsAnalytics,
  useDeleteLead,
  useLeads,
  useUpdateLead,
} from "@/hooks/use-crm";
import { useCrmUrlFilters } from "@/hooks/use-crm-url-filters";
import { invalidateCrmAfterMutation } from "@/lib/query-keys";
import {
  CRM_LEAD_SOURCES,
  CRM_LEAD_STAGES,
  normalizeLeadSource,
  normalizeLeadStage,
  type CrmLeadStage,
} from "@/lib/crm/stages";
import type { LeadApiItem } from "@/lib/api/crm";
import { formatLeadBudgetDisplay, resolveLeadBudgetAmount } from "@/lib/api/crm";
import { AddLeadModal } from "@/components/crm/add-lead-modal";
import { CrmDuplicatesButton } from "@/components/crm/crm-duplicates-button";
import { CrmImportExportButton } from "@/components/crm/crm-import-export-button";
import { CRMPageSkeleton } from "@/components/crm/crm-page-skeleton";
import { LeadsChart, TotalLeadsCard } from "@/components/crm/crm-summary-cards";
import ConfirmDeleteModal from "@/components/ui/confirm-delete-modal";
import { ErrorState } from "@/components/ui/error-state";
import { SearchableSelect } from "@/components/ui/searchable-select";

type BoardCardItem = {
  id: string;
  name: string;
  company: string;
  ownerName: string;
  ownerInitials: string;
  daysInStage: number;
  isHot: boolean;
  hotReason?: string | null;
  isInactive: boolean;
  valueDisplay: string;
  rawValue: number;
  rawLead: LeadApiItem;
};

type BoardColumn = {
  id: CrmLeadStage;
  label: string;
  color: string;
  items: BoardCardItem[];
};

function getInitials(name?: string | null): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

function getDaysInStage(lead: LeadApiItem): number {
  const ref = lead.stage_entered_at || lead.updated_at || lead.created_at;
  if (!ref) return 0;
  try {
    return Math.max(0, differenceInDays(new Date(), parseISO(ref)));
  } catch {
    return 0;
  }
}

function mapLeadToCard(lead: LeadApiItem): BoardCardItem {
  const ownerName = lead.assignee?.name ?? "Unassigned";
  return {
    id: String(lead.id),
    name: lead.name,
    company: lead.company_name || lead.location || lead.email || "No company",
    ownerName,
    ownerInitials: getInitials(lead.assignee?.name),
    daysInStage: getDaysInStage(lead),
    isHot: Boolean(lead.is_hot || (lead.score ?? 0) >= 80),
    hotReason: lead.hot_trigger_reason,
    isInactive: Boolean(lead.is_inactive),
    valueDisplay: formatLeadBudgetDisplay(lead),
    rawValue: resolveLeadBudgetAmount(lead),
    rawLead: lead,
  };
}

function buildColumns(leads: LeadApiItem[]): BoardColumn[] {
  const grouped = new Map<CrmLeadStage, BoardCardItem[]>();
  for (const stage of CRM_LEAD_STAGES) {
    grouped.set(stage.id, []);
  }
  for (const lead of leads) {
    const stageId = normalizeLeadStage(lead.status);
    grouped.get(stageId)?.push(mapLeadToCard(lead));
  }
  return CRM_LEAD_STAGES.map((stage) => ({
    id: stage.id,
    label: stage.label,
    color: stage.color,
    items: grouped.get(stage.id) ?? [],
  }));
}

function findColumnForId(columns: BoardColumn[], id: string): BoardColumn | undefined {
  const direct = columns.find((col) => col.id === id);
  if (direct) return direct;
  return columns.find((col) => col.items.some((item) => item.id === id));
}

function PipelineLeadCard({
  item,
  currentStageId,
  isDragOverlay,
  onOpenDrawer,
  onEdit,
  onDelete,
  onMoveStage,
}: {
  item: BoardCardItem;
  currentStageId: CrmLeadStage;
  isDragOverlay?: boolean;
  onOpenDrawer?: (id: string) => void;
  onEdit?: (lead: LeadApiItem) => void;
  onDelete?: (id: string) => void;
  onMoveStage?: (leadId: string, nextStage: CrmLeadStage) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onClick={() => onOpenDrawer?.(item.id)}
      className={`se-lead-card group bg-white rounded-[20px] p-4 border border-gray-100 cursor-grab select-none mb-3 transition-all duration-150 overflow-hidden min-w-0 ${
        isDragging && !isDragOverlay ? "opacity-40 scale-95" : ""
      } ${isDragOverlay ? "shadow-2xl scale-105 cursor-grabbing" : "hover:shadow-md"}`}
    >
      <div className="flex items-start justify-between gap-2 min-w-0">
        <p className="font-bold text-[14px] leading-tight min-w-0 flex-1 truncate">
          {item.name}
        </p>
        {!isDragOverlay && (onEdit || onDelete) && (
          <div className="flex items-center shrink-0 -mt-1 -mr-1">
            {onEdit && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit(item.rawLead);
                }}
                onPointerDown={(e) => e.stopPropagation()}
                className="p-1.5 rounded-full text-gray-400 hover:text-current hover:bg-black/5 opacity-0 group-hover:opacity-100 max-md:opacity-100 transition-opacity cursor-pointer"
                title="Edit Lead"
              >
                <Pencil size={12} />
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(item.id);
                }}
                onPointerDown={(e) => e.stopPropagation()}
                className="p-1.5 rounded-full text-gray-400 hover:text-red-500 hover:bg-red-50 opacity-0 group-hover:opacity-100 max-md:opacity-100 transition-opacity cursor-pointer"
                title="Delete Lead"
              >
                <Trash2 size={12} />
              </button>
            )}
          </div>
        )}
      </div>

      <p className="text-[12px] opacity-65 mt-0.5 truncate" title={item.company}>
        {item.company}
      </p>

      {/* Indicators row: Days-in-Stage, Hot, Inactive */}
      <div className="flex flex-wrap items-center gap-1.5 mt-3">
        <span className="rounded-full bg-black/5 px-2.5 py-0.5 text-[10px] font-semibold">
          {item.daysInStage}d in stage
        </span>
        {item.isHot && (
          <span
            className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-semibold text-orange-700"
            title={item.hotReason || "Hot Lead"}
          >
            <Flame size={11} />
            Hot
          </span>
        )}
        {item.isInactive && (
          <span
            className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800"
            title="Inactive 7+ days"
          >
            <Clock size={11} />
            Inactive
          </span>
        )}
      </div>

      {/* Footer: Owner + Value */}
      <div className="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t border-black/5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#022228] text-[9px] font-bold text-[#2ae9c9]">
            {item.ownerInitials}
          </span>
          <span className="text-[11px] opacity-70 truncate">{item.ownerName}</span>
        </div>
        <span className="text-[12px] font-bold shrink-0">{item.valueDisplay}</span>
      </div>

      {/* Mobile quick stage move */}
      {onMoveStage && (
        <div
          className="relative md:hidden mt-3 pt-2.5 border-t border-black/5 flex items-center justify-between"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="text-[11px] opacity-60">Stage:</span>
          <div className="relative">
            <select
              value={currentStageId}
              onChange={(e) => onMoveStage(item.id, e.target.value as CrmLeadStage)}
              className="appearance-none bg-gray-50 border border-gray-200 text-gray-700 text-[11px] font-semibold py-1 pl-2.5 pr-6 rounded-lg"
            >
              {CRM_LEAD_STAGES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
            <ChevronDown
              size={10}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none"
            />
          </div>
        </div>
      )}
    </div>
  );
}

function PipelineColumn({
  column,
  activeTabId,
  onAddLead,
  onOpenDrawer,
  onEditLead,
  onDeleteLead,
  onMoveStage,
}: {
  column: BoardColumn;
  activeTabId: CrmLeadStage;
  onAddLead: (stage: CrmLeadStage) => void;
  onOpenDrawer: (id: string) => void;
  onEditLead: (lead: LeadApiItem) => void;
  onDeleteLead: (id: string) => void;
  onMoveStage: (leadId: string, nextStage: CrmLeadStage) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: column.id });
  const totalValue = column.items.reduce((sum, item) => sum + item.rawValue, 0);

  return (
    <div
      className={`flex flex-col w-full md:w-[250px] shrink-0 min-w-0 overflow-hidden ${
        column.id === activeTabId ? "flex" : "hidden md:flex"
      }`}
    >
      <div
        className="rounded-t-[20px] px-4 pt-3 pb-8 flex items-center justify-between"
        style={{ backgroundColor: column.color }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-white font-semibold text-[13px] truncate">{column.label}</span>
          <span
            className="rounded-full min-w-5.5 h-5.5 px-1.5 flex items-center justify-center font-bold text-[11px] bg-white shrink-0"
            style={{ color: column.color }}
          >
            {column.items.length}
          </span>
        </div>
        <span className="text-white/95 text-[11px] font-semibold shrink-0">
          $ {totalValue.toLocaleString()}
        </span>
      </div>

      <div
        ref={setNodeRef}
        className={`flex-1 relative z-10 -mt-6 transition-colors duration-150 min-h-[260px] flex flex-col px-1 ${
          isOver ? "bg-gray-100/70 rounded-[20px] ring-2 ring-inset ring-[#2ae9c9]" : ""
        }`}
      >
        <SortableContext
          items={column.items.map((i) => i.id)}
          strategy={verticalListSortingStrategy}
        >
          <div className="pt-2">
            {column.items.map((item) => (
              <PipelineLeadCard
                key={item.id}
                item={item}
                currentStageId={column.id}
                onOpenDrawer={onOpenDrawer}
                onEdit={onEditLead}
                onDelete={onDeleteLead}
                onMoveStage={onMoveStage}
              />
            ))}
          </div>
        </SortableContext>

        <button
          type="button"
          onClick={() => onAddLead(column.id)}
          className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-gray-400 hover:text-[#0B1215] transition-colors group mt-2 cursor-pointer"
        >
          <span className="text-[11px] font-medium">Add Lead</span>
          <div className="w-5 h-5 rounded-full border border-gray-300 flex items-center justify-center group-hover:border-[#0B1215]">
            <Plus size={11} />
          </div>
        </button>
      </div>
    </div>
  );
}

const subscribeNoop = () => () => {};

export default function CrmPipelinePage() {
  const isHydrated = useSyncExternalStore(subscribeNoop, () => true, () => false);
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const { apiCompanyId: companyId } = getActiveCompanyContext(user);
  const { filters, updateParams, openLeadDrawer, clearFilters } = useCrmUrlFilters();

  const [searchInput, setSearchInput] = useState(filters.search);
  const [showFilters, setShowFilters] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [addDefaultStage, setAddDefaultStage] = useState<CrmLeadStage>("new");
  const [editingLead, setEditingLead] = useState<LeadApiItem | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [activeTabId, setActiveTabId] = useState<CrmLeadStage>("new");

  // Debounce search -> URL param (300ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== filters.search) {
        updateParams({ search: searchInput.trim() || null });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, filters.search, updateParams]);

  const {
    data: leadsData,
    isLoading,
    isError,
    refetch,
  } = useLeads(
    {
      company_id: companyId ?? 1,
      per_page: 200,
      search: filters.search || undefined,
      source: filters.source !== "all" ? filters.source : undefined,
      assigned_to_user_id: filters.ownerId !== "all" ? filters.ownerId : undefined,
    },
    "/admin",
  );

  const { data: assignees = [] } = useCrmAssignees(companyId ?? 1, "/admin");
  const { data: analytics } = useCrmLeadsAnalytics({ company_id: companyId ?? 1 }, "/admin");
  const updateLeadMutation = useUpdateLead(undefined, "/admin");
  const deleteLeadMutation = useDeleteLead(undefined, "/admin");

  const filteredLeads = useMemo(() => {
    let list = leadsData?.leads ?? [];
    if (filters.source !== "all") {
      list = list.filter((l) => normalizeLeadSource(l.source) === filters.source);
    }
    if (filters.ownerId !== "all") {
      list = list.filter((l) => String(l.assigned_to_user_id ?? "") === filters.ownerId);
    }
    return list;
  }, [leadsData?.leads, filters.source, filters.ownerId]);

  const serverColumns = useMemo(() => buildColumns(filteredLeads), [filteredLeads]);
  const [columns, setColumns] = useState<BoardColumn[]>(serverColumns);
  const [activeCard, setActiveCard] = useState<BoardCardItem | null>(null);
  const dragOriginRef = useRef<CrmLeadStage | null>(null);
  const isMutatingRef = useRef(false);

  useEffect(() => {
    if (!isMutatingRef.current) {
      setColumns(serverColumns);
    }
  }, [serverColumns]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  async function commitStageTransition(leadId: string, targetStage: CrmLeadStage, snapshot: BoardColumn[]) {
    isMutatingRef.current = true;
    try {
      await updateLeadMutation.mutateAsync({
        leadId,
        payload: { company_id: companyId ?? 1, status: targetStage },
      });
      invalidateCrmAfterMutation(queryClient, {
        leadId,
        affectsTimeline: true,
        affectsAutomation: true,
        affectsAnalytics: true,
      });
      toast.success(
        `Moved to ${CRM_LEAD_STAGES.find((s) => s.id === targetStage)?.label ?? targetStage}`,
      );
    } catch (err) {
      setColumns(snapshot);
      const msg = err instanceof Error ? err.message : "Invalid stage transition";
      toast.error(msg);
    } finally {
      isMutatingRef.current = false;
    }
  }

  function handleDragStart(event: DragStartEvent) {
    const id = String(event.active.id);
    const col = findColumnForId(columns, id);
    dragOriginRef.current = col?.id ?? null;
    setActiveCard(col?.items.find((i) => i.id === id) ?? null);
  }

  function handleDragOver(event: DragOverEvent) {
    const { active, over } = event;
    if (!over) return;
    const activeId = String(active.id);
    const overId = String(over.id);

    setColumns((prev) => {
      const fromCol = findColumnForId(prev, activeId);
      const toCol = findColumnForId(prev, overId);
      if (!fromCol || !toCol || fromCol.id === toCol.id) return prev;
      const item = fromCol.items.find((i) => i.id === activeId);
      if (!item) return prev;

      return prev.map((col) => {
        if (col.id === fromCol.id) {
          return { ...col, items: col.items.filter((i) => i.id !== activeId) };
        }
        if (col.id === toCol.id) {
          const idx = col.items.findIndex((i) => i.id === overId);
          const nextItems = [...col.items];
          if (idx >= 0) nextItems.splice(idx, 0, item);
          else nextItems.push(item);
          return { ...col, items: nextItems };
        }
        return col;
      });
    });
  }

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    setActiveCard(null);
    const activeId = String(active.id);
    const origin = dragOriginRef.current;
    dragOriginRef.current = null;

    if (!over || !origin) {
      setColumns(serverColumns);
      return;
    }
    const dest = findColumnForId(columns, activeId);
    if (!dest || dest.id === origin) return;
    await commitStageTransition(activeId, dest.id, serverColumns);
  }

  async function handleMobileMove(leadId: string, targetStage: CrmLeadStage) {
    const snapshot = columns;
    const fromCol = findColumnForId(columns, leadId);
    if (!fromCol || fromCol.id === targetStage) return;
    const item = fromCol.items.find((i) => i.id === leadId);
    if (!item) return;

    setColumns((prev) =>
      prev.map((col) => {
        if (col.id === fromCol.id) {
          return { ...col, items: col.items.filter((i) => i.id !== leadId) };
        }
        if (col.id === targetStage) {
          return { ...col, items: [...col.items, item] };
        }
        return col;
      }),
    );
    await commitStageTransition(leadId, targetStage, snapshot);
  }

  async function handleDeleteLead(id: string) {
    try {
      await deleteLeadMutation.mutateAsync({ leadId: id, companyId: companyId ?? 1 });
      invalidateCrmAfterMutation(queryClient, { affectsAutomation: true, affectsAnalytics: true });
      toast.success("Lead deleted");
      setDeleteTargetId(null);
    } catch {
      toast.error("Could not delete lead");
    }
  }

  if (!leadsData && (!isHydrated || isLoading)) {
    return <CRMPageSkeleton />;
  }

  const staticLabels = CRM_LEAD_STAGES.map((s, idx) => ({
    id: idx + 1,
    company_id: Number(companyId ?? 1),
    name: s.label,
    slug: s.id,
    color: s.color,
    sort_order: idx,
    is_default: idx === 0,
  }));

  return (
    <div className="se-workspace min-h-screen p-4 md:p-6 lg:p-8">
      <div className="max-w-350 mx-auto flex flex-col gap-5">
        {/* Top Toolbar */}
        <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4">
          <div className="relative w-full max-w-110">
            <Search
              className="absolute left-5 top-1/2 -translate-y-1/2 text-gray-400"
              size={18}
            />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search leads by name, company, or email..."
              className="se-search w-full bg-white border border-gray-200 rounded-full py-3 pl-13 pr-6 text-[13px] outline-none shadow-sm"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className="se-control flex items-center gap-2 px-3.5 py-2 text-[12px] font-medium cursor-pointer"
            >
              <SlidersHorizontal size={13} />
              Filters
            </button>
            <CrmDuplicatesButton />
            <CrmImportExportButton
              companyId={companyId ?? 1}
              apiBasePath="/admin"
              pipelines={[]}
              labels={staticLabels}
              activeFilters={{
                search: filters.search || undefined,
                source: filters.source !== "all" ? filters.source : undefined,
              }}
            />
            <button
              type="button"
              onClick={() => {
                setAddDefaultStage("new");
                setShowAddModal(true);
              }}
              className="se-primary flex items-center gap-2 px-5 py-2.5 text-[12px] font-semibold cursor-pointer"
            >
              Add New Lead
              <BookmarkPlus size={15} />
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        {showFilters && (
          <div className="bg-white/95 rounded-[16px] border border-gray-100 p-3 flex flex-wrap items-center gap-2 text-[#070b16]">
            <SearchableSelect
              value={filters.source}
              onChange={(val) => updateParams({ source: val })}
              options={[
                { value: "all", label: "All Sources" },
                ...CRM_LEAD_SOURCES.map((s) => ({ value: s.id, label: s.label })),
              ]}
              className="border border-gray-200 rounded-[10px] px-3 py-2 text-[12px] bg-white min-w-36"
            />
            <SearchableSelect
              value={filters.ownerId}
              onChange={(val) => updateParams({ ownerId: val })}
              options={[
                { value: "all", label: "All Owners" },
                ...assignees.map((a) => ({ value: String(a.id), label: a.name })),
              ]}
              className="border border-gray-200 rounded-[10px] px-3 py-2 text-[12px] bg-white min-w-36"
            />
            <button
              type="button"
              onClick={() => {
                setSearchInput("");
                clearFilters();
              }}
              className="px-3 py-2 border border-red-200 text-red-500 rounded-[10px] text-[12px] font-medium cursor-pointer"
            >
              Clear
            </button>
          </div>
        )}

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <TotalLeadsCard
            totalLeads={analytics?.total_leads ?? filteredLeads.length}
            weekGrowthPercent={analytics?.week_growth_percent ?? 0}
            weekGrowthDirection={analytics?.week_growth_direction ?? "flat"}
            isLoading={isLoading}
          />
          <LeadsChart
            dailyTrend={analytics?.daily_trend}
            monthNewLeads={analytics?.month_new_leads ?? filteredLeads.length}
            monthLabel={analytics?.month_label}
            isLoading={isLoading}
          />
        </div>

        {/* 6-Stage Pipeline Board */}
        {isError ? (
          <ErrorState
            variant="dark"
            title="Could not load pipeline"
            description="Check your connection and retry loading your leads."
            onRetry={() => void refetch()}
          />
        ) : (
          <div className="se-surface bg-white rounded-[28px] overflow-hidden flex flex-col min-h-[65vh]">
            {/* Mobile Stage Tabs */}
            <div className="flex md:hidden gap-1.5 overflow-x-auto px-4 py-3 border-b border-gray-100">
              {columns.map((col) => {
                const isActive = col.id === activeTabId;
                return (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => setActiveTabId(col.id)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-semibold shrink-0"
                    style={{
                      backgroundColor: isActive ? col.color : "#F3F4F6",
                      color: isActive ? "#FFFFFF" : "#4B5563",
                    }}
                  >
                    <span>{col.label}</span>
                    <span className="text-[10px] opacity-80">{col.items.length}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex-1 overflow-x-auto overflow-y-auto p-4 md:p-5">
              <DndContext
                id="crm-mvp-pipeline"
                sensors={sensors}
                collisionDetection={closestCorners}
                onDragStart={handleDragStart}
                onDragOver={handleDragOver}
                onDragEnd={handleDragEnd}
              >
                <div className="flex gap-3 min-w-full md:min-w-max">
                  {columns.map((column) => (
                    <PipelineColumn
                      key={column.id}
                      column={column}
                      activeTabId={activeTabId}
                      onAddLead={(stage) => {
                        setAddDefaultStage(stage);
                        setShowAddModal(true);
                      }}
                      onOpenDrawer={openLeadDrawer}
                      onEditLead={(lead) => setEditingLead(lead)}
                      onDeleteLead={(id) => setDeleteTargetId(id)}
                      onMoveStage={handleMobileMove}
                    />
                  ))}
                </div>

                <DragOverlay>
                  {activeCard ? (
                    <PipelineLeadCard
                      item={activeCard}
                      currentStageId={activeTabId}
                      isDragOverlay
                    />
                  ) : null}
                </DragOverlay>
              </DndContext>
            </div>
          </div>
        )}
      </div>

      {showAddModal && (
        <AddLeadModal
          defaultStatus={addDefaultStage}
          onClose={() => setShowAddModal(false)}
          apiBasePath="/admin"
        />
      )}

      {editingLead && (
        <AddLeadModal
          lead={editingLead}
          onClose={() => setEditingLead(null)}
          apiBasePath="/admin"
        />
      )}

      <ConfirmDeleteModal
        isOpen={deleteTargetId !== null}
        onClose={() => setDeleteTargetId(null)}
        onConfirm={() => {
          if (deleteTargetId) void handleDeleteLead(deleteTargetId);
        }}
        title="Delete Lead"
        description="Are you sure you want to delete this lead? This action cannot be undone."
      />
    </div>
  );
}
