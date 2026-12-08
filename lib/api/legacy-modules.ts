import { marketingDownload, marketingFormRequest, marketingRequest } from "@/lib/api/marketing-engine";
import type { Paginated } from "@/lib/api/legacy";

/**
 * Legacy workspace — Events, Resource Hub, Ebooks, Consultations,
 * Click reports and the Expansion guide (old P23 Africa dashboard).
 */

export type Locale = "fr" | "de" | "nl";
export const TRANSLATION_LOCALES: Array<{ code: Locale; label: string }> = [
  { code: "fr", label: "French" },
  { code: "de", label: "German" },
  { code: "nl", label: "Dutch" },
];
export type Translations = Partial<Record<Locale, Record<string, string | null>>>;

type Message<T = undefined> = { message: string } & (T extends undefined ? object : { data: T });

/** Append a value to FormData using PHP-style keys (nested objects / arrays). */
export function appendForm(form: FormData, key: string, value: unknown) {
  if (value === undefined || value === null) return;
  if (value instanceof File) {
    form.append(key, value);
  } else if (Array.isArray(value)) {
    value.forEach((item) => appendForm(form, `${key}[]`, item));
  } else if (typeof value === "object") {
    Object.entries(value as Record<string, unknown>).forEach(([k, v]) => appendForm(form, `${key}[${k}]`, v));
  } else if (typeof value === "boolean") {
    form.append(key, value ? "1" : "0");
  } else {
    form.append(key, String(value));
  }
}

function toForm(values: Record<string, unknown>) {
  const form = new FormData();
  Object.entries(values).forEach(([k, v]) => appendForm(form, k, v));
  return form;
}

// ---- Events --------------------------------------------------------------------

export type EventVisibility = "public" | "private";
export type EventDisplay = "open_to_all" | "event_only" | "brn_only";

export const EVENT_DISPLAY_LABELS: Record<EventDisplay, string> = {
  open_to_all: "Open to all",
  event_only: "Events page only",
  brn_only: "BRN members only",
};

export type LegacyEvent = {
  id: number;
  title: string | null;
  slug: string | null;
  subtitle: string | null;
  image_url: string | null;
  link: string | null;
  event_date: string | null;
  event_time: string | null;
  starts_at: string | null;
  is_past: boolean;
  venue: string | null;
  visibility: EventVisibility | null;
  display: EventDisplay | null;
  booking_fields: string[];
  bookings_count?: number;
  feedback_count?: number;
  reminder_24hr_sent_at: string | null;
  reminder_15min_sent_at: string | null;
  created_at: string | null;
  updated_at: string | null;
  description?: string | null;
  translations?: Translations;
};

export type EventFilters = { period?: "upcoming" | "past" | ""; visibility?: EventVisibility | ""; search?: string; page?: number; per_page?: number };
export type EventStats = { total: number; upcoming: number; past: number; bookings: number; feedback: number };
export type BookingField = { field: string; label: string; required: boolean };
export type EventSeat = {
  id: number; seat_code: string | null; name: string | null; email: string | null; phone: string | null; job_title: string | null;
  organization: string | null; location: string | null; industry: string | null; expectations: string | null; referral_source: string | null; created_at: string | null;
};
export type EventFeedback = { id: number; email: string | null; rating: string | null; comments: string | null; created_at: string | null };
export type EventClicks = { filter: string; unique_clicks: number; mobile_clicks: number; desktop_clicks: number; all_clicks: number };
export type EventHistory = {
  id: number; changed_fields: string[]; old_values: Record<string, string>; new_values: Record<string, string>;
  notifications_requested: boolean; notified_attendees_count: number; created_at: string | null;
};

export type EventFormValues = {
  title: string;
  subtitle: string;
  description: string;
  link: string;
  event_date: string;
  event_time: string;
  venue: string;
  visibility?: EventVisibility;
  display: EventDisplay;
  booking_fields: string[];
  translations: Translations;
  image?: File | null;
  remove_image?: boolean;
  notify_attendees?: boolean;
};

export const listLegacyEvents = (filters: EventFilters) => marketingRequest<Paginated<LegacyEvent>>({ path: "/legacy/events", query: filters });
export const getLegacyEventStats = async () => (await marketingRequest<{ data: EventStats }>({ path: "/legacy/events/stats" })).data;
export const getLegacyBookingFields = async () => (await marketingRequest<{ data: BookingField[] }>({ path: "/legacy/events/booking-fields" })).data;
export const getLegacyEvent = async (id: number) => (await marketingRequest<{ data: LegacyEvent }>({ path: `/legacy/events/${id}` })).data;
export const listLegacyEventBookings = (id: number, query: { search?: string; page?: number; per_page?: number }) =>
  marketingRequest<Paginated<EventSeat>>({ path: `/legacy/events/${id}/bookings`, query });
