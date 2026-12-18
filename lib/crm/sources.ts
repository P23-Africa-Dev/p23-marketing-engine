/**
 * Where a CRM lead came from. The backend works this out for every lead
 * (App\Support\Crm\LeadOrigin) and sends it as `origin` / `origin_label`, so
 * the add form, lead details, lead lists, filters and analytics all show the
 * same thing. LEAD_SOURCES is that list (GET /crm/leads/sources serves it
 * with counts); keep it in step with LeadOrigin::ORIGINS.
 *
 * Channel is separate: the medium the person used (website, LinkedIn,
 * WhatsApp...), not where the lead came from.
 */

export type LeadSourceOption = {
  key: string;
  label: string;
  how?: string;
  /** A person may pick it when adding or editing a lead by hand. */
  manual: boolean;
  group?: string;
  count?: number;
};

export const LEAD_SOURCES: LeadSourceOption[] = [
  { key: "website_contact", label: "Website · Contact form", manual: false, group: "website" },
  { key: "website_assessment", label: "Website · Readiness assessment", manual: false, group: "website" },
  { key: "website_unfinished", label: "Website · Unfinished form", manual: false, group: "website" },
  { key: "website_consultation", label: "Website · Consultation", manual: false, group: "website" },
  { key: "funding_directory", label: "Website · Funding Directory", manual: false, group: "website" },
  { key: "website_other", label: "Website · Other", manual: true, group: "website" },
  { key: "noel54", label: "NOEL54 / BRN application", manual: false, group: "partnerships" },
  { key: "event", label: "Event booking", manual: false, group: "events" },
  { key: "whatsapp", label: "WhatsApp", manual: false, group: "direct" },
  { key: "smart_leads", label: "Smart Leads", manual: false, group: "prospecting" },
  { key: "social_listening", label: "Social Listening", manual: false, group: "prospecting" },
  { key: "customer_expansion", label: "Existing customer", manual: false, group: "customers" },
  { key: "referral", label: "Referral", manual: true, group: "direct" },
  { key: "cold_outreach", label: "Cold outreach", manual: true, group: "prospecting" },
  { key: "import", label: "Bulk import", manual: false, group: "other" },
  { key: "manual", label: "Added manually", manual: true, group: "other" },
];

/** Filter-only choices that cover several sources. */
export const LEAD_SOURCE_GROUPS: Array<{ key: string; label: string; count?: number }> = [
  { key: "website", label: "Website (all forms)" },
];

/** The sources a person can choose when adding or editing a lead by hand. */
export const MANUAL_LEAD_SOURCES = LEAD_SOURCES.filter((s) => s.manual);

const LABELS = new Map(LEAD_SOURCES.map((s) => [s.key, s.label]));

export function leadSourceLabel(lead?: { origin?: string | null; origin_label?: string | null } | null): string {
  if (lead?.origin_label) return lead.origin_label;
  return LABELS.get(lead?.origin ?? "") ?? "Added manually";
}

/** The medium the person used to reach P23. One list for every form. */
export const LEAD_CHANNELS = [
  { value: "website", label: "Website" },
  { value: "email", label: "Email" },
  { value: "phone", label: "Phone call" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "linkedin", label: "LinkedIn" },
  { value: "instagram", label: "Instagram" },
  { value: "facebook", label: "Facebook" },
  { value: "x", label: "X (Twitter)" },
  { value: "youtube", label: "YouTube" },
  { value: "tiktok", label: "TikTok" },
  { value: "google", label: "Google search" },
  { value: "in_person", label: "In person / event" },
  { value: "other", label: "Other" },
];

export function leadChannelLabel(channel?: string | null): string {
  if (!channel || channel === "unknown") return "Not recorded";
  return LEAD_CHANNELS.find((c) => c.value === channel)?.label ?? channel.replace(/_/g, " ");
}
