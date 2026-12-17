"use client";

import { useState } from "react";
import { ArrowRightLeft, Trash2, UserCheck, X } from "lucide-react";
import { toast } from "sonner";
import type { CrmLabel } from "@/lib/api/crm";
import type { CrmAssignee } from "@/lib/api/crm";
import { useCrmPermissions } from "@/hooks/use-crm-permissions";
import { useBulkUpdateLeads } from "@/hooks/use-crm-timeline";
import { SearchableSelect } from "@/components/ui/searchable-select";

type BulkActionsBarProps = {
  selectedIds: string[];
  labels: CrmLabel[];
  assignees: CrmAssignee[];
  onClearSelection: () => void;
  onRequestBulkDelete: () => void;
};

export function BulkActionsBar({
  selectedIds,
  labels,
  assignees,
  onClearSelection,
  onRequestBulkDelete,
}: BulkActionsBarProps) {
  const { canReassignLeads, canBulkDelete } = useCrmPermissions();
  const bulkUpdate = useBulkUpdateLeads();
  const [stageVal, setStageVal] = useState<string>("");
  const [ownerVal, setOwnerVal] = useState<string>("");

  if (selectedIds.length === 0) return null;

  async function applyStage(nextStage: string) {
    if (!nextStage) return;
    try {
      await bulkUpdate.mutateAsync({ lead_ids: selectedIds, status: nextStage });
      toast.success(`Updated ${selectedIds.length} lead(s) to ${labels.find((s) => s.slug === nextStage)?.name ?? nextStage}`);
      setStageVal("");
      onClearSelection();
    } catch {
      toast.error("Bulk stage update failed");
    }
  }

  async function applyOwner(ownerIdStr: string) {
    if (!ownerIdStr || !canReassignLeads) return;
    try {
      await bulkUpdate.mutateAsync({
        lead_ids: selectedIds,
        assigned_to_user_id: Number(ownerIdStr),
      });
      toast.success(`Assigned ${selectedIds.length} lead(s)`);
      setOwnerVal("");
      onClearSelection();
    } catch {
      toast.error("Bulk assignment failed");
    }
  }

  return (
    <div className="fixed bottom-6 left-1/2 z-40 -translate-x-1/2 flex flex-wrap items-center gap-3 rounded-full border border-[#294f5d] bg-[#022228] px-5 py-2.5 text-white shadow-2xl">
      <span className="text-[12px] font-bold text-[#2ae9c9]">
        {selectedIds.length} selected
      </span>

      <div className="h-4 w-px bg-white/15" />

      {/* Bulk Stage Update */}
      <div className="flex items-center gap-1.5">
        <ArrowRightLeft size={13} className="text-white/70" />
        <SearchableSelect
          aria-label="Bulk update stage"
          variant="enterprise"
          value={stageVal}
          disabled={bulkUpdate.isPending}
          placeholder="Move Stage…"
          onChange={(val) => {
            setStageVal(val);
            if (val) void applyStage(val);
          }}
          options={labels.map((s) => ({ value: s.slug, label: s.name }))}
          className="rounded-full bg-[#123942] border border-[#294f5d] px-3 py-1 text-[11px] font-semibold text-white outline-none cursor-pointer [&>span]:text-white"
        />
      </div>

      {/* Bulk Assign Owner (RBAC-gated) */}
      {canReassignLeads && (
        <div className="flex items-center gap-1.5">
          <UserCheck size={13} className="text-white/70" />
          <SearchableSelect
            aria-label="Bulk assign owner"
            variant="enterprise"
            value={ownerVal}
            disabled={bulkUpdate.isPending}
            placeholder="Assign Owner…"
            onChange={(val) => {
              setOwnerVal(val);
              if (val) void applyOwner(val);
            }}
            options={assignees.map((a) => ({ value: String(a.id), label: a.name }))}
            className="rounded-full bg-[#123942] border border-[#294f5d] px-3 py-1 text-[11px] font-semibold text-white outline-none cursor-pointer [&>span]:text-white"
          />
        </div>
      )}

      {/* Bulk Delete (Admin-only) */}
      {canBulkDelete && (
        <button
          type="button"
          onClick={onRequestBulkDelete}
          className="inline-flex items-center gap-1.5 rounded-full bg-red-500/20 px-3 py-1 text-[11px] font-semibold text-red-300 hover:bg-red-500/30 transition-colors cursor-pointer"
        >
          <Trash2 size={12} />
          Delete
        </button>
      )}

      <button
        type="button"
        onClick={onClearSelection}
        aria-label="Clear selection"
        className="rounded-full p-1 text-white/60 hover:bg-white/10 hover:text-white cursor-pointer"
      >
        <X size={14} />
      </button>
    </div>
  );
}
