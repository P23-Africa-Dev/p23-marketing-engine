import { LEAD_SOURCES, LEAD_SOURCE_GROUPS, MANUAL_LEAD_SOURCES } from "@/lib/crm/sources";

export const CRM_LEAD_STAGES = [
  { id: "new", label: "New", color: "#2563EB", shortLabel: "New" },
  { id: "contacted", label: "Contacted", color: "#E879A0", shortLabel: "Contacted" },
  { id: "qualified", label: "Qualified", color: "#10B981", shortLabel: "Qualified" },
  { id: "proposal_sent", label: "Proposal Sent", color: "#F59E0B", shortLabel: "Proposal" },
  { id: "converted", label: "Converted", color: "#16A34A", shortLabel: "Converted" },
  { id: "lost", label: "Lost", color: "#EF4444", shortLabel: "Lost" },
] as const;

export type CrmLeadStage = (typeof CRM_LEAD_STAGES)[number]["id"];

export const CRM_STAGE_MAP = new Map<CrmLeadStage, (typeof CRM_LEAD_STAGES)[number]>(
  CRM_LEAD_STAGES.map((stage) => [stage.id, stage]),
);

/**
 * Normalize legacy or backend stage slugs into one of the 6 canonical MVP stages.
 */
export function normalizeLeadStage(raw?: string | null): CrmLeadStage {
  const slug = (raw ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (slug === "new" || slug === "newly_lead" || slug === "new_lead" || slug === "") return "new";
  if (slug === "contacted") return "contacted";
  if (slug === "qualified") return "qualified";
  if (slug === "proposal_sent" || slug === "proposal" || slug === "engaged" || slug === "negotiation") {
    return "proposal_sent";
  }
  if (slug === "converted" || slug === "won" || slug === "closed_won") return "converted";
  if (slug === "lost" || slug === "closed_lost" || slug === "disqualified") return "lost";
  return "new";
}

export function getStageMeta(raw?: string | null) {
  const stage = normalizeLeadStage(raw);
  return CRM_STAGE_MAP.get(stage) ?? CRM_LEAD_STAGES[0];
}

/**
 * Lead sources now live in lib/crm/sources.ts (one list, matching the
 * backend's LeadOrigin). These names are kept for older imports.
 */
export const CRM_LEAD_SOURCES = MANUAL_LEAD_SOURCES.map((s) => ({ id: s.key, label: s.label }));

/** Filter choices: the website group, then every source. */
export const CRM_SOURCE_FILTERS = [
  ...LEAD_SOURCE_GROUPS.map((g) => ({ id: g.key, label: g.label })),
  ...LEAD_SOURCES.map((s) => ({ id: s.key, label: s.label })),
];

/** Mock data only: a rough origin for a raw source. Real leads carry `origin` from the backend. */
export function normalizeLeadSource(raw?: string | null): string {
  const slug = (raw ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  return LEAD_SOURCES.some((s) => s.key === slug) ? slug : "manual";
}
