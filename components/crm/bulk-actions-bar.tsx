"use client";

import { useState } from "react";
import { ArrowRightLeft, Trash2, UserCheck, X } from "lucide-react";
import { toast } from "sonner";
import { CRM_LEAD_STAGES, type CrmLeadStage } from "@/lib/crm/stages";
import type { CrmAssignee } from "@/lib/api/crm";
import { useCrmPermissions } from "@/hooks/use-crm-permissions";
import { useBulkUpdateLeads } from "@/hooks/use-crm-timeline";

type BulkActionsBarProps = {
  selectedIds: string[];
  assignees: CrmAssignee[];
  onClearSelection: () => void;
  onRequestBulkDelete: () => void;
};

export function BulkActionsBar({
  selectedIds,
  assignees,
  onClearSelection,
  onRequestBulkDelete,
}: BulkActionsBarProps) {
  const { canReassignLeads, canBulkDelete } = useCrmPermissions();
  const bulkUpdate = useBulkUpdateLeads();
  const [stageVal, setStageVal] = useState<string>("");
  const [ownerVal, setOwnerVal] = useState<string>("");

  if (selectedIds.length === 0) return null;

  async function applyStage(nextStage: CrmLeadStage) {
    if (!nextStage) return;
    try {
      await bulkUpdate.mutateAsync({ lead_ids: selectedIds, status: nextStage });
      toast.success(`Updated ${selectedIds.length} lead(s) to ${CRM_LEAD_STAGES.find((s) => s.id === nextStage)?.label}`);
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
        <select
          aria-label="Bulk update stage"
          value={stageVal}
          disabled={bulkUpdate.isPending}
          onChange={(e) => {
            const val = e.target.value as CrmLeadStage;
            setStageVal(val);
            if (val) void applyStage(val);
          }}
          className="rounded-full bg-[#123942] border border-[#294f5d] px-3 py-1 text-[11px] font-semibold text-white outline-none cursor-pointer"
        >
          <option value="">Move Stage…</option>
          {CRM_LEAD_STAGES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {/* Bulk Assign Owner (RBAC-gated) */}
      {canReassignLeads && (
        <div className="flex items-center gap-1.5">
          <UserCheck size={13} className="text-white/70" />
          <select
            aria-label="Bulk assign owner"
            value={ownerVal}
            disabled={bulkUpdate.isPending}
            onChange={(e) => {
              const val = e.target.value;
              setOwnerVal(val);
              if (val) void applyOwner(val);
            }}
            className="rounded-full bg-[#123942] border border-[#294f5d] px-3 py-1 text-[11px] font-semibold text-white outline-none cursor-pointer"
          >
            <option value="">Assign Owner…</option>
            {assignees.map((a) => (
              <option key={a.id} value={String(a.id)}>
                {a.name}
              </option>
            ))}
          </select>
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