export const exportLegacyEventBookings = (id: number) => marketingDownload(`/legacy/events/${id}/bookings/export`, undefined, "event-bookings.csv");
export const getLegacyEventFeedback = (id: number) =>
  marketingRequest<{ data: EventFeedback[]; meta: { count: number; average_rating: number | null } }>({ path: `/legacy/events/${id}/feedback` });
export const getLegacyEventClicks = async (id: number, filter: string) =>
  (await marketingRequest<{ data: EventClicks }>({ path: `/legacy/events/${id}/clicks`, query: { filter } })).data;
export const getLegacyEventHistory = async (id: number) => (await marketingRequest<{ data: EventHistory[] }>({ path: `/legacy/events/${id}/history` })).data;

export function saveLegacyEvent(id: number | null, values: EventFormValues) {
  const { image, ...rest } = values;
  const form = toForm({ ...rest, link: rest.link || undefined, subtitle: rest.subtitle || undefined });
  if (image) form.append("image", image);
  return marketingFormRequest<Message<LegacyEvent> & { notified?: number }>(id ? `/legacy/events/${id}` : "/legacy/events", form);
}
export const deleteLegacyEvent = (id: number) => marketingRequest<Message>({ method: "DELETE", path: `/legacy/events/${id}` });
export const sendLegacyEventReminder = (id: number, type: "24hr" | "15min") =>
  marketingRequest<Message<LegacyEvent>>({ method: "POST", path: `/legacy/events/${id}/send-reminder`, body: { type } });
export const sendLegacyEventFeedback = (id: number) => marketingRequest<Message>({ method: "POST", path: `/legacy/events/${id}/send-feedback` });

// ---- Resource hub ------------------------------------------------------------------

export type LegacyBlog = {
  id: number; title: string | null; slug: string | null; subtitle: string | null; image_url: string | null; pdf_url: string | null;
  category_id: number | null; category_name: string | null; created_at: string | null; updated_at: string | null;
  content_1?: string | null; content_2?: string | null; translations?: Translations;
};
export type LegacyCategory = { id: number; name: string | null; description: string | null; translations: Translations; created_at: string | null; blogs_count?: number };
export type BlogFilters = { search?: string; category_id?: number | ""; page?: number; per_page?: number };
export type BlogFormValues = {
  title: string; subtitle: string; content_1: string; content_2: string; category_id: number | ""; created_at: string;
  translations: Translations; image?: File | null; pdf?: File | null; remove_image?: boolean; remove_pdf?: boolean;
};
export type CategoryFormValues = { name: string; description: string; translations: Translations };

export const listLegacyBlogs = (filters: BlogFilters) => marketingRequest<Paginated<LegacyBlog>>({ path: "/legacy/resource-hub/blogs", query: filters });
export const getLegacyBlog = async (id: number) => (await marketingRequest<{ data: LegacyBlog }>({ path: `/legacy/resource-hub/blogs/${id}` })).data;
export function saveLegacyBlog(id: number | null, values: BlogFormValues) {
  const { image, pdf, ...rest } = values;
  const form = toForm({ ...rest, category_id: rest.category_id || undefined, created_at: rest.created_at || undefined });
  if (image) form.append("image", image);
  if (pdf) form.append("pdf", pdf);
  return marketingFormRequest<Message<LegacyBlog>>(id ? `/legacy/resource-hub/blogs/${id}` : "/legacy/resource-hub/blogs", form);
}
export const deleteLegacyBlog = (id: number) => marketingRequest<Message>({ method: "DELETE", path: `/legacy/resource-hub/blogs/${id}` });
export const listLegacyCategories = async () => (await marketingRequest<{ data: LegacyCategory[] }>({ path: "/legacy/resource-hub/categories" })).data;
export const saveLegacyCategory = (id: number | null, values: CategoryFormValues) =>
  marketingRequest<Message<LegacyCategory>>({ method: "POST", path: id ? `/legacy/resource-hub/categories/${id}` : "/legacy/resource-hub/categories", body: values });
export const deleteLegacyCategory = (id: number) => marketingRequest<Message>({ method: "DELETE", path: `/legacy/resource-hub/categories/${id}` });

// ---- Ebooks --------------------------------------------------------------------

