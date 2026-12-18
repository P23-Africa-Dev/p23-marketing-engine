"use client";

import { leadSourceLabel } from "@/lib/crm/sources";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  BookmarkPlus,
  Clock,
  Eye,
  Flame,
  Pencil,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { useAuthStore } from "@/store/auth";
import { useCrmUiStore } from "@/store/crm-ui";
import { getActiveCompanyContext } from "@/lib/company-context";
import {
  useDeleteLead,
  useLeadFields,
  useLeads,
  useUpdateLead,
} from "@/hooks/use-crm";
import { CrmToolbar, MoreLeadFilters, useCrmToolbar } from "@/components/crm/crm-toolbar";
import { useCrmPermissions } from "@/hooks/use-crm-permissions";
import { invalidateCrmAfterMutation } from "@/lib/query-keys";
import {

  getStageMeta,

} from "@/lib/crm/stages";
import { formatLeadBudgetDisplay, type LeadApiItem } from "@/lib/api/crm";

import {
  formatCustomFieldValue,
  readCustomFields,
} from "@/lib/crm/custom-fields";
import { AddLeadModal } from "@/components/crm/add-lead-modal";
import { BulkActionsBar } from "@/components/crm/bulk-actions-bar";
import { CrmDuplicatesButton } from "@/components/crm/crm-duplicates-button";
import { CrmImportExportButton } from "@/components/crm/crm-import-export-button";
import { LeadPagination } from "@/components/crm/lead-pagination";
import ConfirmDeleteModal from "@/components/ui/confirm-delete-modal";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { SearchableSelect } from "@/components/ui/searchable-select";


const subscribeNoop = () => () => {};

