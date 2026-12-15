"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Building2,
  CalendarClock,
  Check,
  Clock,
  Flame,
  Mail,
  MapPin,
  Phone,
  Sparkles,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { differenceInDays, parseISO } from "date-fns";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { ErrorState } from "@/components/ui/error-state";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { EmailPanel } from "@/components/crm/email/email-panel";
import { WhatsAppPanel } from "@/components/crm/whatsapp/whatsapp-panel";
import { ActivityComposer } from "@/components/crm/activities/activity-composer";
import { ActivityTimeline } from "@/components/crm/activities/activity-timeline";
import { useAuthStore } from "@/store/auth";
import { useCrmUiStore } from "@/store/crm-ui";
import { getActiveCompanyContext } from "@/lib/company-context";
import { useCrmAssignees, useLead, useLeadFields, useUpdateLead } from "@/hooks/use-crm";
import { LeadCustomFieldsEditor } from "@/components/crm/lead-custom-fields-editor";
import { LeadFieldDialog } from "@/components/crm/lead-field-dialog";
import { formValuesFromLead, serializeCustomFields, validateCustomFieldValues, visibleLeadFieldsForDetail } from "@/lib/crm/custom-fields";
import type { LeadCustomFields } from "@/lib/api/crm";
import { useLeadTimeline } from "@/hooks/use-crm-timeline";
import { useCrmUrlFilters } from "@/hooks/use-crm-url-filters";
import { useCrmPermissions } from "@/hooks/use-crm-permissions";
import {
  CRM_LEAD_SOURCES,
  CRM_LEAD_STAGES,
  getSourceLabel,
  normalizeLeadSource,
  normalizeLeadStage,
  type CrmLeadStage,
} from "@/lib/crm/stages";