export type EbookType = "playbook" | "sales-book" | "ultimate-funding";
export const EBOOK_TYPES: Array<{ value: EbookType; label: string; restricted?: boolean }> = [
  { value: "playbook", label: "Founders Playbook" },
  { value: "sales-book", label: "Funding Readiness Guide" },
  { value: "ultimate-funding", label: "Ultimate Funding Playbook", restricted: true },
];
export type EbookStats = {
  playbook_downloads: number; sales_book_downloads: number; sales_book_pending_emails: number; ultimate_funding_downloads: number;
  ultimate_funding_paid: number; total_revenue: number; total_downloads: number;
};
export type EbookDownload = {
  id: number; name: string | null; email: string | null; company: string | null; phone?: string | null; country?: string | null;
  payment_completed?: boolean; payment_status?: string | null; payment_reference?: string | null; amount_paid?: number | null; payment_date?: string | null;
  email_sent_at: string | null; created_at: string | null;
};
export type EbookFilters = { search?: string; status?: "" | "paid" | "unpaid" | "email_pending" | "email_sent"; page?: number; per_page?: number };

export const getLegacyEbookStats = async () => (await marketingRequest<{ data: EbookStats }>({ path: "/legacy/ebooks/stats" })).data;
export const listLegacyEbooks = (type: EbookType, filters: EbookFilters) => marketingRequest<Paginated<EbookDownload>>({ path: `/legacy/ebooks/${type}`, query: filters });
export const exportLegacyEbooks = (type: EbookType, filters: EbookFilters) =>
  marketingDownload(`/legacy/ebooks/${type}/export`, { search: filters.search, status: filters.status }, `${type}-downloads.csv`);
export const deleteLegacyEbook = (type: EbookType, id: number) => marketingRequest<Message>({ method: "DELETE", path: `/legacy/ebooks/${type}/${id}` });
export const updateLegacySalesBookPhone = (id: number, phone: string) =>
  marketingRequest<Message<EbookDownload>>({ method: "POST", path: `/legacy/ebooks/sales-book/${id}/phone`, body: { phone } });
export const resendLegacySalesBookPending = () =>
  marketingRequest<Message<{ sent_count: number; failed_count: number; failed_emails: string[] }>>({ method: "POST", path: "/legacy/ebooks/sales-book/resend-pending", timeoutMs: 180000 });

// ---- Consultations -------------------------------------------------------------

export type ConsultationStage = "pending" | "payment_assistance" | "paid" | "scheduled";
export const CONSULTATION_STAGE_LABELS: Record<ConsultationStage, string> = {
  pending: "Awaiting payment",
  payment_assistance: "Payment help",
  paid: "Paid · to schedule",
  scheduled: "Scheduled",
};
export type LegacyConsultation = {
  id: number; name: string | null; email: string | null; phone: string | null; company: string | null; industry: string | null;
  status: string | null; stage: ConsultationStage; unread_messages_count: number; payment_assistance_requested_at: string | null;
  submitted_at: string | null; created_at: string | null;
};
export type ConsultationDetail = LegacyConsultation & {
  website_or_handle: string | null; business_description: string | null; selected_goals: string[]; selected_challenges: string[];
  desired_outcomes: string | null; payment_assistance_note: string | null; payment_assistance_admin_note: string | null; locale: string | null;
  payments: Array<{ id: number; method: string | null; reference: string | null; amount: number | null; currency: string | null; status: string | null; notes: string | null; paid_at: string | null }>;
  sessions: Array<{ id: number; session_date: string | null; session_time: string | null; timezone: string | null; meet_link: string | null; calendar_link: string | null; status: string | null }>;
  messages: Array<{ id: number; sender_type: "user" | "admin" | string; sender_name: string | null; sender_email: string | null; message: string | null; is_read: boolean; sent_at: string | null }>;
};
export type ConsultationStats = {
  total: number; pending: number; payment_assistance: number; paid: number; scheduled: number; today: number; last_30_days: number; unread_messages: number;
};
export type ConsultationFilters = { stage?: ConsultationStage | ""; search?: string; page?: number; per_page?: number };
type ConsultationResult = Message<ConsultationDetail> & { email_sent?: boolean; meet_link?: string | null };

