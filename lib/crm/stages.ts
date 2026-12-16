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

export const CRM_LEAD_SOURCES = [
  { id: "website", label: "Website" },
  { id: "social_media", label: "Social Media" },
  { id: "referral", label: "Referral" },
  { id: "manual", label: "Manual" },
  { id: "bulk_import", label: "Bulk Import" },
] as const;

export type CrmLeadSource = (typeof CRM_LEAD_SOURCES)[number]["id"];

/**
 * Where a lead came from, for filtering. Keys match the backend's source
 * filter (CrmLeadService::applySourceFilter), which also looks at how the
 * lead was captured, so imported website records are found correctly.
 */
export const CRM_SOURCE_FILTERS = [
  { id: "website", label: "Website (all forms)" },
  { id: "contact_form", label: "Website · Contact form" },
  { id: "consultation", label: "Website · Consultation" },
  { id: "funding_directory", label: "Website · Funding Directory" },
  { id: "noel54", label: "NOEL54 / BRN application" },
  { id: "event", label: "Event booking" },
  { id: "whatsapp", label: "WhatsApp" },
  { id: "referral", label: "Referral" },
  { id: "sales_engine", label: "Smart Leads" },
  { id: "social_listening", label: "Social Listening" },
  { id: "bulk_import", label: "Bulk import" },
  { id: "manual", label: "Added manually" },
] as const;

const RAW_SOURCE_LABELS: Record<string, string> = {
  noel54: "NOEL54 / BRN",
  event: "Event booking",
  whatsapp: "WhatsApp",
  funding_directory: "Funding Directory",
  smart_lead: "Smart Leads",
  sales_engine: "Smart Leads",
};

export function normalizeLeadSource(raw?: string | null): CrmLeadSource {
  const slug = (raw ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (slug === "website" || slug === "website_form" || slug === "web") return "website";
  if (slug === "social_media" || slug === "social_listening" || slug === "social") return "social_media";
  if (slug === "referral" || slug === "partner") return "referral";
  if (slug === "bulk_import" || slug === "import" || slug === "csv") return "bulk_import";
  return "manual";
}

export function getSourceLabel(raw?: string | null): string {
  const exact = RAW_SOURCE_LABELS[(raw ?? "").trim().toLowerCase()];
  if (exact) return exact;
  const normalized = normalizeLeadSource(raw);
  return CRM_LEAD_SOURCES.find((s) => s.id === normalized)?.label ?? "Manual";
}
