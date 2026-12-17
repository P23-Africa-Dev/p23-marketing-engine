/**
 * Customers API contract (backend: app/Http/Controllers/Api/V1/CustomerController.php)
 * and the view model the Customers page renders.
 *
 * The API returns raw values (slugs, ISO dates, GBP numbers); everything
 * display-only (labels, colours, initials, relative times) is derived here.
 */

export type CustomerEngineSlug = "b2b_market_entry" | "membership" | "paid_programmes";

export type CustomerEngine = "B2B Market Entry" | "Membership" | "Paid Programmes";

export type CustomerStatusSlug = "onboarding" | "active" | "renewal_due" | "at_risk" | "churned";

export type CustomerStatus = "Onboarding" | "Active" | "Renewal due" | "At risk" | "Churned";

export const ENGINE_LABELS: Record<CustomerEngineSlug, CustomerEngine> = {
  b2b_market_entry: "B2B Market Entry",
  membership: "Membership",
  paid_programmes: "Paid Programmes",
};

export const ENGINE_SLUGS: CustomerEngineSlug[] = ["b2b_market_entry", "membership", "paid_programmes"];

export const STATUS_LABELS: Record<CustomerStatusSlug, CustomerStatus> = {
  onboarding: "Onboarding",
  active: "Active",
  renewal_due: "Renewal due",
  at_risk: "At risk",
  churned: "Churned",
};

export const STATUS_SLUGS: CustomerStatusSlug[] = ["active", "renewal_due", "onboarding", "at_risk", "churned"];

export function engineSlugFromLabel(label: CustomerEngine): CustomerEngineSlug {
  return (Object.keys(ENGINE_LABELS) as CustomerEngineSlug[]).find((slug) => ENGINE_LABELS[slug] === label) ?? "b2b_market_entry";
}

// ---------------------------------------------------------------------------
// API shapes
// ---------------------------------------------------------------------------

export interface ApiCustomerOwner {
  id: number;
  name: string;
  email: string;
  avatar_url: string | null;
}

export interface ApiHealthComponent {
  key: string;
  label: string;
  score: number;
  max: number;
  detail: string;
}

export interface ApiHealthBreakdown {
  score: number;
  components: ApiHealthComponent[];
  penalties: Array<{ key: string; label: string; score: number }>;
}

export interface ApiCustomerEngagement {
  id: number;
  engine: CustomerEngineSlug;
  engine_label: string;
  product_name: string;
  tier: string | null;
  billing_type: "one_off" | "term" | "retainer";
  value: number | null;
  currency: string;
  value_gbp: number;
  starts_at: string | null;
  ends_at: string | null;
  status: "onboarding" | "active" | "completed" | "expired" | "cancelled";
  onboarding_steps_total: number;
  onboarding_steps_done: number;
  crm_lead_id: number | null;
  renewed_from_id: number | null;
  source: string;
  source_label: string;
}

export interface ApiCustomerContact {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  role: string | null;
  is_primary: boolean;
  email_opt_out: boolean;
  source: string;
}

export interface ApiCustomer {
  id: number;
  name: string;
  industry: string | null;
  city: string | null;
  country: string | null;
  website: string | null;
  domain: string | null;
  email: string | null;
  phone: string | null;
  primary_engine: CustomerEngineSlug | null;
  engines: CustomerEngineSlug[];
  lifetime_value_gbp: number;
  ltv_90d_gbp: number;
  health_score: number;
  status: CustomerStatusSlug;
  status_label: CustomerStatus | null;
  pinned_status: CustomerStatusSlug | null;
  pinned_status_reason: string | null;
  owner: ApiCustomerOwner | null;
  customer_since: string | null;
  last_activity_at: string | null;
  deals_won: number;
  open_opps: number;
  next_renewal_at: string | null;
  source_crm_lead_id: number | null;
  created_at: string | null;
  updated_at: string | null;
  // Detail only
  health_breakdown?: ApiHealthBreakdown | null;
  health_computed_at?: string | null;
  engagements?: ApiCustomerEngagement[];
  contacts?: ApiCustomerContact[];
  email_lead_id?: number | null;
}

export interface CustomersFacets {
  engines: { all: number } & Record<CustomerEngineSlug, number>;
  statuses: Record<CustomerStatusSlug, number>;
  countries: string[];
}

export interface CustomersPagination {
  per_page: number;
  current_page: number;
  last_page: number;
  total: number;
  from: number | null;
  to: number | null;
}

export interface CustomersListResponse {
  items: ApiCustomer[];
  pagination: CustomersPagination;
  facets: CustomersFacets;
}

export interface CustomersListFilters {
  engine?: CustomerEngineSlug;
  status?: CustomerStatusSlug;
  country?: string;
  owner_id?: number;
  q?: string;
  sort?: string;
  include_churned?: boolean;
  page?: number;
  per_page?: number;
}