export const listLegacyConsultations = (filters: ConsultationFilters) => marketingRequest<Paginated<LegacyConsultation>>({ path: "/legacy/consultations", query: filters });
export const getLegacyConsultationStats = async () => (await marketingRequest<{ data: ConsultationStats }>({ path: "/legacy/consultations/stats" })).data;
export const getLegacyConsultation = async (id: number) => (await marketingRequest<{ data: ConsultationDetail }>({ path: `/legacy/consultations/${id}` })).data;
export const replyLegacyConsultation = (id: number, message: string) =>
  marketingRequest<ConsultationResult>({ method: "POST", path: `/legacy/consultations/${id}/reply`, body: { message } });
export const markLegacyConsultationMessageRead = (id: number, messageId: number) =>
  marketingRequest<ConsultationResult>({ method: "POST", path: `/legacy/consultations/${id}/messages/${messageId}/read` });
export const sendLegacyPaymentInstructions = (id: number, instructions: string) =>
  marketingRequest<ConsultationResult>({ method: "POST", path: `/legacy/consultations/${id}/payment-instructions`, body: { instructions } });
export const markLegacyConsultationPaid = (id: number, body: { reference?: string; notes?: string }) =>
  marketingRequest<ConsultationResult>({ method: "POST", path: `/legacy/consultations/${id}/mark-paid`, body });
export const scheduleLegacyConsultation = (id: number, body: { session_date: string; session_time: string; timezone: string }) =>
  marketingRequest<ConsultationResult>({ method: "POST", path: `/legacy/consultations/${id}/schedule`, body, timeoutMs: 90000 });
export const deleteLegacyConsultation = (id: number) => marketingRequest<Message>({ method: "DELETE", path: `/legacy/consultations/${id}` });
export const bulkDeleteLegacyConsultations = (ids: number[]) =>
  marketingRequest<Message<{ deleted: number[] }>>({ method: "POST", path: "/legacy/consultations/bulk-delete", body: { ids } });

// ---- Analytics -----------------------------------------------------------------

export type AnalyticsPeriod = "all" | "today" | "yesterday" | "7days" | "30days" | "this_month" | "last_month" | "custom";
export const PERIOD_LABELS: Record<AnalyticsPeriod, string> = {
  all: "All time", today: "Today", yesterday: "Yesterday", "7days": "Last 7 days", "30days": "Last 30 days",
  this_month: "This month", last_month: "Last month", custom: "Custom range",
};
export type PeriodFilters = { period?: AnalyticsPeriod; start_date?: string; end_date?: string; page?: number; per_page?: number };
export type ClickFilters = PeriodFilters & { device_type?: string; country?: string; page_route?: string; browser?: string; search?: string };
export type PageVisit = {
  id: number; route_name: string | null; page_title: string | null; page_url: string | null; device_type: string | null; ip_address: string | null;
  browser: string | null; country: string | null; city: string | null; is_unique_visitor: boolean; created_at: string | null; type?: "visit" | "download";
};
export type ClickReport = {
  summary: { total_visits: number; unique_visitors: number; total_pages: number; avg_time_on_page: number | null };
  devices: Record<string, number>;
  top_pages: Array<{ route_name: string; page_title: string | null; total: number }>;
  top_countries: Array<{ country: string; total: number }>;
  top_cities: Array<{ city: string; country: string | null; total: number }>;
  browsers: Array<{ browser: string; total: number }>;
  daily: Array<{ date: string; total: number; unique: number }>;
  filters: { countries: string[]; device_types: string[]; page_routes: string[]; browsers: string[] };
  visits: Paginated<PageVisit>;
};
export type ExpansionReport = {
  summary: { visits: number; downloads: number; visit_countries: number; download_countries: number };
  countries: Array<{ country: string; visits: number; downloads: number }>;
  activity: Paginated<PageVisit>;
};

export const getLegacyClickReport = async (filters: ClickFilters) => (await marketingRequest<{ data: ClickReport }>({ path: "/legacy/clicks", query: filters })).data;
export const exportLegacyClicks = (filters: ClickFilters) => marketingDownload("/legacy/clicks/export", { ...filters, page: undefined }, "page-visits.csv");
export const backfillLegacyCountries = (limit = 50) =>
  marketingRequest<Message<{ processed: number; remaining: number | null }>>({ method: "POST", path: "/legacy/clicks/backfill-countries", body: { limit }, timeoutMs: 180000 });
export const getLegacyExpansionReport = async (filters: PeriodFilters) =>
  (await marketingRequest<{ data: ExpansionReport }>({ path: "/legacy/expansion-guide", query: filters })).data;
export const exportLegacyExpansion = (filters: PeriodFilters) =>
  marketingDownload("/legacy/expansion-guide/export", { ...filters, page: undefined }, "african-expansion-guide.csv");
