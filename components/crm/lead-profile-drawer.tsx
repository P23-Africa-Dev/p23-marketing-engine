"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Briefcase,
  Building2,
  Calendar,
  CalendarClock,
  Clock,
  ExternalLink,
  Flame,
  Flag,
  Globe,
  Layers,
  Link2,
  Mail,
  MapPin,
  MessageSquareText,
  Pencil,
  Phone,
  Plus,
  Radio,
  Sparkles,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { differenceInDays, format, parseISO } from "date-fns";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { ErrorState } from "@/components/ui/error-state";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { EmailPanel } from "@/components/crm/email/email-panel";
import { WhatsAppPanel } from "@/components/crm/whatsapp/whatsapp-panel";
import { ActivityComposer } from "@/components/crm/activities/activity-composer";
import { ActivityTimeline } from "@/components/crm/activities/activity-timeline";
import { LeadReadinessCard } from "@/components/crm/lead-readiness-card";
import { useAuthStore } from "@/store/auth";
import { useCrmUiStore } from "@/store/crm-ui";
import { getActiveCompanyContext } from "@/lib/company-context";
import {
  useCrmAssignees,
  useCrmLabels,
  useCrmPipelines,
  useLead,
  useLeadFields,
  useUpdateLead,
} from "@/hooks/use-crm";
import { LeadCustomFieldsEditor } from "@/components/crm/lead-custom-fields-editor";
import { LeadFieldDialog } from "@/components/crm/lead-field-dialog";
import {
  formValuesFromLead,
  serializeCustomFields,
  validateCustomFieldValues,
  visibleLeadFieldsForDetail,
} from "@/lib/crm/custom-fields";
import { normalizeWebsite, parseProfileUrls } from "@/lib/crm/lead-fields";
import type {
  ApiLeadPriority,
  LeadApiItem,
  LeadContact,
  LeadCustomFields,
} from "@/lib/api/crm";
import type { ApiRequestError } from "@/lib/api/onboarding";
import { useLeadTimeline } from "@/hooks/use-crm-timeline";
import { useCrmUrlFilters } from "@/hooks/use-crm-url-filters";
import { useCrmPermissions } from "@/hooks/use-crm-permissions";
import { LEAD_CHANNELS, MANUAL_LEAD_SOURCES, leadChannelLabel, leadSourceLabel } from "@/lib/crm/sources";