export interface CustomersOverview {
  period_days: number;
  total_customers: { value: number; delta_percent: number | null; new_this_period: number };
  active_accounts: { value: number; delta_percent: number | null; share_percent: number };
  avg_lifetime_value: { value_gbp: number; delta_percent: number | null };
  churn_rate: { value_percent: number; previous_percent: number; delta_points: number; churned_this_period: number };
  status_counts: Record<CustomerStatusSlug, number>;
  engine_counts: { all: number } & Record<CustomerEngineSlug, number>;
  engines: Array<{ slug: CustomerEngineSlug; label: string; color: string }>;
  /** ⓘ hint texts (backend CustomerMetricDefinitions), keyed e.g. "customers.total". */
  definitions?: Record<string, { what: string; how: string; note: string }>;
}

export interface ApiTimelineItem {
  id: string;
  kind: "customer" | "deal" | "email";
  type: string;
  title: string;
  subtitle: string | null;
  happened_at: string | null;
  actor: string | null;
  source: string;
  meta: Record<string, unknown> | null;
}

export interface CustomerTimelineResponse {
  items: ApiTimelineItem[];
  has_more: boolean;
}

export interface CreateCustomerPayload {
  name: string;
  industry?: string | null;
  city?: string | null;
  country?: string | null;
  website?: string | null;
  email?: string | null;
  owner_user_id?: number | null;
  engine: CustomerEngineSlug;
  product_name?: string | null;
  value?: number | null;
  currency?: string;
  contacts?: Array<{ name: string; email?: string | null; role?: string | null }>;
}

export interface CreateDealPayload {
  title: string;
  value?: number | null;
  currency?: string;
  engine?: CustomerEngineSlug;
  notes?: string | null;
}

export interface LogActivityPayload {
  type?: "note" | "call" | "meeting" | "email" | "task" | "qbr" | "event";
  title: string;
  body?: string | null;
}

export interface UpdateCustomerPayload {
  name?: string;
  industry?: string | null;
  city?: string | null;
  country?: string | null;
  website?: string | null;
  owner_user_id?: number | null;
  pinned_status?: CustomerStatusSlug | null;
  pinned_status_reason?: string | null;
}

export interface AudiencePreview {
  customers: number;
  recipients: number;
  excluded_opted_out: number;
  sample: Array<{ contact_id: number; customer_id: number; email: string; variables: Record<string, unknown> }>;
}

// ---------------------------------------------------------------------------
// View model (what customers-view.tsx renders)
// ---------------------------------------------------------------------------

export interface CustomerOwner {
  id: number | null;
  initials: string;
  name: string;
  bg: string;
  text: string;
}

export interface CustomerTimelineItem {
  id: string;
  title: string;
  subtitle: string;
  relativeTime: string;
  dotColor: string;
}

export interface CustomerContact {
  id: number;
  initials: string;
  name: string;
  role: string;
  email: string | null;
  emailOptOut: boolean;
  avatarBg: string;
  avatarText: string;
}

