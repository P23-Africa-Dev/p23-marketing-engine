import { http, HttpResponse } from "msw";
import { getCurrentUser, getLeadById, getLeads, getMembers, updateLead } from "../db/store";
import { withLatency } from "../utils/latency";
import { CRM_LEAD_SOURCES, CRM_LEAD_STAGES, normalizeLeadSource, normalizeLeadStage } from "@/lib/crm/stages";
import type { ActivityEvent } from "@/lib/api/contracts/crm-activity";
import type {
  AutomationDashboardData,
  AutomationSettings,
  FollowUpReminder,
} from "@/lib/api/contracts/crm-automation";
import type { CrmAnalyticsResponse } from "@/lib/api/contracts/crm-analytics";
import type { CrmLead } from "@/lib/api/contracts/crm-lead";

/** Seed leads may carry demo-only fields the contract does not declare. */
type LooseLead = CrmLead & Record<string, unknown>;

const nowMs = () => Date.now();
const hoursAgo = (h: number) => new Date(nowMs() - h * 3600_000).toISOString();
const hoursFromNow = (h: number) => new Date(nowMs() + h * 3600_000).toISOString();
const daysAgo = (d: number) => new Date(nowMs() - d * 86400_000).toISOString();

let automationSettingsState: AutomationSettings = {
  inactivity_threshold_days: 7,
  reminder_lead_hours: 2,
  overdue_escalation_enabled: true,
  hot_triggers: {
    repeated_enquiry: true,
    meeting_requested: true,
    quote_requested: true,
  },
  recovery_min_days: 30,
  recovery_max_days: 60,
  recovery_auto_task_enabled: true,
};

const timelineByLead = new Map<number, ActivityEvent[]>();
let remindersState: FollowUpReminder[] | null = null;
const recoveryStatusOverrides = new Map<number, "eligible" | "in_progress" | "recovered" | "exhausted">();

function ensureLeadTimeline(leadId: number): ActivityEvent[] {
  const existing = timelineByLead.get(leadId);
  if (existing) return existing;
  const lead = getLeadById(leadId);
  const stage = normalizeLeadStage(lead?.status);
  const seeded: ActivityEvent[] = [
    {
      id: `evt-${leadId}-1`,
      lead_id: leadId,
      type: "enquiry",
      actor_name: lead?.name ?? "Lead",
      summary: `Submitted initial enquiry via ${lead?.source ?? "website"}`,
      created_at: lead?.created_at ?? daysAgo(12),
    },
    {
      id: `evt-${leadId}-2`,
      lead_id: leadId,
      type: "stage_change",
      actor_name: lead?.assignee?.name ?? "System",
      summary: `Moved stage from New to ${CRM_LEAD_STAGES.find((s) => s.id === stage)?.label ?? "Contacted"}`,
      metadata: { from_stage: "new", to_stage: stage },
      created_at: daysAgo(5),
    },
    ...(lead?.score && lead.score >= 75
      ? [
          {
            id: `evt-${leadId}-3`,
            lead_id: leadId,
            type: "automation_trigger" as const,
            actor_name: "CRM Automation",
            summary: "Flagged as Hot Lead: Requested Quote",
            metadata: { reason: "Requested Quote" },
            created_at: hoursAgo(6),
          },
        ]
      : []),
  ];
  seeded.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  timelineByLead.set(leadId, seeded);
  return seeded;
}

function computeBucket(dueAt: string): "overdue" | "due_today" | "upcoming" {
  const due = new Date(dueAt);
  const now = new Date();
  if (due.getTime() < now.getTime()) return "overdue";
  if (
    due.getUTCFullYear() === now.getUTCFullYear() &&
    due.getUTCMonth() === now.getUTCMonth() &&
    due.getUTCDate() === now.getUTCDate()
  ) {
    return "due_today";
  }
  return "upcoming";
}