export default function AllLeadsPage() {
  const isHydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const { apiCompanyId: companyId } = getActiveCompanyContext(user);
  const toolbar = useCrmToolbar(companyId ?? 1);
  const { filters, updateParams, openLeadDrawer, filterParams, pipelines, labels, selectedPipelineId } = toolbar;
  const { canBulkDelete } = useCrmPermissions();

  const selectedLeadIds = useCrmUiStore((s) => s.selectedLeadIds);
  const setSelectedLeadIds = useCrmUiStore((s) => s.setSelectedLeadIds);
  const toggleLeadSelection = useCrmUiStore((s) => s.toggleLeadSelection);
  const clearLeadSelection = useCrmUiStore((s) => s.clearLeadSelection);

  const [searchInput, setSearchInput] = useState(filters.search);

  const [showAddModal, setShowAddModal] = useState(false);
  const [editingLead, setEditingLead] = useState<LeadApiItem | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [showBulkDeleteConfirm, setShowBulkDeleteConfirm] = useState(false);

  // Debounce search -> URL param (300ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== filters.search) {
        updateParams({ search: searchInput.trim() || null }, true);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, filters.search, updateParams]);

  // Shared custom lead fields marked "show in list" become extra columns.
  const { data: leadFields = [] } = useLeadFields(
    companyId ?? undefined,
    "/admin",
  );
  const listCustomFields = useMemo(
    () =>
      leadFields.filter(
        (field) =>
          field.status === "active" && field.is_universal && field.show_in_list,
      ),
    [leadFields],
  );
  const listGridStyle = {
    "--lead-grid": `40px 1.5fr 1.2fr 1.1fr 0.9fr 1fr 0.9fr${" minmax(110px,1fr)".repeat(listCustomFields.length)} 96px`,
    minWidth:
      listCustomFields.length > 0
        ? `${900 + listCustomFields.length * 120}px`
        : undefined,
  } as React.CSSProperties;

  // Filtering and sorting happen on the server, so every page of 25 is correct.
  const { assignees } = toolbar;
  const { data, isLoading, isFetching, isError, refetch } = useLeads(
    {
      ...filterParams,
      page: filters.page,
      per_page: 25,
    },
    "/admin",
  );


  const updateLeadMutation = useUpdateLead(undefined, "/admin");
  const deleteLeadMutation = useDeleteLead(undefined, "/admin");

  const leads = useMemo(() => data?.leads ?? [], [data?.leads]);

  const allChecked =
    leads.length > 0 &&
    leads.every((l) => selectedLeadIds.includes(String(l.id)));

  function toggleAll() {
    if (allChecked) {
      clearLeadSelection();
    } else {
      setSelectedLeadIds(leads.map((l) => String(l.id)));
    }
  }

  async function handleStageChange(id: string, stage: string) {
    try {
      await updateLeadMutation.mutateAsync({
        leadId: id,
        payload: { company_id: companyId ?? 1, status: stage },
      });
      invalidateCrmAfterMutation(queryClient, {
        leadId: id,
        affectsTimeline: true,
        affectsAutomation: true,
        affectsAnalytics: true,
      });
      toast.success("Stage updated");
    } catch {
      toast.error("Failed to update stage");
    }
  }

  async function handleDeleteOne(id: string) {
    try {
      await deleteLeadMutation.mutateAsync({
        leadId: id,
        companyId: companyId ?? 1,
      });
      invalidateCrmAfterMutation(queryClient, {
        affectsAutomation: true,
        affectsAnalytics: true,
      });
      setSelectedLeadIds(selectedLeadIds.filter((item) => item !== id));
      setDeleteTargetId(null);
      toast.success("Lead deleted");
    } catch {
      toast.error("Could not delete lead");
    }
  }

  async function handleBulkDelete() {
    if (selectedLeadIds.length === 0 || !canBulkDelete) return;
    try {
      await Promise.all(
        selectedLeadIds.map((id) =>
          deleteLeadMutation.mutateAsync({
            leadId: id,
            companyId: companyId ?? 1,
          }),
        ),
      );
      invalidateCrmAfterMutation(queryClient, {
        affectsAutomation: true,
        affectsAnalytics: true,
      });
      toast.success(`${selectedLeadIds.length} lead(s) deleted`);
      clearLeadSelection();
      setShowBulkDeleteConfirm(false);
    } catch {
      toast.error("Could not delete one or more leads");
    }
  }

  return (
    <div className="se-workspace min-h-screen p-4 md:p-6 lg:p-8">
      <div className="max-w-350 mx-auto flex flex-col gap-5">
        {/* Top Toolbar */}
        <div className="crm-overview flex flex-col gap-5">
        <div className="flex flex-col xl:flex-row -mb-2 justify-between items-start xl:items-center gap-4">
          <div className="relative w-full sm:max-w-md">
            <Search
              className="absolute left-5 top-1/2 -translate-y-1/2 text-gray-400"
              size={18}
            />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search for Leads" aria-label="Search leads"
              className="se-search w-full bg-white border border-gray-200 rounded-full py-3.5 pl-13 pr-12 text-[13px] outline-none shadow-sm"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <MoreLeadFilters model={toolbar} />
            <CrmDuplicatesButton />
            <CrmImportExportButton
              companyId={companyId ?? 1}
              apiBasePath="/admin"
              pipelines={pipelines}
              labels={labels}
              defaultPipelineId={selectedPipelineId}
              onViewImportedPipeline={toolbar.setSelectedPipelineId}
              activeFilters={filterParams}
              selectedLeadIds={selectedLeadIds}
            />
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="se-primary flex items-center gap-2 px-5 py-2.5 text-[12px] font-semibold cursor-pointer"
            >
              Add New Lead
              <BookmarkPlus size={15} />
            </button>
          </div>
        </div>

        <CrmToolbar model={toolbar} />

        {/* Table Surface */}
        </div>
        {isError ? (
          <ErrorState
            variant="dark"
            title="Could not load leads"
            description="Check your connection and retry loading the lead directory."
            onRetry={() => void refetch()}
          />
        ) : (
          <div className="se-surface bg-white rounded-[24px] overflow-hidden flex flex-col min-h-[68vh]">
            <div className="flex items-center justify-between px-6 pt-5 pb-3 border-b border-gray-100">
              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={allChecked}
                  onChange={toggleAll}
                  className="h-4 w-4 accent-[#022228] rounded cursor-pointer"
                />
                <span className="text-[12px] font-semibold text-gray-500">
                  Select page ({leads.length})
                </span>
              </label>
              <span className="text-[12px] text-gray-400">
                Click any row to open the Lead Profile Drawer
              </span>
            </div>

            {/* Column Headers */}
            <div
              style={listGridStyle}
              className="hidden md:grid md:[grid-template-columns:var(--lead-grid)] gap-3 px-6 py-3 text-[11px] font-bold uppercase tracking-wider text-gray-400 border-b border-gray-100"
            >
              <div />
              <div>Lead</div>
              <div>Company</div>
              <div>Stage</div>
              <div>Value</div>
              <div>Owner</div>
              <div>Source</div>
              {listCustomFields.map((field) => (
                <div key={field.id} className="truncate" title={field.label}>
                  {field.label}
                </div>
              ))}
              <div className="text-center">Actions</div>
            </div>

            {/* Rows */}
            <div className="flex-1 overflow-y-auto px-4 py-2">
              {(!data && !isHydrated) || isLoading ? (
                <div className="space-y-2 p-2">
                  {[1, 2, 3, 4, 5, 6].map((i) => (
                    <div
                      key={i}
                      className="h-14 rounded-2xl bg-gray-100 animate-pulse"
                    />
                  ))}
                </div>
              ) : leads.length === 0 ? (
                <EmptyState
                  icon={Users}
                  title="No leads match your filters"
                  description="Adjust your search or filters, or capture a new lead to get started."
                  actionLabel="Add New Lead"
                  onAction={() => setShowAddModal(true)}
                />
              ) : (
                leads.map((lead) => {
                  const idStr = String(lead.id);
                  const isSelected = selectedLeadIds.includes(idStr);
                  const stageMeta = labels.find(l=>l.slug===lead.status) ?? getStageMeta(lead.status);
                  const isHot = Boolean(lead.is_hot || (lead.score ?? 0) >= 80);

                  return (
                    <div
                      key={lead.id}
                      onClick={() => openLeadDrawer(lead.id)}
                      style={listGridStyle}
                      className={`se-list-row ${isSelected ? "se-table-row-active" : ""} grid grid-cols-1 md:[grid-template-columns:var(--lead-grid)] gap-2 md:gap-3 items-center px-3 py-3 rounded-2xl mb-1.5 transition-all cursor-pointer`}
                    >
                      <div
                        className="flex items-center justify-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleLeadSelection(idStr)}
                          aria-label={`Select ${lead.name}`}
                          className="h-4 w-4 accent-[#2ae9c9] rounded cursor-pointer"
                        />
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-[13px] font-bold truncate">
                            {lead.name}
                          </span>
                          {isHot && (
                            <Flame
                              size={13}
                              className="text-orange-500 shrink-0"
                              aria-label="Hot lead"
                            />
                          )}
                          {lead.is_inactive && (
                            <Clock
                              size={13}
                              className="text-amber-500 shrink-0"
                              aria-label="Inactive 7+ days"
                            />
                          )}
                        </div>
                        <p className="text-[11px] opacity-60 truncate">
                          {lead.email || lead.phone || "No contact info"}
                        </p>
                      </div>

                      <span className="text-[12px] opacity-75 truncate">
                        {lead.company_name || lead.location || "—"}
                      </span>

                      <div onClick={(e) => e.stopPropagation()}>
                        <div
                          className="inline-flex max-w-full rounded-full"
                          style={{ backgroundColor: stageMeta.color }}
                        >
                          <SearchableSelect
                            aria-label={`Stage for ${lead.name}`}
                            value={lead.status ?? ""}
                            onChange={(next) =>
                              void handleStageChange(idStr, next)
                            }
                            options={labels.map((s) => ({
                              value: s.slug,
                              label: s.name,
                            }))}
                            className="max-w-full rounded-full bg-transparent px-3 py-1 text-[11px] font-semibold text-white outline-none cursor-pointer [&_svg]:text-white/80"
                          />
                        </div>
                      </div>

                      <span className="text-[13px] font-semibold">
                        {formatLeadBudgetDisplay(lead)}
                      </span>

                      <span className="text-[12px] opacity-75 truncate">
                        {lead.assignee?.name ?? "Unassigned"}
                      </span>

                      <span className="text-[12px] opacity-75 truncate">
                        {leadSourceLabel(lead)}
                      </span>

                      {listCustomFields.map((field) => {
                        const value = formatCustomFieldValue(
                          field,
                          readCustomFields(lead.custom_fields)[field.key],
                        );
                        return (
                          <span
                            key={field.id}
                            className="text-[12px] opacity-75 truncate"
                            title={value}
                          >
                            <span className="md:hidden font-semibold">
                              {field.label}:{" "}
                            </span>
                            {value || "—"}
                          </span>
                        );
                      })}

                      <div
                        className="flex items-center justify-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => openLeadDrawer(lead.id)}
                          className="p-1.5 rounded-lg hover:bg-black/10 cursor-pointer"
                          title="Open profile drawer"
                        >
                          <Eye size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingLead(lead)}
                          className="p-1.5 rounded-lg hover:bg-black/10 cursor-pointer"
                          title="Edit lead"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTargetId(idStr)}
                          className="p-1.5 rounded-lg hover:bg-red-500/20 text-red-500 cursor-pointer"
                          title="Delete lead"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <LeadPagination
              pagination={data?.pagination}
              itemCount={leads.length}
              page={filters.page}
              onPageChange={(nextPage) => {
                clearLeadSelection();
                updateParams({ page: nextPage });
              }}
              disabled={isFetching}
            />
          </div>
        )}
      </div>

      <BulkActionsBar
        selectedIds={selectedLeadIds}
        labels={labels}
        assignees={assignees}
        onClearSelection={clearLeadSelection}
        onRequestBulkDelete={() => setShowBulkDeleteConfirm(true)}
      />

      {showAddModal && (
        <AddLeadModal
          defaultStatus={filterParams.status}
          defaultPipelineId={selectedPipelineId}
          onClose={() => setShowAddModal(false)}
          apiBasePath="/admin"
        />
      )}

      {editingLead && (
        <AddLeadModal
          defaultPipelineId={selectedPipelineId}
          lead={editingLead}
          onClose={() => setEditingLead(null)}
          apiBasePath="/admin"
        />
      )}

      <ConfirmDeleteModal
        isOpen={deleteTargetId !== null}
        onClose={() => setDeleteTargetId(null)}
        onConfirm={() => {
          if (deleteTargetId) void handleDeleteOne(deleteTargetId);
        }}
        title="Delete Lead"
        description="Are you sure you want to delete this lead? This action cannot be undone."
      />

      <ConfirmDeleteModal
        isOpen={showBulkDeleteConfirm}
        onClose={() => setShowBulkDeleteConfirm(false)}
        onConfirm={() => void handleBulkDelete()}
        title={`Delete ${selectedLeadIds.length} Lead${selectedLeadIds.length === 1 ? "" : "s"}`}
        description={`Are you sure you want to delete ${selectedLeadIds.length} selected lead${selectedLeadIds.length === 1 ? "" : "s"}? This action cannot be undone.`}
      />
    </div>
  );
}
