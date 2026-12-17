"use client";

import { useMemo } from "react";
import { Flame, Users } from "lucide-react";
import type { CrmAssignee, CrmLeadFilterParams } from "@/lib/api/crm";
import { CRM_SOURCE_FILTERS } from "@/lib/crm/stages";
import type { CrmUrlFilters } from "@/hooks/use-crm-url-filters";
import { SearchableSelect } from "@/components/ui/searchable-select";

const ROLE_LABELS: Record<CrmAssignee["role"], string> = {
  owner: "Admin",
  admin: "Supervisor",
  supervisor: "Supervisor",
  agent: "Staff",
};

const ENGINE_OPTIONS = [
  { value: "b2b_market_entry", label: "B2B Market Entry" },
  { value: "membership", label: "Membership" },
  { value: "paid_programmes", label: "Paid Programmes" },
];

const PRIORITY_OPTIONS = [
  { value: "urgent", label: "Urgent" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

const ADDED_OPTIONS = [
  { value: "7d", label: "Last 7 days", days: 7 },
  { value: "30d", label: "Last 30 days", days: 30 },
  { value: "90d", label: "Last 90 days", days: 90 },
  { value: "12m", label: "Last 12 months", days: 365 },
];

/** URL filters → the API filter params shared by the board, the list and the stats. */
export function toLeadFilterParams(
  filters: CrmUrlFilters,
  companyId: number | string,
): CrmLeadFilterParams {
  const added = ADDED_OPTIONS.find((o) => o.value === filters.added);
  let acquiredFrom: string | undefined;
  if (added) {
    const from = new Date();
    from.setHours(0, 0, 0, 0);
    from.setDate(from.getDate() - (added.days - 1));
    acquiredFrom = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, "0")}-${String(from.getDate()).padStart(2, "0")}`;
  }

  return {
    company_id: companyId,
    search: filters.search || undefined,
    source: filters.source !== "all" ? filters.source : undefined,
    assigned_to_user_id: filters.ownerId !== "all" ? filters.ownerId : undefined,
    engine: filters.engine !== "all" ? filters.engine : undefined,
    priority: filters.priority !== "all" ? (filters.priority as CrmLeadFilterParams["priority"]) : undefined,
    hot: filters.hot || undefined,
    acquired_from: acquiredFrom,
  };
}

export function countActiveFilters(filters: CrmUrlFilters): number {
  return [
    filters.source !== "all",
    filters.ownerId !== "all",
    filters.engine !== "all",
    filters.priority !== "all",
    filters.hot,
    filters.added !== "all",
  ].filter(Boolean).length;
}

const selectClass = "border border-gray-200 rounded-[10px] px-3 py-2 text-[12px] bg-white min-w-36";

/**
 * Filters for the CRM board and list. Every choice is sent to the server, so
 * the cards, the stage totals and the stat cards all show the same leads.
 */
export function CrmLeadFilters({
  filters,
  assignees,
  onChange,
  onClear,
  leading,
  trailing,
  compact = false,
}: {
  compact?: boolean;
  filters: CrmUrlFilters;
  assignees: CrmAssignee[];
  onChange: (patch: Record<string, string | null>) => void;
  onClear: () => void;
  /** Page-specific controls shown first (e.g. the list's stage select). */
  leading?: React.ReactNode;
  /** Page-specific controls shown before Clear (e.g. the list's sort). */
  trailing?: React.ReactNode;
}) {
  const teamOptions = useMemo(
    () => [
      { value: "all", label: "All team members" },
      { value: "none", label: "Unassigned" },
      ...assignees.map((a) => ({
        value: String(a.id),
        label: `${a.name} · ${ROLE_LABELS[a.role] ?? "Staff"}`,
      })),
    ],
    [assignees],
  );

  return (
    <div
      data-testid="crm-lead-filters"
      className="bg-white/95 rounded-[16px] border border-gray-100 p-3 flex flex-wrap items-center gap-2 text-[#070b16]"
    >
      {leading}
      <SearchableSelect
        value={filters.source}
        onChange={(val) => onChange({ source: val })}
        options={[{ value: "all", label: "All sources" }, ...CRM_SOURCE_FILTERS.map((s) => ({ value: s.id, label: s.label }))]}
        searchPlaceholder="Search sources..."
        className={selectClass}
      />
      {!compact && <SearchableSelect
        value={filters.ownerId}
        onChange={(val) => onChange({ ownerId: val })}
        options={teamOptions}
        searchPlaceholder="Search team members..."
        leftIcon={<Users size={13} className="text-gray-400" />}
        className={selectClass}
      />}
      <SearchableSelect
        value={filters.engine}
        onChange={(val) => onChange({ engine: val })}
        options={[{ value: "all", label: "All engines" }, ...ENGINE_OPTIONS]}
        className={selectClass}
      />
      <SearchableSelect
        value={filters.priority}
        onChange={(val) => onChange({ priority: val })}
        options={[{ value: "all", label: "Any priority" }, ...PRIORITY_OPTIONS]}
        className={selectClass}
      />
      {!compact && <SearchableSelect
        value={filters.added}
        onChange={(val) => onChange({ added: val })}
        options={[{ value: "all", label: "Added any time" }, ...ADDED_OPTIONS.map(({ value, label }) => ({ value, label: `Added · ${label}` }))]}
        className={selectClass}
      />}
      <button
        type="button"
        aria-pressed={filters.hot}
        onClick={() => onChange({ hot: filters.hot ? null : "1" })}
        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-[10px] text-[12px] font-medium border cursor-pointer transition-colors ${
          filters.hot ? "bg-orange-100 border-orange-200 text-orange-700" : "bg-white border-gray-200 text-gray-600 hover:border-gray-300"
        }`}
      >
        <Flame size={13} />
        Hot only
      </button>
      {trailing}
      <button
        type="button"
        onClick={onClear}
        className="px-3 py-2 border border-red-200 text-red-500 rounded-[10px] text-[12px] font-medium cursor-pointer"
      >
        Clear
      </button>
    </div>
  );
}
