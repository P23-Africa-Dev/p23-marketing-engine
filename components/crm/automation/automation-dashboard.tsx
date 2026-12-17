"use client";

import { useState, useSyncExternalStore } from "react";
import { format, parseISO } from "date-fns";
import {
  BellRing,
  CalendarClock,
  CheckCircle2,
  Clock,
  Flame,
  PhoneCall,
  RefreshCw,
  RotateCcw,
  Settings2,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import {
  useClaimHotLead,
  useCompleteReminder,
  useCrmAutomationDashboard,
  useRescheduleReminder,
  useStartLeadRecovery,
} from "@/hooks/use-crm-automation";
import { useCrmUrlFilters } from "@/hooks/use-crm-url-filters";
import { useCrmPermissions } from "@/hooks/use-crm-permissions";
import { useCrmUiStore } from "@/store/crm-ui";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { ModalShell } from "@/components/crm/crm-toolbar-modals";
import { AutomationSettingsForm } from "@/components/crm/automation/automation-settings-form";
import type { FollowUpReminder } from "@/lib/api/contracts/crm-automation";

type AutomationTab = "triage" | "settings";

function formatLocalDateTime(iso: string): string {
  try {
    return format(parseISO(iso), "MMM dd, h:mm a");
  } catch {
    return iso;
  }
}

const subscribeNoop = () => () => {};

export function AutomationDashboard() {
  const isHydrated = useSyncExternalStore(subscribeNoop, () => true, () => false);
  const { openLeadDrawer } = useCrmUrlFilters();
  const { currentUserId, canManageAutomationSettings } = useCrmPermissions();
  const requestComposerFocus = useCrmUiStore((s) => s.requestComposerFocus);

  const [activeTab, setActiveTab] = useState<AutomationTab>("triage");
  const [rescheduleTarget, setRescheduleTarget] = useState<FollowUpReminder | null>(null);
  const [rescheduleInput, setRescheduleInput] = useState("");

  const { data, isLoading: queryLoading, isError, refetch } = useCrmAutomationDashboard();
  const isLoading = (!data && !isHydrated) || queryLoading;
  const completeReminder = useCompleteReminder();
  const rescheduleReminder = useRescheduleReminder();
  const claimHotLead = useClaimHotLead();
  const startRecovery = useStartLeadRecovery();

  async function handleComplete(reminder: FollowUpReminder) {
    try {
      await completeReminder.mutateAsync(reminder.id);
      toast.success(`Completed follow-up for ${reminder.lead_name}`);
    } catch {
      toast.error("Could not complete reminder");
    }
  }

  async function handleRescheduleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!rescheduleTarget || !rescheduleInput) return;
    try {
      await rescheduleReminder.mutateAsync({
        reminderId: rescheduleTarget.id,
        dueAt: new Date(rescheduleInput).toISOString(),
      });
      toast.success("Reminder rescheduled");
      setRescheduleTarget(null);
    } catch {
      toast.error("Failed to reschedule reminder");
    }
  }

  async function handleClaimAndCall(leadId: number, ownerId: number | null) {
    if (!ownerId && currentUserId) {
      try {
        await claimHotLead.mutateAsync({ leadId, ownerId: currentUserId });
        toast.success("Hot lead claimed");
      } catch {
        toast.error("Could not claim lead");
      }
    }
    requestComposerFocus("call");
    openLeadDrawer(leadId);
  }

  function handleReengage(leadId: number) {
    requestComposerFocus("note");
    openLeadDrawer(leadId);
  }

  async function handleStartRecovery(leadId: number, leadName: string) {
    try {
      await startRecovery.mutateAsync(leadId);
      toast.success(`Recovery workflow started for ${leadName}`);
    } catch {
      toast.error("Could not start recovery");
    }
  }

  const overdueReminders = (data?.reminders ?? []).filter((r) => r.bucket === "overdue");
  const dueTodayReminders = (data?.reminders ?? []).filter((r) => r.bucket === "due_today");
  const upcomingReminders = (data?.reminders ?? []).filter((r) => r.bucket === "upcoming");

  return (
    <div className="se-workspace min-h-screen p-4 md:p-6 lg:p-8">
      <div className="max-w-350 mx-auto flex flex-col gap-5">
        {/* Header + Sub-tabs */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[22px] font-bold text-white">CRM Automation Command Center</h1>
            <p className="text-[12px] text-white/70 mt-0.5">
              Live triage for follow-up reminders, high-intent hot leads, inactive alerts, and lost lead recovery (auto-refreshes every 30s).
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center gap-1 rounded-full bg-[#022228] border border-[#294f5d] p-1">
              <button
                type="button"
                onClick={() => setActiveTab("triage")}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[12px] font-semibold cursor-pointer ${
                  activeTab === "triage" ? "se-primary" : "text-white/75 hover:text-white"
                }`}
              >
                <BellRing size={13} />
                Action Queues
              </button>
              {canManageAutomationSettings && (
                <button
                  type="button"
                  onClick={() => setActiveTab("settings")}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[12px] font-semibold cursor-pointer ${
                    activeTab === "settings" ? "se-primary" : "text-white/75 hover:text-white"
                  }`}
                >
                  <Settings2 size={13} />
                  Admin Settings
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => void refetch()}
              className="se-control inline-flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-medium cursor-pointer"
            >
              <RefreshCw size={13} />
              Refresh
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              label: "Overdue Reminders",
              value: data?.counts.overdue_reminders ?? 0,
              icon: CalendarClock,
              style: {
                background: "linear-gradient(135deg, #2ae9c9 0%, #6ef3b8 54%, #c4f88c 100%)",
                boxShadow:
                  "0 18px 38px -10px rgba(9, 35, 45, 0.32), 0 6px 16px -4px rgba(13, 148, 136, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.45)",
              },
              borderClass: "border-white/35",
              labelClass: "text-[#022228]/80",
              valueClass: "text-[#022228]",
              iconWrapClass: "bg-[#022228]/12 text-[#022228]",
            },
            {
              label: "Hot Leads",
              value: data?.counts.hot_leads ?? 0,
              icon: Flame,
              style: {
                background: "linear-gradient(145deg, #072027 0%, #09232d 58%, #103846 100%)",
                boxShadow: "0 14px 32px -10px rgba(9, 35, 45, 0.3), 0 4px 12px -2px rgba(9, 35, 45, 0.15)",
              },
              borderClass: "border-[#477893]/35",
              labelClass: "text-white/70",
              valueClass: "text-white",
              iconWrapClass: "bg-white/10 text-[#2ae9c9]",
            },
            {
              label: "Inactive (7+ Days)",
              value: data?.counts.inactive_leads ?? 0,
              icon: Clock,
              style: {
                background: "linear-gradient(135deg, #f3e8ff 0%, #e4d4ff 55%, #d4bfff 100%)",
                boxShadow: "0 12px 28px -8px rgba(124, 58, 237, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.72)",
              },
              borderClass: "border-[#7c3aed]/22",
              labelClass: "text-[#493773]",
              valueClass: "text-[#241b38]",
              iconWrapClass: "bg-[#493773]/12 text-[#493773]",
            },
            {
              label: "Recovery Eligible",
              value: data?.counts.eligible_recovery ?? 0,
              icon: RotateCcw,
              style: {
                background: "linear-gradient(135deg, #fef8e1 0%, #fde79e 55%, #fcd56b 100%)",
                boxShadow: "0 12px 28px -8px rgba(217, 119, 6, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.72)",
              },
              borderClass: "border-[#d97706]/25",
              labelClass: "text-[#854d0e]",
              valueClass: "text-[#462603]",
              iconWrapClass: "bg-[#b45309]/14 text-[#92400e]",
            },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <div
                key={stat.label}
                style={stat.style}
                className={`rounded-[20px] border p-5 flex items-center justify-between ${stat.borderClass}`}
              >
                <div>
                  <p className={`text-[12px] font-semibold ${stat.labelClass}`}>{stat.label}</p>
                  <p className={`mt-1 text-[28px] font-bold leading-none tabular-nums ${stat.valueClass}`}>
                    {isLoading ? "—" : stat.value}
                  </p>
                </div>
                <div className={`flex h-11 w-11 items-center justify-center rounded-full shrink-0 ${stat.iconWrapClass}`}>
                  <Icon size={20} />
                </div>
              </div>
            );
          })}
        </div>

        {activeTab === "settings" ? (
          <AutomationSettingsForm />
        ) : isError ? (
          <ErrorState
            variant="dark"
            title="Unable to load automation queues"
            onRetry={() => void refetch()}
          />
        ) : isLoading ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="se-surface bg-white rounded-[24px] p-6 h-72 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Queue 1: Overdue & Pending Follow-Up Reminders */}
            <section className="se-surface bg-white rounded-[24px] p-5 flex flex-col">
              <div className="flex items-center justify-between border-b border-gray-100 pb-3 mb-4">
                <div className="flex items-center gap-2">
                  <CalendarClock size={18} className="text-[#022228]" />
                  <h2 className="text-[15px] font-bold text-[#0B1215]">Follow-Up Reminders</h2>
                </div>
                <span className="text-[11px] font-semibold text-gray-400">
                  {data?.reminders.length ?? 0} open
                </span>
              </div>

              {(data?.reminders.length ?? 0) === 0 ? (
                <EmptyState
                  icon={CheckCircle2}
                  title="All caught up!"
                  description="No pending or overdue follow-up reminders right now."
                  className="py-8"
                />
              ) : (
                <div className="space-y-4 overflow-y-auto max-h-[420px] pr-1">
                  {(
                    [
                      ["Overdue", overdueReminders, "bg-red-50 text-red-700 border-red-200"],
                      ["Due Today", dueTodayReminders, "bg-amber-50 text-amber-800 border-amber-200"],
                      ["Upcoming", upcomingReminders, "bg-slate-50 text-slate-700 border-slate-200"],
                    ] as const
                  ).map(([sectionTitle, list, pillClass]) =>
                    list.length === 0 ? null : (
                      <div key={sectionTitle} className="space-y-2">
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${pillClass}`}
                        >
                          {sectionTitle} ({list.length})
                        </span>
                        {list.map((rem) => (
                          <div
                            key={rem.id}
                            className="flex items-start justify-between gap-3 rounded-2xl border border-gray-100 bg-gray-50/70 p-3"
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              <button
                                type="button"
                                onClick={() => void handleComplete(rem)}
                                title="Mark complete"
                                className="mt-0.5 h-5 w-5 rounded-full border-2 border-gray-300 hover:border-emerald-500 hover:bg-emerald-50 flex items-center justify-center shrink-0 cursor-pointer"
                              >
                                <CheckCircle2 size={12} className="text-transparent hover:text-emerald-600" />
                              </button>
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => openLeadDrawer(rem.lead_id)}
                                  className="text-[13px] font-bold text-[#0B1215] hover:underline text-left truncate block cursor-pointer"
                                >
                                  {rem.lead_name}
                                </button>
                                <p className="text-[12px] text-gray-600">{rem.note}</p>
                                <p className="text-[11px] text-gray-400 mt-0.5">
                                  {formatLocalDateTime(rem.due_at)} · {rem.owner_name}
                                </p>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setRescheduleTarget(rem);
                                setRescheduleInput(
                                  new Date(Date.now() + 24 * 3600_000).toISOString().slice(0, 16),
                                );
                              }}
                              className="rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-gray-600 hover:border-gray-300 shrink-0 cursor-pointer"
                            >
                              Reschedule
                            </button>
                          </div>
                        ))}
                      </div>
                    ),
                  )}
                </div>
              )}
            </section>

            {/* Queue 2: Hot Lead Notifications */}
            <section className="se-surface bg-white rounded-[24px] p-5 flex flex-col">
              <div className="flex items-center justify-between border-b border-gray-100 pb-3 mb-4">
                <div className="flex items-center gap-2">
                  <Flame size={18} className="text-orange-500" />
                  <h2 className="text-[15px] font-bold text-[#0B1215]">Hot Lead Notifications</h2>
                </div>
                <span className="text-[11px] font-semibold text-orange-600">High Intent</span>
              </div>

              {(data?.hot_leads.length ?? 0) === 0 ? (
                <EmptyState
                  icon={Flame}
                  title="No hot leads right now"
                  description="High-intent triggers (quotes, repeated enquiries, meeting requests) will surface here."
                  className="py-8"
                />
              ) : (
                <div className="space-y-2.5 overflow-y-auto max-h-[420px] pr-1">
                  {data?.hot_leads.map((lead) => (
                    <div
                      key={lead.lead_id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-orange-100 bg-orange-50/40 p-3.5"
                    >
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => openLeadDrawer(lead.lead_id)}
                          className="text-[13px] font-bold text-[#0B1215] hover:underline truncate block cursor-pointer"
                        >
                          {lead.lead_name}
                        </button>
                        <p className="text-[11px] text-gray-500 truncate">
                          {lead.company_name || lead.email || "No company"}
                        </p>
                        <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-orange-100 px-2.5 py-0.5 text-[10px] font-bold text-orange-800">
                          <Sparkles size={10} />
                          {lead.hot_trigger_reason}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleClaimAndCall(lead.lead_id, lead.owner_id)}
                        className="se-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[11px] font-semibold shrink-0 cursor-pointer"
                      >
                        <PhoneCall size={12} />
                        {lead.owner_id ? "Call Now" : "Claim & Call"}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Queue 3: Inactive Lead Alerts (7+ Days) */}
            <section className="se-surface bg-white rounded-[24px] p-5 flex flex-col">
              <div className="flex items-center justify-between border-b border-gray-100 pb-3 mb-4">
                <div className="flex items-center gap-2">
                  <Clock size={18} className="text-amber-600" />
                  <h2 className="text-[15px] font-bold text-[#0B1215]">Inactive Lead Alerts (7+ Days)</h2>
                </div>
                <span className="text-[11px] font-semibold text-amber-700">Needs Touch</span>
              </div>

              {(data?.inactive_leads.length ?? 0) === 0 ? (
                <EmptyState
                  icon={CheckCircle2}
                  title="No inactive leads — your pipeline is healthy"
                  description="All active leads have been contacted within your configured threshold."
                  className="py-8"
                />
              ) : (
                <div className="space-y-2.5 overflow-y-auto max-h-[420px] pr-1">
                  {data?.inactive_leads.map((item) => (
                    <div
                      key={item.lead_id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-amber-100 bg-amber-50/40 p-3.5"
                    >
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => openLeadDrawer(item.lead_id)}
                          className="text-[13px] font-bold text-[#0B1215] hover:underline truncate block cursor-pointer"
                        >
                          {item.lead_name}
                        </button>
                        <p className="text-[11px] text-gray-500 truncate">
                          {item.company_name || "No company"} · Owner: {item.owner_name}
                        </p>
                        <span className="mt-1 inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                          {item.days_inactive} days since last contact
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleReengage(item.lead_id)}
                        className="rounded-full bg-[#022228] px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#123942] shrink-0 cursor-pointer"
                      >
                        Re-engage
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Queue 4: Lost Lead Recovery Queue (30–60 Days) */}
            <section className="se-surface bg-white rounded-[24px] p-5 flex flex-col">
              <div className="flex items-center justify-between border-b border-gray-100 pb-3 mb-4">
                <div className="flex items-center gap-2">
                  <RotateCcw size={18} className="text-emerald-600" />
                  <h2 className="text-[15px] font-bold text-[#0B1215]">Lost Lead Recovery Queue</h2>
                </div>
                <span className="text-[11px] font-semibold text-gray-400">30–60d Window</span>
              </div>

              {(data?.recovery_queue.length ?? 0) === 0 ? (
                <EmptyState
                  icon={RotateCcw}
                  title="No lost leads eligible for recovery"
                  description="Lost leads crossing the 30–60 day threshold will appear here for re-engagement."
                  className="py-8"
                />
              ) : (
                <div className="space-y-2.5 overflow-y-auto max-h-[420px] pr-1">
                  {data?.recovery_queue.map((item) => (
                    <div
                      key={item.lead_id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-gray-100 bg-gray-50/70 p-3.5"
                    >
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => openLeadDrawer(item.lead_id)}
                          className="text-[13px] font-bold text-[#0B1215] hover:underline truncate block cursor-pointer"
                        >
                          {item.lead_name}
                        </button>
                        <p className="text-[11px] text-gray-500 truncate">
                          {item.company_name || "No company"} · Lost {item.days_since_lost} days ago
                        </p>
                      </div>

                      {item.recovery_status === "eligible" ? (
                        <button
                          type="button"
                          onClick={() => void handleStartRecovery(item.lead_id, item.lead_name)}
                          className="se-primary px-3.5 py-1.5 text-[11px] font-semibold shrink-0 cursor-pointer"
                        >
                          Start Recovery
                        </button>
                      ) : (
                        <span className="rounded-full bg-emerald-100 px-3 py-1 text-[10px] font-bold uppercase text-emerald-800 shrink-0">
                          {item.recovery_status.replace("_", " ")}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {rescheduleTarget && (
        <ModalShell
          title="Reschedule Follow-Up"
          subtitle={`Lead: ${rescheduleTarget.lead_name}`}
          onClose={() => setRescheduleTarget(null)}
        >
          <form onSubmit={handleRescheduleSubmit} className="space-y-4">
            <label className="block">
              <span className="text-[12px] font-semibold text-gray-600">New Due Date &amp; Time</span>
              <input
                type="datetime-local"
                value={rescheduleInput}
                onChange={(e) => setRescheduleInput(e.target.value)}
                required
                className="mt-1.5 w-full rounded-xl border border-gray-200 px-3 py-2 text-[13px]"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRescheduleTarget(null)}
                className="rounded-xl border border-gray-200 px-4 py-2 text-[12px] font-semibold text-gray-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={rescheduleReminder.isPending}
                className="se-primary px-5 py-2 text-[12px] font-semibold cursor-pointer"
              >
                {rescheduleReminder.isPending ? "Saving…" : "Save"}
              </button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
}
