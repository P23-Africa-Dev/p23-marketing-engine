"use client";

import { useState } from "react";
import { SlidersHorizontal, Tag, Ellipsis } from "lucide-react";
import { useCrmPipelines, useCrmLabels, useCrmPreferences, useCrmAssignees } from "@/hooks/use-crm";
import { useCrmUrlFilters } from "@/hooks/use-crm-url-filters";
import { isLeadListSort } from "@/lib/api/crm";
import { resolveCrmPipelineId } from "@/lib/crm/resolve-pipeline";
import { findMapLeadsPipeline } from "@/lib/crm/map-leads-pipeline";
import { PipelineSwitcher } from "./pipeline-switcher";
import { LeadSortSelect } from "./lead-sort-select";
import { MapLeadsToolbarButton } from "./map-leads-toolbar-button";
import { PipelineManagerModal, LabelManagerModal } from "./crm-toolbar-modals";
import { CrmFilterBar, type CrmDateRange } from "./crm-filter-bar";
import { CrmLeadFilters, countActiveFilters, toLeadFilterParams } from "./crm-lead-filters";

export function useCrmToolbar(companyId: number | string) {
  const url = useCrmUrlFilters();
  const { filters, updateParams } = url;
  const { data: pipelines = [], isSuccess: loadedPipelines } = useCrmPipelines(companyId);
  const { data: labels = [], isSuccess: loadedLabels } = useCrmLabels(companyId);
  const { data: preferences } = useCrmPreferences(companyId);
  const { data: assignees = [], isLoading } = useCrmAssignees(companyId);
  const defaultPipelineId = resolveCrmPipelineId(
    pipelines,
    preferences?.preferred_pipeline_id,
    preferences?.company_default_pipeline_id,
  );
  const pipelineId = Number(filters.pipeline);
  const selectedPipelineId =
    filters.pipeline === "all"
      ? null
      : pipelineId && (!loadedPipelines || pipelines.some((p) => p.id === pipelineId))
        ? pipelineId
        : defaultPipelineId;
  const stage = loadedLabels && !labels.some((label) => label.slug === filters.stage) ? "all" : filters.stage;
  const [more, setMore] = useState(false);
  const extra = countActiveFilters({ ...filters, ownerId: "all" });
  const leadSort = isLeadListSort(filters.sortBy)
    ? filters.sortBy
    : filters.sortBy === "name"
      ? "name_asc"
      : filters.sortBy === "value"
        ? "budget_desc"
        : filters.sortBy === "recent"
          ? "recent_activity"
          : "newest";
  const filterParams = {
    ...toLeadFilterParams(filters, companyId),
    pipeline_id: selectedPipelineId ?? undefined,
    status: stage === "all" ? undefined : stage,
    reached: filters.reached || undefined,
    created_by_user_id: filters.creator || undefined,
    industry: filters.industry || undefined,
    created_from: filters.from ? filters.from + " 00:00:00" : undefined,
    created_to: filters.to ? filters.to + " 23:59:59" : undefined,
    sort: leadSort,
  };
  return {
    ...url,
    filters: { ...filters, stage },
    more,
    setMore,
    extra,
    companyId,
    pipelines,
    labels,
    assignees,
    isLoading,
    defaultPipelineId,
    selectedPipelineId,
    leadSort,
    filterParams,
    setSelectedPipelineId: (id: number | null) =>
      updateParams({ pipeline: id === defaultPipelineId ? null : (id ?? "all") }, true),
  };
}