const PRIORITY_OPTIONS: Array<{ value: ApiLeadPriority; label: string }> = [
  { value: "urgent", label: "Urgent" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

const PRIORITY_BADGE_STYLES: Record<string, string> = {
  urgent: "bg-rose-50 text-rose-700 border-rose-200",
  high: "bg-orange-50 text-orange-700 border-orange-200",
  medium: "bg-amber-50 text-amber-700 border-amber-200",
  low: "bg-slate-100 text-slate-600 border-slate-200",
};

const CURRENCY_OPTIONS = [
  { value: "GBP", label: "GBP (£)" },
  { value: "USD", label: "USD ($)" },
  { value: "EUR", label: "EUR (€)" },
  { value: "NGN", label: "NGN (₦)" },
  { value: "KES", label: "KES (KSh)" },
  { value: "GHS", label: "GHS (GH₵)" },
  { value: "ZAR", label: "ZAR (R)" },
  { value: "CAD", label: "CAD (C$)" },
  { value: "AUD", label: "AUD (A$)" },
  { value: "JPY", label: "JPY (¥)" },
];

type LeadDraft = {
  name: string;
  position: string;
  email: string;
  phone: string;
  location: string;
  company_name: string;
  company_email: string;
  website: string;
  profile_urls: string[];
  extra_contacts: LeadContact[];
  pipeline_id: string;
  source: string;
  channel: string;
  priority: ApiLeadPriority;
  budget_currency: string;
  budget_amount: string;
  next_action: string;
  last_interaction: string;
  last_interaction_at: string;
};

const INPUT_CLASS =
  "w-full rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-[12.5px] text-[#070b16] outline-none focus:border-[#022228] transition-colors placeholder:text-gray-400";

const SELECT_CLASS =
  "w-full rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-[12.5px] text-[#070b16] outline-none focus:border-[#022228] transition-colors cursor-pointer";

function computeDaysInStage(stageEnteredAt?: string | null, createdAt?: string | null): number {
  const ref = stageEnteredAt || createdAt;
  if (!ref) return 0;
  try {
    return Math.max(0, differenceInDays(new Date(), parseISO(ref)));
  } catch {
    return 0;
  }
}

function formatDate(value?: string | null, withTime = false): string {
  if (!value) return "—";
  try {
    return format(parseISO(value), withTime ? "MMM d, yyyy · HH:mm" : "MMM d, yyyy");
  } catch {
    return value;
  }
}

function toDateInputValue(value?: string | null): string {
  if (!value) return "";
  try {
    return format(parseISO(value), "yyyy-MM-dd");
  } catch {
    return value.slice(0, 10);
  }
}

function formatBudget(lead: LeadApiItem): string {
  if (lead.budget_amount == null && !lead.budget) return "—";
  if (lead.budget && lead.budget_amount == null) return lead.budget;
  const amount = Number(lead.budget_amount);
  if (Number.isNaN(amount)) return lead.budget ?? "—";
  const currency = lead.budget_currency || lead.pipeline?.currency_code || "GBP";
  try {
    return new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency,
      maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toLocaleString("en-GB")}`;
  }
}

function draftFromLead(lead: LeadApiItem): LeadDraft {
  const extraContacts = (lead.contacts ?? []).slice(1).map((c) => ({
    name: c.name ?? "",
    email: c.email ?? "",
    phone: c.phone ?? "",
    location: c.location ?? "",
  }));

  return {
    name: lead.name ?? "",
    position: lead.position ?? "",
    email: lead.email ?? "",
    phone: lead.phone ?? "",
    location: lead.location ?? "",
    company_name: lead.company_name ?? "",
    company_email: lead.company_email ?? "",
    website: lead.website ?? "",
    profile_urls: lead.profile_urls?.length ? [...lead.profile_urls] : [""],
    extra_contacts: extraContacts,
    pipeline_id: lead.pipeline_id ? String(lead.pipeline_id) : "",
    // Only a hand-picked source can be changed; "" = keep the current one.
    source: MANUAL_LEAD_SOURCES.some((s) => s.key === lead.origin) ? (lead.origin as string) : "",
    channel: lead.channel && lead.channel !== "unknown" ? lead.channel : "",
    priority: (lead.priority as ApiLeadPriority) ?? "medium",
    budget_currency: lead.budget_currency || lead.pipeline?.currency_code || "GBP",
    budget_amount: lead.budget_amount != null ? String(lead.budget_amount) : "",
    next_action: lead.next_action ?? "",
    last_interaction: lead.last_interaction ?? "",
    last_interaction_at: toDateInputValue(lead.last_interaction_at),
  };
}

function DetailRow({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-400 mb-0.5">
        <span className="text-gray-400 shrink-0">{icon}</span>
        <span>{label}</span>
      </div>
      <div className="text-[12.5px] font-medium text-[#070b16] break-words">{children}</div>
    </div>
  );
}

function formatHref(url: string): string {
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function LeadProfileDrawer() {
  const { filters, closeLeadDrawer } = useCrmUrlFilters();
  const leadId = filters.leadId;
  const user = useAuthStore((s) => s.user);
  const { apiCompanyId: companyId, role: companyRole } = getActiveCompanyContext(user);
  const { canReassignLeads, isManager } = useCrmPermissions();
  const requestComposerFocus = useCrmUiStore((s) => s.requestComposerFocus);

  const {
    data: lead,
    isLoading,
    isError,
    refetch,
  } = useLead(leadId ?? "", companyId ?? undefined, "/admin");

  const {
    data: timeline = [],
    isLoading: isTimelineLoading,
    isError: isTimelineError,
    refetch: refetchTimeline,
  } = useLeadTimeline(leadId);

  const { data: stages = [] } = useCrmLabels(leadId ? companyId ?? 1 : undefined);
  const { data: assignees = [] } = useCrmAssignees(companyId ?? undefined, "/admin");
  const { data: pipelines = [] } = useCrmPipelines(companyId ?? undefined, "/admin");
  const updateLead = useUpdateLead(undefined, "/admin");
  const { data: leadFields = [] } = useLeadFields(companyId ?? undefined, "/admin");

  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState<LeadDraft | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  // Custom lead fields
  const [sessionFieldIds, setSessionFieldIds] = useState<number[]>([]);
  const [showFieldDialog, setShowFieldDialog] = useState(false);
  const [customValues, setCustomValues] = useState<LeadCustomFields>({});
  const [customErrors, setCustomErrors] = useState<Record<string, string>>({});

  const visibleCustomFields = useMemo(
    () => (lead ? visibleLeadFieldsForDetail(leadFields, lead.custom_fields, sessionFieldIds) : []),
    [lead, leadFields, sessionFieldIds],
  );

  // ?tab=whatsapp (from a reply notification) opens the WhatsApp tab.
  const requestedTab = useSearchParams().get("tab");
  const [rightMode, setRightMode] = useState<"activity" | "email" | "whatsapp">(
    requestedTab === "whatsapp" ? "whatsapp" : "activity",
  );
  const tabRequestKey = `${leadId ?? ""}:${requestedTab ?? ""}`;
  const [seenTabRequest, setSeenTabRequest] = useState(tabRequestKey);
  if (seenTabRequest !== tabRequestKey) {
    setSeenTabRequest(tabRequestKey);
    if (requestedTab === "whatsapp") setRightMode("whatsapp");
    setIsEditing(false);
    setFormErrors({});
    setCustomErrors({});
    setSessionFieldIds([]);
  }

  const displayedCustomValues = useMemo(
    () => (isEditing ? customValues : lead ? formValuesFromLead(leadFields, lead.custom_fields) : {}),
    [isEditing, customValues, lead, leadFields],
  );

  function startEditing() {
    if (!lead) return;
    setDraft(draftFromLead(lead));
    setCustomValues(formValuesFromLead(leadFields, lead.custom_fields));
    setFormErrors({});
    setCustomErrors({});
    setIsEditing(true);
  }

  function cancelEditing() {
    if (lead) {
      setCustomValues(formValuesFromLead(leadFields, lead.custom_fields));
    }
    setDraft(null);
    setFormErrors({});
    setCustomErrors({});
    setIsEditing(false);
  }

  function handleClose() {
    setIsEditing(false);
    setDraft(null);
    setFormErrors({});
    setCustomErrors({});
    closeLeadDrawer();
  }

  function updateDraft<K extends keyof LeadDraft>(key: K, value: LeadDraft[K]) {
    setDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
    if (formErrors[key]) {
      setFormErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  }

  async function handleSaveAll(e: React.FormEvent) {
    e.preventDefault();
    if (!lead || !draft) return;

    const nextErrors: Record<string, string> = {};
    if (!draft.name.trim()) {
      nextErrors.name = "Lead name is required.";
    }
    const rawBudget = draft.budget_amount.trim().replace(/,/g, "");
    if (rawBudget && (Number.isNaN(Number(rawBudget)) || Number(rawBudget) < 0)) {
      nextErrors.budget_amount = "Enter a valid budget amount.";
    }

    const nextCustomErrors = validateCustomFieldValues(visibleCustomFields, customValues);
    setFormErrors(nextErrors);
    setCustomErrors(nextCustomErrors);
    if (Object.keys(nextErrors).length > 0 || Object.keys(nextCustomErrors).length > 0) {
      toast.error("Please check the highlighted fields.");
      return;
    }

    const cleanedProfileUrls = parseProfileUrls(draft.profile_urls);
    const primaryContact: LeadContact = {
      name: draft.name.trim(),
      email: draft.email.trim() || null,
      phone: draft.phone.trim() || null,
      location: draft.location.trim() || null,
      sort_order: 0,
    };
    const additionalContacts: LeadContact[] = draft.extra_contacts
      .filter((c) => c.name.trim() || c.email?.trim() || c.phone?.trim())
      .map((c, idx) => ({
        name: c.name.trim() || "Contact",
        email: c.email?.trim() || null,
        phone: c.phone?.trim() || null,
        location: c.location?.trim() || null,
        sort_order: idx + 1,
      }));

    try {
      await updateLead.mutateAsync({
        leadId: lead.id,
        payload: {
          company_id: companyId ?? lead.company_id ?? 1,
          pipeline_id: draft.pipeline_id ? Number(draft.pipeline_id) : undefined,
          name: primaryContact.name,
          email: primaryContact.email,
          phone: primaryContact.phone,
          location: primaryContact.location,
          contacts: [primaryContact, ...additionalContacts],
          company_name: draft.company_name.trim() || null,
          company_email: draft.company_email.trim() || null,
          website: draft.website.trim() ? normalizeWebsite(draft.website) : null,
          position: draft.position.trim() || null,
          profile_urls: cleanedProfileUrls.length > 0 ? cleanedProfileUrls : null,
          // Sent only when changed, so saving never rewrites where a lead came from.
          ...(draft.source && draft.source !== lead.origin ? { source: draft.source } : {}),
          ...(draft.channel !== (lead.channel && lead.channel !== "unknown" ? lead.channel : "") ? { channel: draft.channel || null } : {}),
          priority: draft.priority,
          budget_amount: rawBudget ? Number(rawBudget) : null,
          budget_currency: rawBudget ? draft.budget_currency : null,
          next_action: draft.next_action.trim() || null,
          last_interaction: draft.last_interaction.trim() || null,
          last_interaction_at: draft.last_interaction_at || null,
          custom_fields: serializeCustomFields(visibleCustomFields, customValues),
        },
      });
      toast.success("Lead updated");
      setIsEditing(false);
      setDraft(null);
      setFormErrors({});
      setCustomErrors({});
    } catch (error) {
      const apiErr = error as ApiRequestError;
      if (apiErr.errors) {
        const mapped: Record<string, string> = {};
        const mappedCustom: Record<string, string> = {};
        Object.entries(apiErr.errors).forEach(([key, messages]) => {
          const msg = messages?.[0];
          if (!msg) return;
          const customMatch = key.match(/^custom_fields\.(.+)$/);
          if (customMatch) {
            mappedCustom[customMatch[1]] = msg;
          } else {
            mapped[key] = msg;
          }
        });
        setFormErrors(mapped);
        setCustomErrors(mappedCustom);
      }
      toast.error(apiErr.message ?? "Could not update lead");
    }
  }

  async function handleStageChange(nextStage: string) {
    if (!lead || lead.status === nextStage) return;
    try {
      await updateLead.mutateAsync({
        leadId: lead.id,
        payload: {
          company_id: companyId ?? lead.company_id ?? 1,
          status: nextStage,
        },
      });
      toast.success(
        `Stage updated to ${stages.find((s) => s.slug === nextStage)?.name ?? nextStage}`,
      );
    } catch {
      toast.error("Stage transition failed");
    }
  }

  async function handleOwnerChange(ownerIdStr: string) {
    if (!lead || !canReassignLeads) return;
    const ownerId = ownerIdStr ? Number(ownerIdStr) : null;
    try {
      await updateLead.mutateAsync({
        leadId: lead.id,
        payload: {
          company_id: companyId ?? lead.company_id ?? 1,
          assigned_to_user_id: ownerId,
        },
      });
      toast.success("Owner updated");
    } catch {
      toast.error("Could not reassign lead");
    }
  }

  const currentStage = lead?.status;
  const currentStageIdx = stages.findIndex((s) => s.slug === currentStage);
  const daysInStage = computeDaysInStage(lead?.stage_entered_at, lead?.created_at);
  const channelLabel = leadChannelLabel(lead?.channel);
  const pipelineName =
    lead?.pipeline?.name ??
    pipelines.find((p) => p.id === lead?.pipeline_id)?.name ??
    "—";
  const priorityKey = (lead?.priority ?? "medium").toLowerCase();
  const priorityLabel =
    PRIORITY_OPTIONS.find((p) => p.value === priorityKey)?.label ??
    (lead?.priority ?? "Medium");
  const allInterests = useMemo(() => {
    if (!lead) return [];
    const seen = new Set<number>();
    const list: Array<{ id: number; name: string }> = [];
    if (lead.primary_interest) {
      seen.add(lead.primary_interest.id);
      list.push(lead.primary_interest);
    }
    for (const item of lead.interests ?? []) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        list.push(item);
      }
    }
    return list;
  }, [lead]);
  const extraContactsView = (lead?.contacts ?? []).slice(1);

  return (
    <SlideOverDrawer
      isOpen={Boolean(leadId)}
      onClose={handleClose}
      widthClassName="max-w-[1120px]"
      title={
        lead ? (
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-[18px] font-bold text-white truncate">
              {isEditing && draft ? draft.name || "Untitled lead" : lead.name}
            </span>
          </div>
        ) : (
          <span className="text-[16px] font-semibold">Lead Profile</span>
        )
      }
      subtitle={
        lead ? (
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <span>{lead.company_name || "No company"}</span>
            {lead.position ? (
              <>
                <span>·</span>
                <span>{lead.position}</span>
              </>
            ) : null}
            <span>·</span>
            <span>{daysInStage}d in stage</span>
            {lead.is_hot && (
              <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/20 px-2 py-0.5 text-[10px] font-semibold text-orange-300">
                <Flame size={11} />
                {lead.hot_trigger_reason || "Hot Lead"}
              </span>
            )}
            {lead.is_inactive && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                <Clock size={11} />
                Inactive 7+ days
              </span>
            )}
          </div>
        ) : undefined
      }
      headerActions={
        lead ? (
          <div className="flex items-center gap-2">
            {isEditing ? (
              <button
                type="button"
                onClick={cancelEditing}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-white/15 transition-colors cursor-pointer"
              >
                <X size={13} />
                Cancel
              </button>
            ) : (
              <button
                type="button"
                onClick={startEditing}
                aria-label="Edit lead"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-white/15 transition-colors cursor-pointer"
              >
                <Pencil size={12} />
                Edit
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setRightMode("activity");
                requestComposerFocus("follow_up");
              }}
              className="se-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-semibold cursor-pointer"
            >
              <CalendarClock size={13} />
              <span className="hidden sm:inline">Schedule Follow-Up</span>
            </button>
          </div>
        ) : undefined
      }
    >
      {isLoading ? (
        <div className="p-6 space-y-4 animate-pulse">
          <div className="h-10 rounded-xl bg-gray-100" />
          <div className="grid grid-cols-1 lg:grid-cols-[40%_60%] gap-6">
            <div className="space-y-3">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="h-12 rounded-xl bg-gray-100" />
              ))}
            </div>
            <div className="h-96 rounded-2xl bg-gray-100" />
          </div>
        </div>
      ) : isError || !lead ? (
        <div className="p-6">
          <ErrorState
            title="Could not load lead profile"
            description="This lead may have been deleted or you may not have access."
            onRetry={() => void refetch()}
          />
        </div>
      ) : (
        <div className="flex flex-1 flex-col min-h-0">
          {/* Stage Stepper + Owner Bar (fixed) */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 bg-gray-50/70 px-6 py-3 shrink-0">
            <div className="flex flex-wrap items-center gap-1.5">
              {stages.map((stage, idx) => {
                const isCurrent = stage.slug === currentStage;
                const isPast = idx < currentStageIdx && currentStage !== "lost";
                return (
                  <button
                    key={stage.id}
                    type="button"
                    onClick={() => void handleStageChange(stage.slug)}
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                      isCurrent
                        ? "text-white shadow-xs"
                        : isPast
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                          : "bg-white text-gray-600 border border-gray-200 hover:border-gray-300"
                    }`}
                    style={isCurrent ? { backgroundColor: stage.color } : undefined}
                  >
                    {stage.name}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center">
              {canReassignLeads ? (
                <SearchableSelect
                  value={lead.assigned_to_user_id ? String(lead.assigned_to_user_id) : ""}
                  onChange={(val) => void handleOwnerChange(val)}
                  aria-label="Assigned owner"
                  searchPlaceholder="Search team…"
                  options={[
                    { value: "", label: "Unassigned" },
                    ...assignees.map((a) => ({ value: String(a.id), label: a.name })),
                  ]}
                  className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[12px] font-medium text-[#070b16] min-w-40 cursor-pointer"
                />
              ) : (
                <span className="text-[12px] font-medium text-gray-600">
                  {lead.assignee?.name ?? "Unassigned"}
                </span>
              )}
            </div>
          </div>

          {/* 40% Left Details Pane / 60% Right Activity, Email & WhatsApp Pane */}
          <div className="grid flex-1 min-h-0 grid-cols-1 lg:grid-cols-[40%_60%] divide-y lg:divide-y-0 lg:divide-x divide-gray-100 overflow-y-auto lg:overflow-hidden">
            {/* Left Pane */}
            <form
              onSubmit={(e) => void handleSaveAll(e)}
              className="flex flex-col min-h-0 bg-white lg:overflow-hidden"
            >
              <div className="flex-1 p-5 space-y-5 lg:overflow-y-auto">
                {/* Section 1: Contact & Company */}
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                      Contact &amp; Company
                    </h3>
                    {!isEditing && (
                      <button
                        type="button"
                        onClick={startEditing}
                        aria-label="Edit lead details"
                        title="Edit lead details"
                        className="inline-flex items-center justify-center h-7 w-7 rounded-lg text-gray-400 hover:text-[#022228] hover:bg-gray-100 transition-colors cursor-pointer"
                      >
                        <Pencil size={13} />
                      </button>
                    )}
                  </div>

                  {isEditing && draft ? (
                    <div className="space-y-3">
                      <label className="block">
                        <span className="text-[11px] font-semibold text-gray-500 block mb-1">
                          Full Name <span className="text-rose-500">*</span>
                        </span>
                        <input
                          type="text"
                          value={draft.name}
                          onChange={(e) => updateDraft("name", e.target.value)}
                          placeholder="Lead full name"
                          className={INPUT_CLASS}
                        />
                        {formErrors.name && (
                          <p className="mt-1 text-[11px] text-rose-600">{formErrors.name}</p>
                        )}
                      </label>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="block">
                          <span className="text-[11px] font-semibold text-gray-500 block mb-1">
                            Position / Role
                          </span>
                          <input
                            type="text"
                            value={draft.position}
                            onChange={(e) => updateDraft("position", e.target.value)}
                            placeholder="e.g. Head of Growth"
                            className={INPUT_CLASS}
                          />
                        </label>
                        <label className="block">
                          <span className="text-[11px] font-semibold text-gray-500 block mb-1">
                            Location
                          </span>
                          <input
                            type="text"
                            value={draft.location}
                            onChange={(e) => updateDraft("location", e.target.value)}
                            placeholder="City, Country"
                            className={INPUT_CLASS}
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="block">
                          <span className="text-[11px] font-semibold text-gray-500 block mb-1">
                            Email
                          </span>
                          <input
                            type="email"
                            value={draft.email}
                            onChange={(e) => updateDraft("email", e.target.value)}
                            placeholder="name@company.com"
                            className={INPUT_CLASS}
                          />
                          {formErrors.email && (
                            <p className="mt-1 text-[11px] text-rose-600">{formErrors.email}</p>
                          )}
                        </label>
                        <label className="block">
                          <span className="text-[11px] font-semibold text-gray-500 block mb-1">
                            Phone
                          </span>
                          <input
                            type="tel"
                            value={draft.phone}
                            onChange={(e) => updateDraft("phone", e.target.value)}
                            placeholder="+234 800 000 0000"
                            className={INPUT_CLASS}
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="block">
                          <span className="text-[11px] font-semibold text-gray-500 block mb-1">
                            Company
                          </span>
                          <input
                            type="text"
                            value={draft.company_name}
                            onChange={(e) => updateDraft("company_name", e.target.value)}
                            placeholder="Company name"
                            className={INPUT_CLASS}
                          />
                        </label>
                        <label className="block">
                          <span className="text-[11px] font-semibold text-gray-500 block mb-1">
                            Company Email
                          </span>
                          <input
                            type="email"
                            value={draft.company_email}
                            onChange={(e) => updateDraft("company_email", e.target.value)}
                            placeholder="info@company.com"
                            className={INPUT_CLASS}
                          />
                        </label>
                      </div>

                      <label className="block">
                        <span className="text-[11px] font-semibold text-gray-500 block mb-1">
                          Website
                        </span>
                        <input
                          type="text"
                          value={draft.website}
                          onChange={(e) => updateDraft("website", e.target.value)}
                          placeholder="https://company.com"
                          className={INPUT_CLASS}
                        />
                        {formErrors.website && (
                          <p className="mt-1 text-[11px] text-rose-600">{formErrors.website}</p>
                        )}
                      </label>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[11px] font-semibold text-gray-500">
                            Profile URLs
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateDraft("profile_urls", [...draft.profile_urls, ""])
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0d9488] hover:underline cursor-pointer"
                          >
                            <Plus size={11} /> Add URL
                          </button>
                        </div>
                        <div className="space-y-2">
                          {draft.profile_urls.map((url, idx) => (
                            <div key={idx} className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={url}
                                onChange={(e) => {
                                  const next = [...draft.profile_urls];
                                  next[idx] = e.target.value;
                                  updateDraft("profile_urls", next);
                                }}
                                placeholder="https://linkedin.com/in/..."
                                className={INPUT_CLASS}
                              />
                              {draft.profile_urls.length > 1 && (
                                <button
                                  type="button"
                                  aria-label="Remove profile URL"
                                  onClick={() =>
                                    updateDraft(
                                      "profile_urls",
                                      draft.profile_urls.filter((_, i) => i !== idx),
                                    )
                                  }
                                  className="h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                >
                                  <Trash2 size={13} />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Additional Contacts */}
                      <div className="pt-1">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-[11px] font-semibold text-gray-500">
                            Additional Contacts
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateDraft("extra_contacts", [
                                ...draft.extra_contacts,
                                { name: "", email: "", phone: "", location: "" },
                              ])
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0d9488] hover:underline cursor-pointer"
                          >
                            <Plus size={11} /> Add contact
                          </button>
                        </div>
                        {draft.extra_contacts.length === 0 ? (
                          <p className="text-[11.5px] text-gray-400">No additional contacts.</p>
                        ) : (
                          <div className="space-y-2.5">
                            {draft.extra_contacts.map((contact, idx) => (
                              <div
                                key={idx}
                                className="rounded-xl border border-gray-200 bg-gray-50/60 p-2.5 space-y-2"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <input
                                    type="text"
                                    value={contact.name}
                                    onChange={(e) => {
                                      const next = [...draft.extra_contacts];
                                      next[idx] = { ...next[idx], name: e.target.value };
                                      updateDraft("extra_contacts", next);
                                    }}
                                    placeholder="Contact name"
                                    className={INPUT_CLASS}
                                  />
                                  <button
                                    type="button"
                                    aria-label="Remove contact"
                                    onClick={() =>
                                      updateDraft(
                                        "extra_contacts",
                                        draft.extra_contacts.filter((_, i) => i !== idx),
                                      )
                                    }
                                    className="h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <input
                                    type="email"
                                    value={contact.email ?? ""}
                                    onChange={(e) => {
                                      const next = [...draft.extra_contacts];
                                      next[idx] = { ...next[idx], email: e.target.value };
                                      updateDraft("extra_contacts", next);
                                    }}
                                    placeholder="Email"
                                    className={INPUT_CLASS}
                                  />
                                  <input
                                    type="tel"
                                    value={contact.phone ?? ""}
                                    onChange={(e) => {
                                      const next = [...draft.extra_contacts];
                                      next[idx] = { ...next[idx], phone: e.target.value };
                                      updateDraft("extra_contacts", next);
                                    }}
                                    placeholder="Phone"
                                    className={INPUT_CLASS}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-gray-100 bg-gray-50/50 p-3.5 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <DetailRow icon={<Building2 size={12} />} label="Company">
                          {lead.company_name || <span className="text-gray-400">—</span>}
                        </DetailRow>
                        <DetailRow icon={<Briefcase size={12} />} label="Position">
                          {lead.position || <span className="text-gray-400">—</span>}
                        </DetailRow>
                        <DetailRow icon={<Mail size={12} />} label="Email">
                          {lead.email ? (
                            <a
                              href={`mailto:${lead.email}`}
                              className="text-[#0f766e] hover:underline break-all"
                            >
                              {lead.email}
                            </a>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </DetailRow>
                        <DetailRow icon={<Phone size={12} />} label="Phone">
                          {lead.phone ? (
                            <a
                              href={`tel:${lead.phone}`}
                              className="text-[#0f766e] hover:underline"
                            >
                              {lead.phone}
                            </a>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </DetailRow>
                        <DetailRow icon={<Mail size={12} />} label="Company Email">
                          {lead.company_email ? (
                            <a
                              href={`mailto:${lead.company_email}`}
                              className="text-[#0f766e] hover:underline break-all"
                            >
                              {lead.company_email}
                            </a>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </DetailRow>
                        <DetailRow icon={<MapPin size={12} />} label="Location">
                          {lead.location || <span className="text-gray-400">—</span>}
                        </DetailRow>
                      </div>

                      <DetailRow icon={<Globe size={12} />} label="Website">
                        {lead.website ? (
                          <a
                            href={formatHref(lead.website)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[#0f766e] hover:underline break-all"
                          >
                            {lead.website.replace(/^https?:\/\//i, "")}
                            <ExternalLink size={11} className="shrink-0" />
                          </a>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </DetailRow>

                      <DetailRow icon={<Link2 size={12} />} label="Profile URLs">
                        {lead.profile_urls && lead.profile_urls.length > 0 ? (
                          <div className="flex flex-col gap-1 mt-0.5">
                            {lead.profile_urls.map((url, idx) => (
                              <a
                                key={idx}
                                href={formatHref(url)}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[12px] text-[#0f766e] hover:underline truncate"
                              >
                                <span className="truncate">
                                  {url.replace(/^https?:\/\//i, "")}
                                </span>
                                <ExternalLink size={11} className="shrink-0" />
                              </a>
                            ))}
                          </div>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </DetailRow>

                      {extraContactsView.length > 0 && (
                        <div className="pt-2 border-t border-gray-200/70 space-y-2">
                          <span className="text-[11px] font-semibold text-gray-400 block">
                            Additional Contacts ({extraContactsView.length})
                          </span>
                          <div className="space-y-1.5">
                            {extraContactsView.map((c, idx) => (
                              <div
                                key={c.id ?? idx}
                                className="rounded-xl bg-white border border-gray-100 px-3 py-2 text-[12px]"
                              >
                                <p className="font-semibold text-[#070b16]">{c.name}</p>
                                <p className="text-[11px] text-gray-500 truncate">
                                  {[c.email, c.phone, c.location].filter(Boolean).join(" · ") || "—"}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* Section 2: Deal & Qualification */}
                <section className="space-y-3 border-t border-gray-100 pt-4">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                    Deal &amp; Qualification
                  </h3>

                  {!isEditing && <LeadReadinessCard meta={lead.meta} />}

                  {isEditing && draft ? (
                    <div className="space-y-3">
                      <div>
                        <span className="text-[11px] font-semibold text-gray-500 block mb-1">
                          Budget
                        </span>
                        <div className="grid grid-cols-[110px_1fr] gap-2">
                          <SearchableSelect
                            value={draft.budget_currency}
                            onChange={(val) => updateDraft("budget_currency", val)}
                            options={CURRENCY_OPTIONS}
                            aria-label="Budget currency"
                            className={SELECT_CLASS}
                          />
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={draft.budget_amount}
                            onChange={(e) => updateDraft("budget_amount", e.target.value)}
                            placeholder="0"
                            className={INPUT_CLASS}
                          />
                        </div>
                        {formErrors.budget_amount && (
                          <p className="mt-1 text-[11px] text-rose-600">
                            {formErrors.budget_amount}
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <span className="text-[11px] font-semibold text-gray-500 block mb-1">
                            Priority
                          </span>
                          <SearchableSelect
                            value={draft.priority}
                            onChange={(val) => updateDraft("priority", val as ApiLeadPriority)}
                            options={PRIORITY_OPTIONS}
                            aria-label="Priority"
                            className={SELECT_CLASS}
                          />
                        </div>
                        <div>
                          <span className="text-[11px] font-semibold text-gray-500 block mb-1">
                            Pipeline
                          </span>
                          <SearchableSelect
                            value={draft.pipeline_id}
                            onChange={(val) => updateDraft("pipeline_id", val)}
                            options={pipelines.map((p) => ({
                              value: String(p.id),
                              label: p.name,
                            }))}
                            placeholder="Select pipeline"
                            aria-label="Pipeline"
                            className={SELECT_CLASS}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <span className="text-[11px] font-semibold text-gray-500 block mb-1">
                            Lead Source
                          </span>
                          {lead.source_editable === false ? (
                            <p className="rounded-xl border border-gray-100 bg-gray-50 px-3 py-2 text-[13px] text-gray-600" title="Recorded automatically when the lead arrived, so it can't be changed">
                              {leadSourceLabel(lead)}
                            </p>
                          ) : (
                            <SearchableSelect
                              value={draft.source}
                              onChange={(val) => updateDraft("source", val)}
                              options={MANUAL_LEAD_SOURCES.map((s) => ({ value: s.key, label: s.label }))}
                              placeholder={leadSourceLabel(lead)}
                              aria-label="Lead Source"
                              className={SELECT_CLASS}
                            />
                          )}
                        </div>
                        <div>
                          <span className="text-[11px] font-semibold text-gray-500 block mb-1">
                            Channel
                          </span>
                          <SearchableSelect
                            value={draft.channel}
                            onChange={(val) => updateDraft("channel", val)}
                            options={LEAD_CHANNELS}
                            placeholder="Not recorded"
                            aria-label="Channel"
                            className={SELECT_CLASS}
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-gray-100 bg-gray-50/50 p-3.5 space-y-3">
                      <div className="grid grid-cols-2 gap-3">
                        <DetailRow icon={<Wallet size={12} />} label="Budget">
                          <span className="font-bold text-[#09232d] tabular-nums">
                            {formatBudget(lead)}
                          </span>
                        </DetailRow>
                        <DetailRow icon={<Flag size={12} />} label="Priority">
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${
                              PRIORITY_BADGE_STYLES[priorityKey] ??
                              PRIORITY_BADGE_STYLES.medium
                            }`}
                          >
                            {priorityLabel}
                          </span>
                        </DetailRow>
                        <DetailRow icon={<Layers size={12} />} label="Pipeline">
                          {pipelineName}
                        </DetailRow>
                        <DetailRow icon={<Sparkles size={12} />} label="Lead Source">
                          {leadSourceLabel(lead)}
                          {lead.source_detail ? (
                            <span className="block text-[11px] font-normal text-gray-500">{lead.source_detail}</span>
                          ) : null}
                        </DetailRow>
                        <DetailRow icon={<Radio size={12} />} label="Channel">
                          {channelLabel}
                        </DetailRow>
                        {lead.score != null && (
                          <DetailRow icon={<Sparkles size={12} />} label="Lead Score">
                            <span className="tabular-nums font-bold">{lead.score}</span>
                          </DetailRow>
                        )}
                      </div>

                      {allInterests.length > 0 && (
                        <div className="pt-2 border-t border-gray-200/70">
                          <span className="text-[11px] font-semibold text-gray-400 block mb-1.5">
                            Interests
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {allInterests.map((interest) => (
                              <span
                                key={interest.id}
                                className="inline-flex items-center rounded-full bg-[#022228]/[0.07] px-2.5 py-0.5 text-[11px] font-semibold text-[#022228]"
                              >
                                {interest.name}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* Section 3: Follow-Up & Interactions */}
                <section className="space-y-3 border-t border-gray-100 pt-4">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                    Follow-Up &amp; Notes
                  </h3>

                  {isEditing && draft ? (
                    <div className="space-y-3">
                      <label className="block">
                        <span className="text-[11px] font-semibold text-gray-500 block mb-1">
                          Next Action
                        </span>
                        <textarea
                          rows={2}
                          value={draft.next_action}
                          onChange={(e) => updateDraft("next_action", e.target.value)}
                          placeholder="What should happen next?"
                          className={`${INPUT_CLASS} resize-y`}
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] font-semibold text-gray-500 block mb-1">
                          Last Interaction
                        </span>
                        <textarea
                          rows={2}
                          value={draft.last_interaction}
                          onChange={(e) => updateDraft("last_interaction", e.target.value)}
                          placeholder="Summary of the last touchpoint"
                          className={`${INPUT_CLASS} resize-y`}
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] font-semibold text-gray-500 block mb-1">
                          Last Interaction Date
                        </span>
                        <input
                          type="date"
                          value={draft.last_interaction_at}
                          onChange={(e) => updateDraft("last_interaction_at", e.target.value)}
                          className={INPUT_CLASS}
                        />
                      </label>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-gray-100 bg-gray-50/50 p-3.5 space-y-3">
                      <DetailRow icon={<CalendarClock size={12} />} label="Next Action">
                        {lead.next_action || <span className="text-gray-400">—</span>}
                      </DetailRow>
                      <DetailRow icon={<MessageSquareText size={12} />} label="Last Interaction">
                        {lead.last_interaction || <span className="text-gray-400">—</span>}
                      </DetailRow>
                      <DetailRow icon={<Calendar size={12} />} label="Last Interaction Date">
                        {formatDate(lead.last_interaction_at)}
                      </DetailRow>
                    </div>
                  )}
                </section>

                {/* Section 4: Custom Fields */}
                <section className="space-y-3 border-t border-gray-100 pt-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                      Custom Fields
                    </h3>
                  </div>
                  <LeadCustomFieldsEditor
                    variant="detail"
                    fields={visibleCustomFields}
                    values={displayedCustomValues}
                    errors={customErrors}
                    disabled={!isEditing}
                    agentNotice={companyRole === "agent"}
                    onChange={(key, value) => {
                      setCustomValues((current) => ({ ...current, [key]: value }));
                      setCustomErrors((current) => ({ ...current, [key]: "" }));
                    }}
                    onAddField={() => setShowFieldDialog(true)}
                  />
                </section>

                {/* Section 5: Record Info (read-only) */}
                <section className="border-t border-gray-100 pt-4 pb-2">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-2.5">
                    Record Info
                  </h3>
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11.5px]">
                    <div>
                      <dt className="text-gray-400">Created by</dt>
                      <dd className="font-medium text-gray-700">
                        {lead.creator?.name ?? "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-gray-400">Capture method</dt>
                      <dd className="font-medium text-gray-700 capitalize">
                        {lead.capture_method ? lead.capture_method.replace(/_/g, " ") : "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-gray-400">Created</dt>
                      <dd className="font-medium text-gray-700">
                        {formatDate(lead.created_at, true)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-gray-400">Last updated</dt>
                      <dd className="font-medium text-gray-700">
                        {formatDate(lead.updated_at, true)}
                      </dd>
                    </div>
                    {lead.converted_at && (
                      <div className="col-span-2">
                        <dt className="text-gray-400">Converted</dt>
                        <dd className="font-medium text-emerald-700">
                          {formatDate(lead.converted_at, true)}
                        </dd>
                      </div>
                    )}
                  </dl>
                </section>
              </div>

              {/* Pinned Edit Footer */}
              {isEditing && (
                <div className="shrink-0 flex items-center justify-end gap-2.5 border-t border-gray-100 bg-white px-5 py-3.5">
                  <button
                    type="button"
                    onClick={cancelEditing}
                    disabled={updateLead.isPending}
                    className="rounded-full border border-gray-200 bg-white px-4 py-2 text-[12px] font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={updateLead.isPending}
                    className="rounded-full bg-[#022228] px-5 py-2 text-[12px] font-semibold text-white hover:bg-[#053640] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {updateLead.isPending ? "Updating…" : "Update Lead"}
                  </button>
                </div>
              )}
            </form>

            {/* Right Pane (60%) */}
            <div className="p-5 flex flex-col min-h-0 gap-4 lg:overflow-hidden">
              <div className="flex items-center justify-between shrink-0">
                <div className="inline-flex items-center gap-1 rounded-full bg-gray-100 p-1">
                  <button
                    type="button"
                    onClick={() => setRightMode("activity")}
                    className={`rounded-full px-3.5 py-1 text-[12px] font-semibold transition-colors cursor-pointer ${
                      rightMode === "activity"
                        ? "bg-[#022228] text-white"
                        : "text-gray-600 hover:text-[#022228]"
                    }`}
                  >
                    Activity Timeline
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightMode("email")}
                    className={`rounded-full px-3.5 py-1 text-[12px] font-semibold transition-colors cursor-pointer ${
                      rightMode === "email"
                        ? "bg-[#022228] text-white"
                        : "text-gray-600 hover:text-[#022228]"
                    }`}
                  >
                    Emails
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightMode("whatsapp")}
                    className={`rounded-full px-3.5 py-1 text-[12px] font-semibold transition-colors cursor-pointer ${
                      rightMode === "whatsapp"
                        ? "bg-[#022228] text-white"
                        : "text-gray-600 hover:text-[#022228]"
                    }`}
                  >
                    WhatsApp
                  </button>
                </div>
              </div>

              {rightMode === "activity" ? (
                <>
                  <ActivityComposer leadId={lead.id} />
                  <ActivityTimeline
                    events={timeline}
                    isLoading={isTimelineLoading}
                    isError={isTimelineError}
                    onRetry={() => void refetchTimeline()}
                  />
                </>
              ) : rightMode === "whatsapp" ? (
                <div className="flex flex-1 min-h-0 flex-col">
                  <WhatsAppPanel leadId={lead.id} />
                </div>
              ) : (
                <div className="flex-1 min-h-0 overflow-y-auto">
                  <EmailPanel
                    leadId={lead.id}
                    leadName={lead.name}
                    leadEmail={lead.email}
                    companyId={companyId ?? lead.company_id}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {showFieldDialog && companyId ? (
        <LeadFieldDialog
          companyId={companyId}
          apiBasePath="/admin"
          canManage={isManager}
          isAgentContext={companyRole === "agent"}
          onClose={() => setShowFieldDialog(false)}
          onCreated={(field) => {
            setSessionFieldIds((current) =>
              current.includes(field.id) ? current : [...current, field.id],
            );
            setCustomValues((current) => ({
              ...current,
              [field.key]:
                field.type === "checkbox" ? false : field.type === "multi_select" ? [] : "",
            }));
            if (!isEditing) {
              startEditing();
            }
            setShowFieldDialog(false);
          }}
        />
      ) : null}
    </SlideOverDrawer>
  );
}