function computeDaysInStage(stageEnteredAt?: string | null, createdAt?: string | null): number {
  const ref = stageEnteredAt || createdAt;
  if (!ref) return 0;
  try {
    return Math.max(0, differenceInDays(new Date(), parseISO(ref)));
  } catch {
    return 0;
  }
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

  const { data: assignees = [] } = useCrmAssignees(companyId ?? undefined, "/admin");
  const updateLead = useUpdateLead(undefined, "/admin");
  const { data: leadFields = [] } = useLeadFields(companyId ?? undefined, "/admin");

  // Custom lead fields (Factory23): edit, then save all changed values at once.
  const [sessionFieldIds, setSessionFieldIds] = useState<number[]>([]);
  const [showFieldDialog, setShowFieldDialog] = useState(false);
  const [customValues, setCustomValues] = useState<LeadCustomFields>({});
  const [customErrors, setCustomErrors] = useState<Record<string, string>>({});
  const [customDirty, setCustomDirty] = useState(false);
  const visibleCustomFields = useMemo(
    () => (lead ? visibleLeadFieldsForDetail(leadFields, lead.custom_fields, sessionFieldIds) : []),
    [lead, leadFields, sessionFieldIds],
  );

  useEffect(() => {
    if (!lead || customDirty) return;
    setCustomValues(formValuesFromLead(leadFields, lead.custom_fields));
  }, [lead, leadFields, customDirty]);

  async function saveCustomFields() {
    if (!lead) return;
    const nextErrors = validateCustomFieldValues(visibleCustomFields, customValues);
    setCustomErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    try {
      await updateLead.mutateAsync({
        leadId: lead.id,
        payload: {
          company_id: companyId ?? lead.company_id ?? 1,
          custom_fields: serializeCustomFields(visibleCustomFields, customValues),
        },
      });
      setCustomDirty(false);
      toast.success("Custom fields saved");
    } catch (error) {
      const apiErrors = (error as { errors?: Record<string, string[]> | null }).errors ?? {};
      const mapped: Record<string, string> = {};
      Object.entries(apiErrors).forEach(([key, messages]) => {
        const match = key.match(/^custom_fields\.(.+)$/);
        if (match && messages?.[0]) mapped[match[1]] = messages[0];
      });
      setCustomErrors(mapped);
      toast.error(error instanceof Error ? error.message : "Could not save custom fields");
    }
  }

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
  }
  const [savedField, setSavedField] = useState<string | null>(null);
  const [draft, setDraft] = useState({
    name: "",
    company_name: "",
    email: "",
    phone: "",
    position: "",
    location: "",
  });

  useEffect(() => {
    if (!lead) return;
    setDraft({
      name: lead.name ?? "",
      company_name: lead.company_name ?? "",
      email: lead.email ?? "",
      phone: lead.phone ?? "",
      position: lead.position ?? "",
      location: lead.location ?? "",
    });
  }, [lead]);

  async function saveField(field: keyof typeof draft) {
    if (!lead) return;
    const nextVal = draft[field].trim();
    const prevVal = (lead[field] ?? "").trim();
    if (nextVal === prevVal) return;
    if (field === "name" && !nextVal) {
      setDraft((d) => ({ ...d, name: lead.name }));
      return;
    }

    try {
      await updateLead.mutateAsync({
        leadId: lead.id,
        payload: {
          company_id: companyId ?? lead.company_id ?? 1,
          [field]: nextVal || null,
        },
      });
      setSavedField(field);
      setTimeout(() => setSavedField((cur) => (cur === field ? null : cur)), 1800);
    } catch {
      toast.error("Could not save change");
      setDraft((d) => ({ ...d, [field]: prevVal }));
    }
  }

  async function handleStageChange(nextStage: CrmLeadStage) {
    if (!lead) return;
    const current = normalizeLeadStage(lead.status);
    if (current === nextStage) return;
    try {
      await updateLead.mutateAsync({
        leadId: lead.id,
        payload: {
          company_id: companyId ?? lead.company_id ?? 1,
          status: nextStage,
        },
      });
      toast.success(
        `Stage updated to ${CRM_LEAD_STAGES.find((s) => s.id === nextStage)?.label ?? nextStage}`,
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

  async function handleSourceChange(source: string) {
    if (!lead) return;
    try {
      await updateLead.mutateAsync({
        leadId: lead.id,
        payload: {
          company_id: companyId ?? lead.company_id ?? 1,
          source,
        },
      });
      setSavedField("source");
      setTimeout(() => setSavedField((cur) => (cur === "source" ? null : cur)), 1800);
    } catch {
      toast.error("Could not update source");
    }
  }

  const currentStage = normalizeLeadStage(lead?.status);
  const currentStageIdx = CRM_LEAD_STAGES.findIndex((s) => s.id === currentStage);
  const daysInStage = computeDaysInStage(lead?.stage_entered_at, lead?.created_at);

  return (
    <SlideOverDrawer
      isOpen={Boolean(leadId)}
      onClose={closeLeadDrawer}
      widthClassName="max-w-[980px]"
      title={
        lead ? (
          <div className="flex items-center gap-2.5">
            <input
              type="text"
              value={draft.name}
              onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
              onBlur={() => void saveField("name")}
              className="bg-transparent text-[18px] font-bold text-white outline-none border-b border-transparent focus:border-[#2ae9c9] w-full max-w-md"
              aria-label="Lead Name"
            />
            {savedField === "name" && (
              <span className="inline-flex items-center gap-1 text-[11px] text-[#2ae9c9]">
                <Check size={12} /> Saved
              </span>
            )}
          </div>
        ) : (
          <span className="text-[16px] font-semibold">Lead Profile</span>
        )
      }
      subtitle={
        lead ? (
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <span>{lead.company_name || "No company"}</span>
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
          <button
            type="button"
            onClick={() => {
              setRightMode("activity");
              requestComposerFocus("follow_up");
            }}
            className="se-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-semibold cursor-pointer"
          >
            <CalendarClock size={13} />
            Schedule Follow-Up
          </button>
        ) : undefined
      }
    >
      {isLoading ? (
        <div className="p-6 space-y-4 animate-pulse">
          <div className="h-10 rounded-xl bg-gray-100" />
          <div className="grid grid-cols-1 lg:grid-cols-[35%_65%] gap-6">
            <div className="space-y-3">
              {[1, 2, 3, 4, 5].map((i) => (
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
          {/* Stage Stepper + Owner Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 bg-gray-50/70 px-6 py-3 shrink-0">
            <div className="flex flex-wrap items-center gap-1.5">
              {CRM_LEAD_STAGES.map((stage, idx) => {
                const isCurrent = stage.id === currentStage;
                const isPast = idx < currentStageIdx && currentStage !== "lost";
                return (
                  <button
                    key={stage.id}
                    type="button"
                    onClick={() => void handleStageChange(stage.id)}
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-all cursor-pointer ${
                      isCurrent
                        ? "text-white shadow-xs"
                        : isPast
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                          : "bg-white text-gray-600 border border-gray-200 hover:border-gray-300"
                    }`}
                    style={isCurrent ? { backgroundColor: stage.color } : undefined}
                  >
                    {stage.shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <User size={13} className="text-gray-400" />
              {canReassignLeads ? (
                <SearchableSelect
                  value={lead.assigned_to_user_id ? String(lead.assigned_to_user_id) : ""}
                  onChange={(val) => void handleOwnerChange(val)}
                  options={[
                    { value: "", label: "Unassigned" },
                    ...assignees.map((a) => ({ value: String(a.id), label: a.name })),
                  ]}
                  className="rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-[12px] text-[#070b16] min-w-36"
                />
              ) : (
                <span className="text-[12px] font-medium text-gray-600">
                  {lead.assignee?.name ?? "Unassigned"}
                </span>
              )}
            </div>
          </div>

          {/* 35% Left Contact Pane / 65% Right Activity & Email Pane */}
          <div className="grid flex-1 min-h-0 grid-cols-1 lg:grid-cols-[35%_65%] divide-y lg:divide-y-0 lg:divide-x divide-gray-100 overflow-y-auto lg:overflow-hidden">
            {/* Left Pane (35%) */}
            <div className="p-5 space-y-4 lg:overflow-y-auto">
              <div className="flex items-center justify-between">
                <h3 className="text-[12px] font-bold uppercase tracking-wider text-gray-400">
                  Contact &amp; Company
                </h3>
                {savedField && savedField !== "name" && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600">
                    <Check size={12} /> Saved
                  </span>
                )}
              </div>

              <div className="space-y-3">
                <label className="block">
                  <span className="text-[11px] font-semibold text-gray-500 flex items-center gap-1.5 mb-1">
                    <Building2 size={12} /> Company
                  </span>
                  <input
                    type="text"
                    value={draft.company_name}
                    onChange={(e) => setDraft((d) => ({ ...d, company_name: e.target.value }))}
                    onBlur={() => void saveField("company_name")}
                    placeholder="Add company name"
                    className="w-full rounded-xl border border-gray-200 bg-gray-50/50 px-3 py-2 text-[13px] outline-none focus:border-[#022228] focus:bg-white"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-semibold text-gray-500 flex items-center gap-1.5 mb-1">
                    <Mail size={12} /> Email
                  </span>
                  <input
                    type="email"
                    value={draft.email}
                    onChange={(e) => setDraft((d) => ({ ...d, email: e.target.value }))}
                    onBlur={() => void saveField("email")}
                    placeholder="name@company.com"
                    className="w-full rounded-xl border border-gray-200 bg-gray-50/50 px-3 py-2 text-[13px] outline-none focus:border-[#022228] focus:bg-white"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-semibold text-gray-500 flex items-center gap-1.5 mb-1">
                    <Phone size={12} /> Phone
                  </span>
                  <input
                    type="tel"
                    value={draft.phone}
                    onChange={(e) => setDraft((d) => ({ ...d, phone: e.target.value }))}
                    onBlur={() => void saveField("phone")}
                    placeholder="+234 800 000 0000"
                    className="w-full rounded-xl border border-gray-200 bg-gray-50/50 px-3 py-2 text-[13px] outline-none focus:border-[#022228] focus:bg-white"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-semibold text-gray-500 flex items-center gap-1.5 mb-1">
                    <MapPin size={12} /> Location
                  </span>
                  <input
                    type="text"
                    value={draft.location}
                    onChange={(e) => setDraft((d) => ({ ...d, location: e.target.value }))}
                    onBlur={() => void saveField("location")}
                    placeholder="City, Country"
                    className="w-full rounded-xl border border-gray-200 bg-gray-50/50 px-3 py-2 text-[13px] outline-none focus:border-[#022228] focus:bg-white"
                  />
                </label>

                <div>
                  <span className="text-[11px] font-semibold text-gray-500 flex items-center gap-1.5 mb-1">
                    <Sparkles size={12} /> Lead Source
                  </span>
                  <SearchableSelect
                    value={normalizeLeadSource(lead.source)}
                    onChange={(val) => void handleSourceChange(val)}
                    options={CRM_LEAD_SOURCES.map((s) => ({ value: s.id, label: s.label }))}
                    className="w-full rounded-xl border border-gray-200 bg-gray-50/50 px-3 py-2 text-[13px]"
                  />
                  <span className="mt-1.5 inline-block rounded-full bg-[#022228]/5 px-2.5 py-0.5 text-[10px] font-semibold text-[#022228]">
                    Source: {getSourceLabel(lead.source)}
                  </span>
                </div>
              </div>

              <div className="border-t border-gray-100 pt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-[12px] font-bold uppercase tracking-wider text-gray-400">Custom fields</h3>
                  {customDirty ? (
                    <button
                      type="button"
                      onClick={() => void saveCustomFields()}
                      disabled={updateLead.isPending}
                      className="rounded-full bg-[#022228] px-3 py-1 text-[11px] font-semibold text-white disabled:opacity-60 cursor-pointer"
                    >
                      {updateLead.isPending ? "Saving…" : "Save fields"}
                    </button>
                  ) : null}
                </div>
                <LeadCustomFieldsEditor
                  variant="detail"
                  fields={visibleCustomFields}
                  values={customValues}
                  errors={customErrors}
                  agentNotice={companyRole === "agent"}
                  onChange={(key, value) => {
                    setCustomValues((current) => ({ ...current, [key]: value }));
                    setCustomErrors((current) => ({ ...current, [key]: "" }));
                    setCustomDirty(true);
                  }}
                  onAddField={() => setShowFieldDialog(true)}
                />
              </div>
            </div>

            {/* Right Pane (65%) */}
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
            setSessionFieldIds((current) => (current.includes(field.id) ? current : [...current, field.id]));
            setCustomValues((current) => ({
              ...current,
              [field.key]: field.type === "checkbox" ? false : field.type === "multi_select" ? [] : "",
            }));
            setShowFieldDialog(false);
          }}
        />
      ) : null}
    </SlideOverDrawer>
  );
}