export interface CustomerRecord {
  id: number;
  initials: string;
  avatarBg: string;
  avatarText: string;
  name: string;
  industry: string;
  city: string;
  country: string;
  sinceLabel: string;
  primaryEngine: CustomerEngine | null;
  engines: CustomerEngine[];
  lifetimeValueGbp: number;
  lifetimeValueFormatted: string;
  ltvDelta90dFormatted: string;
  healthScore: number;
  healthBreakdown: ApiHealthBreakdown | null;
  status: CustomerStatus;
  statusSlug: CustomerStatusSlug;
  pinnedReason: string | null;
  owner: CustomerOwner;
  lastActivity: string;
  dealsWon: number;
  openOpps: number;
  nextRenewalLabel: string | null;
  timeline: CustomerTimelineItem[];
  contacts: CustomerContact[];
  engagements: ApiCustomerEngagement[];
  emailLeadId: number | null;
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

const AVATAR_PALETTE: Array<[string, string]> = [
  ["#ddd6fe", "#3730a3"],
  ["#99f6e4", "#115e59"],
  ["#fde68a", "#78350f"],
  ["#bae6fd", "#0c4a6e"],
  ["#f5d0fe", "#701a75"],
  ["#bbf7d0", "#14532d"],
  ["#fed7aa", "#9a3412"],
  ["#fecdd3", "#9f1239"],
];

export function avatarColors(seed: string | number): { bg: string; text: string } {
  const str = String(seed);
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  const [bg, text] = AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
  return { bg, text };
}

export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export function formatGbp(value: number): string {
  return `£${Math.round(value).toLocaleString("en-GB")}`;
}

export function formatCompactNumber(value: number): string {
  return value.toLocaleString("en-US");
}

/** "2h ago", "3d ago", "Just now" (long) or "2h", "3d" (short). */
export function relativeTime(iso: string | null | undefined, short = false, now: Date = new Date()): string {
  if (!iso) return short ? "—" : "No activity";
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "—";
  const diff = Math.max(0, now.getTime() - then);
  const minutes = Math.floor(diff / 60000);
  const unit = (value: number, suffix: string) => (short ? `${value}${suffix}` : `${value}${suffix} ago`);
  if (minutes < 1) return short ? "now" : "Just now";
  if (minutes < 60) return unit(minutes, "m");
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return unit(hours, "h");
  const days = Math.floor(hours / 24);
  if (days < 7) return unit(days, "d");
  const weeks = Math.floor(days / 7);
  if (days < 60) return unit(weeks, "w");
  const months = Math.floor(days / 30);
  if (months < 12) return unit(months, "mo");
  return unit(Math.floor(days / 365), "y");
}

export function monthYear(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

const TIMELINE_COLORS: Record<string, string> = {
  conversion: "#8b5cf6",
  deal: "#8b5cf6",
  renewal: "#14b8a6",
  meeting: "#0ea5e9",
  call: "#0ea5e9",
  qbr: "#0ea5e9",
  event: "#f59e0b",
  feedback: "#f59e0b",
  enquiry: "#ec4899",
  email_sent: "#64748b",
  email_received: "#22c55e",
  status_change: "#ef4444",
  deal_reopened: "#ef4444",
  task: "#f97316",
};

export function toTimelineItem(item: ApiTimelineItem, now: Date = new Date()): CustomerTimelineItem {
  return {
    id: item.id,
    title: item.title,
    subtitle: item.subtitle ?? (item.actor ? `Logged by ${item.actor}` : ""),
    relativeTime: relativeTime(item.happened_at, true, now),
    dotColor: TIMELINE_COLORS[item.type] ?? "#14b8a6",
  };
}

export function toCustomerRecord(
  customer: ApiCustomer,
  timeline: ApiTimelineItem[] = [],
  now: Date = new Date(),
): CustomerRecord {
  const colors = avatarColors(customer.id);
  const ownerName = customer.owner?.name ?? "Unassigned";
  const ownerColors = avatarColors(customer.owner?.id ?? "none");
  const ltv90 = customer.ltv_90d_gbp ?? 0;

  return {
    id: customer.id,
    initials: initialsOf(customer.name),
    avatarBg: colors.bg,
    avatarText: colors.text,
    name: customer.name,
    industry: customer.industry ?? "—",
    city: customer.city ?? "",
    country: customer.country ?? "—",
    sinceLabel: monthYear(customer.customer_since),
    primaryEngine: customer.primary_engine ? ENGINE_LABELS[customer.primary_engine] : null,
    engines: (customer.engines ?? []).map((slug) => ENGINE_LABELS[slug]).filter(Boolean),
    lifetimeValueGbp: customer.lifetime_value_gbp,
    lifetimeValueFormatted: formatGbp(customer.lifetime_value_gbp),
    ltvDelta90dFormatted: ltv90 > 0 ? `+${formatGbp(ltv90)} in the last 90 days` : "No new revenue in the last 90 days",
    healthScore: customer.health_score,
    healthBreakdown: customer.health_breakdown ?? null,
    status: STATUS_LABELS[customer.status] ?? "Active",
    statusSlug: customer.status,
    pinnedReason: customer.pinned_status ? customer.pinned_status_reason ?? "Pinned by a manager" : null,
    owner: {
      id: customer.owner?.id ?? null,
      initials: customer.owner ? initialsOf(ownerName) : "—",
      name: ownerName,
      bg: ownerColors.bg,
      text: ownerColors.text,
    },
    lastActivity: relativeTime(customer.last_activity_at, false, now),
    dealsWon: customer.deals_won,
    openOpps: customer.open_opps,
    nextRenewalLabel: customer.next_renewal_at
      ? `Renews ${new Date(customer.next_renewal_at).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" })}`
      : null,
    timeline: timeline.map((item) => toTimelineItem(item, now)),
    contacts: (customer.contacts ?? []).map((contact) => {
      const c = avatarColors(contact.email ?? contact.name);
      return {
        id: contact.id,
        initials: initialsOf(contact.name),
        name: contact.name,
        role: [contact.role, contact.is_primary ? "Primary" : null].filter(Boolean).join(" · ") || "Contact",
        email: contact.email,
        emailOptOut: contact.email_opt_out,
        avatarBg: c.bg,
        avatarText: c.text,
      };
    }),
    engagements: customer.engagements ?? [],
    emailLeadId: customer.email_lead_id ?? null,
  };
}

export function formatDeltaPercent(delta: number | null | undefined): { arrow: "↑" | "↓" | ""; text: string } {
  if (delta === null || delta === undefined) return { arrow: "", text: "—" };
  if (delta === 0) return { arrow: "", text: "0%" };
  return { arrow: delta > 0 ? "↑" : "↓", text: `${Math.abs(delta)}%` };
}