function ensureReminders(): FollowUpReminder[] {
  if (remindersState) return remindersState;
  const leads = getLeads();
  const sample = leads.slice(0, 6);
  remindersState = [
    {
      id: "rem-1",
      lead_id: sample[0]?.id ?? 1,
      lead_name: sample[0]?.name ?? "Adaeze Nwosu",
      company_name: sample[0]?.company_name ?? "Lagos FinTech",
      owner_id: sample[0]?.assigned_to_user_id ?? 1,
      owner_name: sample[0]?.assignee?.name ?? "Amara Okafor",
      note: "Follow up on enterprise pricing proposal",
      due_at: hoursAgo(5),
      bucket: "overdue",
      completed_at: null,
    },
    {
      id: "rem-2",
      lead_id: sample[1]?.id ?? 2,
      lead_name: sample[1]?.name ?? "Chidi Eze",
      company_name: sample[1]?.company_name ?? "Nairobi Cloud",
      owner_id: sample[1]?.assigned_to_user_id ?? 2,
      owner_name: sample[1]?.assignee?.name ?? "Tunde Bello",
      note: "Send onboarding deck and SLA sheet",
      due_at: hoursAgo(2),
      bucket: "overdue",
      completed_at: null,
    },
    {
      id: "rem-3",
      lead_id: sample[2]?.id ?? 3,
      lead_name: sample[2]?.name ?? "Fatima Diallo",
      company_name: sample[2]?.company_name ?? "Dakar Logistics",
      owner_id: sample[2]?.assigned_to_user_id ?? 1,
      owner_name: sample[2]?.assignee?.name ?? "Amara Okafor",
      note: "Discovery call confirmation",
      due_at: hoursFromNow(2),
      bucket: "due_today",
      completed_at: null,
    },
    {
      id: "rem-4",
      lead_id: sample[3]?.id ?? 4,
      lead_name: sample[3]?.name ?? "Kofi Mensah",
      company_name: sample[3]?.company_name ?? "Accra Energy",
      owner_id: sample[3]?.assigned_to_user_id ?? 3,
      owner_name: sample[3]?.assignee?.name ?? "Zainab Musa",
      note: "Quarterly check-in before renewal",
      due_at: hoursFromNow(36),
      bucket: "upcoming",
      completed_at: null,
    },
  ];
  return remindersState;
}

