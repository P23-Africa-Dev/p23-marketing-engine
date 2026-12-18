import { marketingDownload, marketingRequest } from "@/lib/api/marketing-engine";

/**
 * Legacy workspace: data mirrored from the old P23 Africa website dashboard.
 * Ids are the old website's ids. Actions run on the old site via the bridge.
 */

export type Paginated<T> = {
  data: T[];
  meta: {
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
    from?: number | null;
    to?: number | null;
  };
};

// ---- Sync status -------------------------------------------------------------

export type LegacySyncStatus = {
  enabled: boolean;
  last_synced_at: string | null;
  has_errors: boolean;
  resources: Array<{
    resource: string;
    records: number;
    last_webhook_at: string | null;
    last_reconciled_at: string | null;
    last_backfill_at: string | null;
    last_error: string | null;
    last_error_at: string | null;
  }>;
};

export async function getLegacySyncStatus(): Promise<LegacySyncStatus> {
  return (await marketingRequest<{ data: LegacySyncStatus }>({ path: "/legacy/sync-status" })).data;
}

// ---- Contact submissions ----------------------------------------------------

export type ContactStatus = "draft" | "submitted";

export type LegacyContact = {
  id: number;
  name: string | null;
  company_name: string | null;
  email: string | null;
  phone: string | null;
  country_code: string | null;
  services: string[];
  message: string | null;
  budget_range: number | null;
  status: ContactStatus | string | null;
  locale: string | null;
  completion_percentage: number;
  email_sent_at: string | null;
  submitted_at: string | null;
  created_at: string | null;
  updated_at: string | null;
  synced_at: string | null;
  // detail only
  project_details?: Record<string, unknown>;
  ip_address?: string | null;
  user_agent?: string | null;
  session_id?: string | null;
  keystroke_count?: number | null;
  field_interactions?: unknown;
  draft_created_at?: string | null;
  last_activity_at?: string | null;
};

export type ContactFilters = {
  status?: ContactStatus | "";
  search?: string;
  date_from?: string;
  date_to?: string;
  service?: string;
  page?: number;
  per_page?: number;
};

export type ContactStats = {
  total_contacts: number;
  total_submitted: number;
  total_drafts: number;
  today_contacts: number;
  today_drafts: number;
  this_week_contacts: number;
  this_month_contacts: number;
  active_drafts: number;
  services: string[];
};

export function listLegacyContacts(filters: ContactFilters) {
  return marketingRequest<Paginated<LegacyContact>>({ path: "/legacy/contacts", query: filters });
}

export async function getLegacyContactStats(): Promise<ContactStats> {
  return (await marketingRequest<{ data: ContactStats }>({ path: "/legacy/contacts/stats" })).data;
}

export async function getLegacyContact(id: number): Promise<LegacyContact> {
  return (await marketingRequest<{ data: LegacyContact }>({ path: `/legacy/contacts/${id}` })).data;
}

export function deleteLegacyContact(id: number) {
  return marketingRequest<{ message: string }>({ method: "DELETE", path: `/legacy/contacts/${id}` });
}

export function bulkDeleteLegacyContacts(ids: number[]) {
  return marketingRequest<{ message: string; data: { deleted: number[] } }>({
    method: "POST",
    path: "/legacy/contacts/bulk-delete",
    body: { ids },
  });
}

export function exportLegacyContacts(filters: Omit<ContactFilters, "page" | "per_page">) {
  return marketingDownload("/legacy/contacts/export", filters, "contact-submissions.csv");
}

// ---- BRN applications -------------------------------------------------------

export type BrnStatus = "pending" | "approved" | "declined";
export type BrnTier = "silver" | "gold" | "platinum";

export const BRN_TIERS: BrnTier[] = ["silver", "gold", "platinum"];

export type LegacyBrn = {
  id: number;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  company_name: string | null;
  country: string | null;
  position: string | null;
  industry: string | null;
  status: BrnStatus | string;
  tier: BrnTier | null;
  tier_display: string | null;
  created_at: string | null;
  updated_at: string | null;
  synced_at: string | null;
  // detail only
  country_code?: string | null;
  linkedin?: string | null;
  website?: string | null;
  reg_number?: string | null;
  year_established?: number | null;
  years_of_operation?: string | null;
  annual_revenue?: string | null;
  number_of_employees?: string | null;
  categories?: string | null;
  offer_value?: string | null;
  selected_outcome?: string | null;
  goals?: string | null;
  b2b_interest?: string | null;
  locale?: string | null;
};

export type BrnFilters = {
  status?: BrnStatus | "";
  tier?: BrnTier | "";
  search?: string;
  page?: number;
  per_page?: number;
};

export type BrnStats = {
  total: number;
  pending: number;
  approved: number;
  declined: number;
  by_tier: Record<BrnTier, number>;
};

export type BrnActionResult = { message: string; email_sent: boolean; data: LegacyBrn };

export function listLegacyBrn(filters: BrnFilters) {
  return marketingRequest<Paginated<LegacyBrn>>({ path: "/legacy/brn", query: filters });
}

export async function getLegacyBrnStats(): Promise<BrnStats> {
  return (await marketingRequest<{ data: BrnStats }>({ path: "/legacy/brn/stats" })).data;
}