export function CrmToolbar({ model }: { model: ReturnType<typeof useCrmToolbar> }) {
  const {
    companyId,
    pipelines,
    labels,
    assignees,
    isLoading,
    defaultPipelineId,
    selectedPipelineId,
    setSelectedPipelineId,
    filters,
    updateParams,
    leadSort,
  } = model;
  const [showFilter, setShowFilter] = useState(false);
  const [manager, setManager] = useState<string | null>(null);
  const [showLabelModal, setShowLabelModal] = useState(false);
  const { more, extra } = model;
  const activeFilterCount =
    countActiveFilters(filters) +
    [filters.creator, filters.industry, filters.from || filters.to, filters.stage !== "all", filters.reached].filter(Boolean)
      .length;
  const change = (patch: Record<string, string | null>) => updateParams(patch, true);
  const reset = () =>
    change({
      pipeline: null,
      stage: null,
      reached: null,
      industry: null,
      creator: null,
      ownerId: null,
      from: null,
      to: null,
      preset: null,
      source: null,
      priority: null,
      hot: null,
      added: null,
      engine: null,
      sortBy: null,
    });
  return (
    <>
      {/* Row 2: Pipeline, Sort & Filter Controls */}
      <div className="flex items-center gap-2 flex-wrap">
        <PipelineSwitcher
          pipelines={pipelines}
          selectedPipelineId={selectedPipelineId}
          defaultPipelineId={defaultPipelineId}
          onSelect={setSelectedPipelineId}
          onManage={() => setManager("")}
          className="se-control flex items-center gap-2 px-3 py-2 border border-gray-200 bg-white rounded-[10px] text-[12px] font-medium text-gray-600 hover:border-gray-300 transition-all shadow-sm"
          activeClassName="se-control-active"
        />
        {findMapLeadsPipeline(pipelines) ? (
          <MapLeadsToolbarButton
            pipelines={pipelines}
            selectedPipelineId={selectedPipelineId}
            fallbackPipelineId={defaultPipelineId}
            onPipelineChange={setSelectedPipelineId}
          />
        ) : (
          <button
            className="se-control border px-3 py-2 text-[12px] font-medium"
            onClick={() => setManager("Map Leads")}
          >
            Map Leads
          </button>
        )}
        <span className="hidden sm:inline-block h-5 w-px bg-white/15 mx-1" aria-hidden="true" />
        <button
          onClick={() => setShowLabelModal(true)}
          className="se-control flex items-center gap-2 px-3 py-2 border border-gray-200 bg-white rounded-[10px] text-[12px] font-medium text-gray-600 hover:border-gray-300 transition-all shadow-sm"
        >
          <Tag size={13} />
          Label
        </button>
        <LeadSortSelect value={leadSort} onChange={(next) => change({ sortBy: next })} />
        <button
          type="button"
          aria-expanded={showFilter}
          onClick={() => setShowFilter((prev) => !prev)}
          aria-pressed={activeFilterCount > 0}
          className={`se-control flex items-center gap-2 px-3 py-2 border border-gray-200 bg-white rounded-[10px] text-[12px] font-medium text-gray-600 hover:border-gray-300 transition-all shadow-sm ${activeFilterCount > 0 ? "se-control-active" : showFilter ? "ring-1 ring-[#2ae9c9]/60" : ""}`}
        >
          <SlidersHorizontal size={13} />
          Filter
          {activeFilterCount > 0 && (
            <span className="flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-[#2ae9c9] px-1 text-[10px] font-bold text-[#022228]">
              {activeFilterCount}
            </span>
          )}
        </button>
      </div>

      {filters.reached && (
        <div data-testid="crm-reached-filter" className="flex items-center gap-2 text-[12px]">
          <span className="se-control-active inline-flex items-center gap-2 rounded-full border px-3 py-1 font-medium">
            Reached {labels.find((l) => l.slug === filters.reached)?.name ?? filters.reached} or a later stage
            <button type="button" aria-label="Clear the reached-stage filter" onClick={() => change({ reached: null })} className="cursor-pointer opacity-70 hover:opacity-100">
              ×
            </button>
          </span>
          <span className="text-gray-400">From the CRM Analytics funnel</span>
        </div>
      )}
      {showFilter && (
        <CrmFilterBar
          pipelines={pipelines}
          labels={labels}
          selectedPipelineId={selectedPipelineId}
          defaultPipelineId={defaultPipelineId}
          onPipelineChange={setSelectedPipelineId}
          selectedLabel={filters.stage}
          onLabelChange={(stage) => change({ stage })}
          people={assignees}
          loadingPeople={isLoading}
          createdBy={filters.creator}
          onCreatedByChange={(creator) => change({ creator })}
          assignedTo={filters.ownerId === "all" ? "" : filters.ownerId}
          onAssignedToChange={(ownerId) => change({ ownerId })}
          assignedToLabel={filters.ownerId === "none" ? "Unassigned" : null}
          industry={filters.industry}
          onIndustryChange={(industry) => change({ industry })}
          dateRange={{
            preset: (filters.preset || null) as CrmDateRange["preset"],
            from: filters.from || "",
            to: filters.to || "",
          }}
          onDateRangeChange={({ from, to, preset }) => change({ from, to, preset, added: null })}
          onClear={reset}
          extraActive={extra + Number(defaultPipelineId !== selectedPipelineId)}
        />
      )}
      {more && (
        <CrmLeadFilters
          compact
          filters={filters}
          assignees={assignees}
          onChange={change}
          onClear={() => change({ source: null, priority: null, hot: null, added: null, engine: null })}
        />
      )}
      {manager !== null && (
        <PipelineManagerModal
          companyId={companyId}
          apiBasePath="/admin"
          initialName={manager}
          pipelines={pipelines}
          selectedPipelineId={selectedPipelineId}
          onSelectPipeline={setSelectedPipelineId}
          onClose={() => setManager(null)}
        />
      )}
      {showLabelModal && (
        <LabelManagerModal
          companyId={companyId}
          apiBasePath="/admin"
          labels={labels}
          onClose={() => setShowLabelModal(false)}
        />
      )}
    </>
  );
}

export function MoreLeadFilters({ model }: { model: ReturnType<typeof useCrmToolbar> }) {
  const { more, setMore, extra } = model;
  return (
    <button
      type="button"
      aria-label="More filters"
      title="Source, engine, priority and hot leads"
      aria-expanded={more}
      onClick={() => setMore(!more)}
      className="se-control border px-3 py-2 flex gap-1 text-xs"
    >
      <Ellipsis size={16} />
      {extra || null}
    </button>
  );
}