export const crmMvpHandlers = [
  // Inline duplicate check on email/phone blur
  http.get("*/crm/leads/check-duplicate", async ({ request }) => {
    await withLatency(120);
    const url = new URL(request.url);
    const email = (url.searchParams.get("email") ?? "").trim().toLowerCase();
    const phone = (url.searchParams.get("phone") ?? "").replace(/\D+/g, "");
    if (!email && !phone) {
      return HttpResponse.json({ success: true, data: { exists: false, match_field: null, lead: null } });
    }
    const leads = getLeads();
    const match = leads.find((l) => {
      const emailMatch = email && l.email?.trim().toLowerCase() === email;
      const phoneMatch = phone && (l.phone ?? "").replace(/\D+/g, "") === phone;
      return Boolean(emailMatch || phoneMatch);
    });
    if (!match) {
      return HttpResponse.json({ success: true, data: { exists: false, match_field: null, lead: null } });
    }
    const emailMatch = email && match.email?.trim().toLowerCase() === email;
    const phoneMatch = phone && (match.phone ?? "").replace(/\D+/g, "") === phone;
    return HttpResponse.json({
      success: true,
      data: {
        exists: true,
        match_field: emailMatch && phoneMatch ? "both" : emailMatch ? "email" : "phone",
        lead: {
          id: match.id,
          name: match.name,
          email: match.email,
          phone: match.phone,
          company_name: match.company_name,
          status: normalizeLeadStage(match.status),
        },
      },
    });
  }),

  // Bulk stage / owner update
  http.patch("*/crm/leads/bulk", async ({ request }) => {
    await withLatency(150);
    const body = (await request.json().catch(() => ({}))) as {
      lead_ids?: Array<number | string>;
      status?: string;
      assigned_to_user_id?: number | null;
    };
    const ids = (body.lead_ids ?? []).map(Number).filter((id) => !Number.isNaN(id));
    const members = getMembers();
    let updated = 0;
    for (const id of ids) {
      const patch: Record<string, unknown> = {};
      if (body.status) patch.status = normalizeLeadStage(body.status);
      if (body.assigned_to_user_id !== undefined) {
        patch.assigned_to_user_id = body.assigned_to_user_id;
        const member = members.find((m) => m.id === body.assigned_to_user_id);
        patch.assignee = member ? { id: member.id, name: member.name, email: member.email } : null;
      }
      if (updateLead(id, patch as Partial<CrmLead>)) {
        updated += 1;
      }
    }
    return HttpResponse.json({ success: true, data: { updated_count: updated } });
  }),

  // Lead polymorphic timeline GET & POST
  http.get("*/crm/leads/:id/timeline", async ({ params }) => {
    await withLatency(80);
    const id = Number(params.id);
    const items = ensureLeadTimeline(id);
    return HttpResponse.json({ success: true, data: { items } });
  }),

  http.post("*/crm/leads/:id/timeline", async ({ params, request }) => {
    await withLatency(100);
    const id = Number(params.id);
    const body = (await request.json().catch(() => ({}))) as {
      type: "note" | "call" | "email" | "follow_up";
      summary: string;
      due_at?: string;
      metadata?: Record<string, unknown>;
    };
    const user = getCurrentUser();
    const now = new Date().toISOString();
    const event: ActivityEvent = {
      id: `evt-${id}-${Date.now()}`,
      lead_id: id,
      type: body.type,
      actor_name: user.name,
      summary: body.summary,
      due_at: body.due_at ?? null,
      metadata: body.metadata ?? null,
      created_at: now,
    };
    const list = ensureLeadTimeline(id);
    list.unshift(event);
    timelineByLead.set(id, list);

    // Clear inactivity and update lead timestamp
    updateLead(id, {
      updated_at: now,
      last_activity_at: now,
      is_inactive: false,
    } as Partial<CrmLead>);

    // If follow-up scheduled, also add to reminders queue
    if (body.type === "follow_up" && body.due_at) {
      const lead = getLeadById(id);
      const reminders = ensureReminders();
      reminders.unshift({
        id: `rem-${Date.now()}`,
        lead_id: id,
        lead_name: lead?.name ?? `Lead #${id}`,
        company_name: lead?.company_name ?? null,
        owner_id: lead?.assigned_to_user_id ?? user.id,
        owner_name: lead?.assignee?.name ?? user.name,
        note: body.summary,
        due_at: body.due_at,
        bucket: computeBucket(body.due_at),
        completed_at: null,
      });
    }

    return HttpResponse.json({ success: true, data: { event } }, { status: 201 });
  }),

  // Automation Command Center dashboard
  http.get("*/crm/automation/dashboard", async () => {
    await withLatency(120);
    const leads = getLeads();
    const activeReminders = ensureReminders()
      .filter((r) => !r.completed_at)
      .map((r) => ({ ...r, bucket: computeBucket(r.due_at) }));

    const hotLeads = leads
      .filter((l, idx) => Boolean((l as LooseLead).is_hot) || (l.score ?? 0) >= 75 || idx < 3)
      .slice(0, 5)
      .map((l, idx) => ({
        lead_id: l.id,
        lead_name: l.name,
        company_name: l.company_name,
        phone: l.phone,
        email: l.email,
        owner_id: l.assigned_to_user_id,
        owner_name: l.assignee?.name ?? null,
        hot_trigger_reason:
          (l as LooseLead).hot_trigger_reason ||
          (idx % 3 === 0 ? "Quote Requested" : idx % 3 === 1 ? "2nd Enquiry in 24h" : "Meeting Requested"),
        triggered_at: hoursAgo(idx + 1),
      }));

    const inactiveLeads = leads
      .filter((l, idx) => {
        const stage = normalizeLeadStage(l.status);
        if (stage === "converted" || stage === "lost") return false;
        if ((l as LooseLead).is_inactive === false) return false;
        return Boolean((l as LooseLead).is_inactive) || idx % 4 === 1;
      })
      .slice(0, 6)
      .map((l, idx) => ({
        lead_id: l.id,
        lead_name: l.name,
        company_name: l.company_name,
        stage: normalizeLeadStage(l.status),
        owner_id: l.assigned_to_user_id,
        owner_name: l.assignee?.name ?? "Unassigned",
        last_activity_at: daysAgo(automationSettingsState.inactivity_threshold_days + idx + 2),
        days_inactive: automationSettingsState.inactivity_threshold_days + idx + 2,
      }));

    const recoveryQueue = leads
      .filter((l, idx) => normalizeLeadStage(l.status) === "lost" || idx >= Math.max(0, leads.length - 4))
      .slice(0, 5)
      .map((l, idx) => ({
        lead_id: l.id,
        lead_name: l.name,
        company_name: l.company_name,
        owner_id: l.assigned_to_user_id,
        owner_name: l.assignee?.name ?? "Unassigned",
        lost_at: daysAgo(34 + idx * 5),
        days_since_lost: 34 + idx * 5,
        recovery_status: recoveryStatusOverrides.get(l.id) ?? ((l as LooseLead).recovery_status || "eligible"),
      }));

    const payload: AutomationDashboardData = {
      reminders: activeReminders,
      hot_leads: hotLeads,
      inactive_leads: inactiveLeads,
      recovery_queue: recoveryQueue,
      counts: {
        overdue_reminders: activeReminders.filter((r) => r.bucket === "overdue").length,
        due_today_reminders: activeReminders.filter((r) => r.bucket === "due_today").length,
        hot_leads: hotLeads.length,
        inactive_leads: inactiveLeads.length,
        eligible_recovery: recoveryQueue.filter((r) => r.recovery_status === "eligible").length,
      },
    };

    return HttpResponse.json({ success: true, data: payload });
  }),

  // Complete reminder
  http.post("*/crm/automation/reminders/:id/complete", async ({ params }) => {
    await withLatency(90);
    const id = String(params.id);
    const now = new Date().toISOString();
    remindersState = ensureReminders().map((r) =>
      r.id === id ? { ...r, completed_at: now } : r,
    );
    return HttpResponse.json({ success: true, data: { id, completed_at: now } });
  }),

  // Reschedule reminder
  http.patch("*/crm/automation/reminders/:id", async ({ params, request }) => {
    await withLatency(90);
    const id = String(params.id);
    const body = (await request.json().catch(() => ({}))) as { due_at?: string };
    const nextDue = body.due_at ?? hoursFromNow(24);
    remindersState = ensureReminders().map((r) =>
      r.id === id ? { ...r, due_at: nextDue, bucket: computeBucket(nextDue) } : r,
    );
    return HttpResponse.json({ success: true, data: { id, due_at: nextDue } });
  }),

  // Claim hot lead
  http.post("*/crm/automation/hot-leads/:id/claim", async ({ params, request }) => {
    await withLatency(90);
    const leadId = Number(params.id);
    const body = (await request.json().catch(() => ({}))) as { owner_id?: number };
    const members = getMembers();
    const owner = members.find((m) => m.id === body.owner_id) ?? getCurrentUser();
    updateLead(leadId, {
      assigned_to_user_id: owner.id,
      assignee: { id: owner.id, name: owner.name, email: owner.email },
    } as Partial<CrmLead>);
    return HttpResponse.json({ success: true, data: { lead_id: leadId, owner_id: owner.id } });
  }),

  // Start lost lead recovery
  http.post("*/crm/automation/recovery/:id/start", async ({ params }) => {
    await withLatency(100);
    const leadId = Number(params.id);
    recoveryStatusOverrides.set(leadId, "in_progress");
    const lead = getLeadById(leadId);
    const user = getCurrentUser();
    const dueAt = hoursFromNow(24);
    ensureReminders().unshift({
      id: `rem-rec-${Date.now()}`,
      lead_id: leadId,
      lead_name: lead?.name ?? `Lead #${leadId}`,
      company_name: lead?.company_name ?? null,
      owner_id: lead?.assigned_to_user_id ?? user.id,
      owner_name: lead?.assignee?.name ?? user.name,
      note: "Lost lead recovery outreach",
      due_at: dueAt,
      bucket: "upcoming",
      completed_at: null,
    });
    const list = ensureLeadTimeline(leadId);
    list.unshift({
      id: `evt-rec-${Date.now()}`,
      lead_id: leadId,
      type: "automation_trigger",
      actor_name: user.name,
      summary: "Started Lost Lead Recovery workflow & scheduled follow-up",
      created_at: new Date().toISOString(),
    });
    return HttpResponse.json({
      success: true,
      data: { lead_id: leadId, recovery_status: "in_progress" },
    });
  }),

  // Admin Automation Settings GET & PUT
  http.get("*/crm/automation/settings", async () => {
    await withLatency(80);
    return HttpResponse.json({ success: true, data: automationSettingsState });
  }),

  http.put("*/crm/automation/settings", async ({ request }) => {
    await withLatency(120);
    const body = (await request.json().catch(() => ({}))) as Partial<AutomationSettings>;
    automationSettingsState = {
      ...automationSettingsState,
      ...body,
      hot_triggers: {
        ...automationSettingsState.hot_triggers,
        ...(body.hot_triggers ?? {}),
      },
    };
    return HttpResponse.json({ success: true, data: automationSettingsState });
  }),

  // CRM Analytics Dashboard
  http.get("*/crm/analytics/dashboard", async ({ request }) => {
    await withLatency(140);
    const url = new URL(request.url);
    const sourceFilter = url.searchParams.get("source");
    const stageFilter = url.searchParams.get("stage");
    const ownerFilter = url.searchParams.get("owner_id");

    let leads = getLeads();
    if (sourceFilter && sourceFilter !== "all") {
      leads = leads.filter((l) => normalizeLeadSource(l.source) === sourceFilter);
    }
    if (stageFilter && stageFilter !== "all") {
      leads = leads.filter((l) => normalizeLeadStage(l.status) === stageFilter);
    }
    if (ownerFilter && ownerFilter !== "all") {
      leads = leads.filter((l) => String(l.assigned_to_user_id) === ownerFilter);
    }

    const countsByStage: Record<string, number> = {
      new: 0,
      contacted: 0,
      qualified: 0,
      proposal_sent: 0,
      converted: 0,
      lost: 0,
    };
    for (const lead of leads) {
      countsByStage[normalizeLeadStage(lead.status)] += 1;
    }

    const total = leads.length;
    const kpis = [
      { key: "total" as const, label: "Total Leads", count: total, delta_pct: 12.4 },
      { key: "new" as const, label: "New", count: countsByStage.new, delta_pct: 8.1 },
      { key: "contacted" as const, label: "Contacted", count: countsByStage.contacted, delta_pct: 5.6 },
      { key: "qualified" as const, label: "Qualified", count: countsByStage.qualified, delta_pct: 14.2 },
      { key: "converted" as const, label: "Converted", count: countsByStage.converted, delta_pct: 18.9 },
      { key: "lost" as const, label: "Lost", count: countsByStage.lost, delta_pct: -4.3 },
    ];

    const funnelStages = CRM_LEAD_STAGES.filter((s) => s.id !== "lost");
    const funnel = funnelStages.map((stage, idx) => {
      const count = countsByStage[stage.id] ?? 0;
      const conversionPct = total > 0 ? Math.round((count / total) * 100) : 0;
      return {
        stage: stage.id,
        label: stage.label,
        count: count || Math.max(0, total - idx * 2),
        conversion_pct: conversionPct,
        color: stage.color,
      };
    });

    const pipeline_distribution = CRM_LEAD_STAGES.map((s) => ({
      stage: s.id,
      label: s.label,
      count: countsByStage[s.id] ?? 0,
      color: s.color,
    }));

    const source_breakdown = CRM_LEAD_SOURCES.map((src) => {
      const matching = leads.filter((l) => normalizeLeadSource(l.source) === src.id);
      const converted = matching.filter((l) => normalizeLeadStage(l.status) === "converted").length;
      return {
        source: src.id,
        label: src.label,
        volume: matching.length,
        converted,
        conversion_rate_pct: matching.length > 0 ? Math.round((converted / matching.length) * 100) : 0,
      };
    });

    const allReminders = ensureReminders();
    const completedReminders = allReminders.filter((r) => Boolean(r.completed_at)).length;
    const overdueReminders = allReminders.filter((r) => !r.completed_at && computeBucket(r.due_at) === "overdue").length;
    const pendingReminders = allReminders.filter((r) => !r.completed_at).length;

    const members = getMembers().filter((m) => m.status === "active");
    const rep_leaderboard = members.map((rep, idx) => {
      const assigned = leads.filter((l) => l.assigned_to_user_id === rep.id);
      const conversions = assigned.filter((l) => normalizeLeadStage(l.status) === "converted").length;
      const lost = assigned.filter((l) => normalizeLeadStage(l.status) === "lost").length;
      return {
        rep_id: rep.id,
        rep_name: rep.name,
        assigned_leads: assigned.length,
        completed_follow_ups: 6 + idx * 3,
        overdue_tasks: idx === 0 ? 1 : idx % 3,
        conversions,
        conversion_rate_pct: assigned.length > 0 ? Math.round((conversions / assigned.length) * 100) : 0,
        lost_leads: lost,
      };
    });

    const data: CrmAnalyticsResponse = {
      kpis,
      funnel,
      pipeline_distribution,
      source_breakdown,
      automation_roi: {
        reminders_generated: allReminders.length + 14,
        reminders_completed: completedReminders + 11,
        reminders_pending: pendingReminders,
        reminders_overdue: overdueReminders,
        completion_rate_pct: Math.round(((completedReminders + 11) / (allReminders.length + 14)) * 100),
        hot_leads_identified: Math.max(3, Math.round(total * 0.2)),
        inactive_alerts_triggered: Math.max(2, Math.round(total * 0.15)),
        lost_leads_recovered: Array.from(recoveryStatusOverrides.values()).filter((v) => v === "in_progress" || v === "recovered").length + 2,
      },
      rep_leaderboard,
    };

    return HttpResponse.json({ success: true, data });
  }),
];