export async function getLegacyBrn(id: number): Promise<LegacyBrn> {
  return (await marketingRequest<{ data: LegacyBrn }>({ path: `/legacy/brn/${id}` })).data;
}

export function approveLegacyBrn(id: number, tier: BrnTier) {
  return marketingRequest<BrnActionResult>({ method: "POST", path: `/legacy/brn/${id}/approve`, body: { tier } });
}

export function declineLegacyBrn(id: number) {
  return marketingRequest<BrnActionResult>({ method: "POST", path: `/legacy/brn/${id}/decline` });
}

export function deleteLegacyBrn(id: number) {
  return marketingRequest<{ message: string }>({ method: "DELETE", path: `/legacy/brn/${id}` });
}

// ---- Readiness assessments ---------------------------------------------------

/** The website's four readiness tiers, lowest first (tier_name is stored in English). */
export const READINESS_TIERS = [
  { id: "tier1", name: "Early Exploration" },
  { id: "tier2", name: "Building Momentum" },
  { id: "tier3", name: "Almost Market-Ready" },
  { id: "tier4", name: "Ready to Execute" },
] as const;

export type ReadinessTierId = (typeof READINESS_TIERS)[number]["id"];

export type LegacyAssessmentCategory = {
  id: number | null;
  title: string | null;
  score: number | null;
  band: "red" | "amber" | "green" | string | null;
  headline: string | null;
  next_step: string | null;
};

export type LegacyAssessment = {
  id: number;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  company_name: string | null;
  role: string | null;
  industry: string | null;
  target_markets: string[];
  total_score: number | null;
  /** 42, or 36 when category 5 was marked not applicable. */
  max_score: number | null;
  percentage: number | null;
  cat5_na: boolean;
  tier_id: ReadinessTierId | string | null;
  tier_name: string | null;
  biggest_risk_category: string | null;
  locale: string | null;
  created_at: string | null;
  updated_at: string | null;
  synced_at: string | null;
  // detail only
  website?: string | null;
  expansion_plans?: string | null;
  category_scores?: Array<LegacyAssessmentCategory | null>;
  answers?: Record<string, number>;
  visitor_id?: string | null;
  visit_session_id?: string | null;
  ip_address?: string | null;
  user_agent?: string | null;
};

export type AssessmentFilters = {
  tier?: ReadinessTierId | "";
  search?: string;
  date_from?: string;
  date_to?: string;
  page?: number;
  per_page?: number;
};

export type AssessmentStats = {
  total: number;
  today: number;
  this_week: number;
  this_month: number;
  average_percentage: number | null;
  by_tier: Array<{ id: ReadinessTierId; name: string; count: number }>;
};

export function listLegacyAssessments(filters: AssessmentFilters) {
  return marketingRequest<Paginated<LegacyAssessment>>({ path: "/legacy/assessments", query: filters });
}

export async function getLegacyAssessmentStats(): Promise<AssessmentStats> {
  return (await marketingRequest<{ data: AssessmentStats }>({ path: "/legacy/assessments/stats" })).data;
}

export async function getLegacyAssessment(id: number): Promise<LegacyAssessment> {
  return (await marketingRequest<{ data: LegacyAssessment }>({ path: `/legacy/assessments/${id}` })).data;
}

export function exportLegacyAssessments(filters: Omit<AssessmentFilters, "page" | "per_page">) {
  return marketingDownload("/legacy/assessments/export", filters, "readiness-assessments.csv");
}

// ---- Unfinished website forms (Incomplete tabs) ------------------------------

export type IncompleteForm = "assessments" | "contacts";

export type IncompleteFormRow = {
  id: number;
  name: string | null;
  email: string | null;
  phone: string | null;
  company: string | null;
  status: "in_progress" | "submitted" | null;
  reachedStep: number;
  totalSteps: number;
  lastActivityAt: string | null;
  startedAt: string | null;
  followedUpAt: string | null;
  /** The CRM lead it became once abandoned (or merged into). */
  lead: { id: number; name: string | null } | null;
  questionsAnswered?: number;
  fields?: Array<{ label: string; value: string }>;
};

export type IncompleteFilters = {
  page?: number;
  per_page?: number;
  search?: string;
  status?: "in_progress" | "submitted" | "all";
};

export type IncompleteStats = {
  in_progress: number;
  with_email: number;
  this_week: number;
  became_leads: number;
  abandon_hours: number;
};

export function listIncompleteForms(form: IncompleteForm, filters: IncompleteFilters) {
  return marketingRequest<Paginated<IncompleteFormRow>>({ path: `/legacy/${form}/incomplete`, query: filters });
}

export async function getIncompleteStats(form: IncompleteForm): Promise<IncompleteStats> {
  return (await marketingRequest<{ data: IncompleteStats }>({ path: `/legacy/${form}/incomplete/stats` })).data;
}

export async function getIncompleteForm(form: IncompleteForm, id: number): Promise<IncompleteFormRow> {
  return (await marketingRequest<{ data: IncompleteFormRow }>({ path: `/legacy/${form}/incomplete/${id}` })).data;
}

export function exportIncompleteForms(form: IncompleteForm, filters: Omit<IncompleteFilters, "page" | "per_page">) {
  return marketingDownload(`/legacy/${form}/incomplete/export`, filters, `incomplete-${form}.csv`);
}
