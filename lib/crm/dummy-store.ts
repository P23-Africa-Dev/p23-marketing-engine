"use client";

import type { CrmLead, DuplicateCheckResponse } from "@/lib/api/contracts/crm-lead";
import type { DuplicateReview } from "@/lib/api/contracts/duplicate";
import type { ActivityEvent, CreateActivityPayload } from "@/lib/api/contracts/crm-activity";
import type {
  AutomationDashboardData,
  AutomationSettings,
  FollowUpReminder,
  HotLeadAlert,
  InactiveLeadAlert,
  RecoveryQueueItem,
} from "@/lib/api/contracts/crm-automation";
import type { CrmAnalyticsFilters, CrmAnalyticsResponse } from "@/lib/api/contracts/crm-analytics";
import { CRM_LEAD_SOURCES, CRM_LEAD_STAGES } from "@/lib/crm/stages";

const STORAGE_KEY = "p23-crm-mvp-dummy:v1";

type DummyMvpState = {
  version: string;
  timelines: Record<string, ActivityEvent[]>;
  reminders: FollowUpReminder[];
  hotLeads: HotLeadAlert[];
  inactiveLeads: InactiveLeadAlert[];
  recoveryQueue: RecoveryQueueItem[];
  duplicateReviews: DuplicateReview[];
  settings: AutomationSettings;
};

let memoryState: DummyMvpState | null = null;
let fallbackActive = false;
const fallbackListeners = new Set<() => void>();

function notifyFallbackListeners() {
  fallbackListeners.forEach((fn) => fn());
}

export function markCrmFallbackActive() {
  if (!fallbackActive) {
    fallbackActive = true;
    notifyFallbackListeners();
  }
}

export function isCrmFallbackActive(): boolean {
  return fallbackActive;
}

export function subscribeCrmFallback(listener: () => void): () => void {
  fallbackListeners.add(listener);
  return () => {
    fallbackListeners.delete(listener);
  };
}

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3600_000).toISOString();
}

function hoursFromNow(hours: number): string {
  return new Date(Date.now() + hours * 3600_000).toISOString();
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86400_000).toISOString();
}

function computeReminderBucket(dueAt: string): "overdue" | "due_today" | "upcoming" {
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

function buildSeedState(): DummyMvpState {
  const reminders: FollowUpReminder[] = [
    {
      id: "dummy-rem-1",
      lead_id: 101,
      lead_name: "Adaeze Nwosu",
      company_name: "Lagos FinTech Group",
      owner_id: 1,
      owner_name: "Amara Okafor",
      note: "Follow up on Q2 enterprise pricing proposal",
      due_at: hoursAgo(6),
      bucket: "overdue",
      completed_at: null,
    },
    {
      id: "dummy-rem-2",
      lead_id: 102,
      lead_name: "Chidi Eze",
      company_name: "Nairobi Cloud Systems",
      owner_id: 2,
      owner_name: "Tunde Bello",
      note: "Send security compliance checklist & SLA",
      due_at: hoursAgo(2),
      bucket: "overdue",
      completed_at: null,
    },
    {
      id: "dummy-rem-3",
      lead_id: 103,
      lead_name: "Fatima Diallo",
      company_name: "Dakar Logistics Ltd",
      owner_id: 1,
      owner_name: "Amara Okafor",
      note: "Confirm discovery call agenda with operations lead",
      due_at: hoursFromNow(3),
      bucket: "due_today",
      completed_at: null,
    },
    {
      id: "dummy-rem-4",
      lead_id: 104,
      lead_name: "Kofi Mensah",
      company_name: "Accra Energy Partners",
      owner_id: 3,
      owner_name: "Zainab Musa",
      note: "Share revised implementation timeline",
      due_at: hoursFromNow(30),
      bucket: "upcoming",
      completed_at: null,
    },
  ];

  const hotLeads: HotLeadAlert[] = [
    {
      lead_id: 101,
      lead_name: "Adaeze Nwosu",
      company_name: "Lagos FinTech Group",
      phone: "+2348012345678",
      email: "adaeze@lagosfintech.io",
      owner_id: null,
      owner_name: null,
      hot_trigger_reason: "Quote Requested",
      triggered_at: hoursAgo(1),
    },
    {
      lead_id: 105,
      lead_name: "Samuel Osei",
      company_name: "Kumasi AgriTech",
      phone: "+233201112233",
      email: "samuel@kumasiagri.com",
      owner_id: 1,
      owner_name: "Amara Okafor",
      hot_trigger_reason: "2nd Enquiry in 24h",
      triggered_at: hoursAgo(3),
    },
    {
      lead_id: 106,
      lead_name: "Nadia Benali",
      company_name: "Casablanca Retail Hub",
      phone: "+212600123456",
      email: "nadia@casaretail.ma",
      owner_id: null,
      owner_name: null,
      hot_trigger_reason: "Meeting Requested",
      triggered_at: hoursAgo(5),
    },
  ];

  const inactiveLeads: InactiveLeadAlert[] = [
    {
      lead_id: 107,
      lead_name: "Ibrahim Garba",
      company_name: "Abuja Infrastructure Co",
      stage: "contacted",
      owner_id: 2,
      owner_name: "Tunde Bello",
      last_activity_at: daysAgo(9),
      days_inactive: 9,
    },
    {
      lead_id: 108,
      lead_name: "Grace Wanjiku",
      company_name: "Mombasa Freight & Port",
      stage: "qualified",
      owner_id: 1,
      owner_name: "Amara Okafor",
      last_activity_at: daysAgo(12),
      days_inactive: 12,
    },
    {
      lead_id: 109,
      lead_name: "David Kamau",
      company_name: "Rift Valley Solar",
      stage: "proposal_sent",
      owner_id: 3,
      owner_name: "Zainab Musa",
      last_activity_at: daysAgo(15),
      days_inactive: 15,
    },
  ];

  const recoveryQueue: RecoveryQueueItem[] = [
    {
      lead_id: 110,
      lead_name: "Yusuf Abdullahi",
      company_name: "Kano Textiles PLC",
      owner_id: 2,
      owner_name: "Tunde Bello",
      lost_at: daysAgo(35),
      days_since_lost: 35,
      recovery_status: "eligible",
    },
    {
      lead_id: 111,
      lead_name: "Lindiwe Dlamini",
      company_name: "Johannesburg HealthTech",
      owner_id: 1,
      owner_name: "Amara Okafor",
      lost_at: daysAgo(44),
      days_since_lost: 44,
      recovery_status: "eligible",
    },
    {
      lead_id: 112,
      lead_name: "Jean-Paul Habimana",
      company_name: "Kigali Mobility Labs",
      owner_id: 3,
      owner_name: "Zainab Musa",
      lost_at: daysAgo(52),
      days_since_lost: 52,
      recovery_status: "in_progress",
    },
  ];

  return {
    version: STORAGE_KEY,
    timelines: {},
    reminders,
    hotLeads,
    inactiveLeads,
    recoveryQueue,
    duplicateReviews: [
      {
        id: 501,
        existing_lead_id: 101,
        existing_lead: {
          id: 101,
          organization_id: 1,
          name: "Adaeze Nwosu",
          source: "website",
          capture_method: "website_form",
          channel: "website",
          status: "contacted",
          priority: "high",
          email: "adaeze@lagosfintech.io",
          phone: "+2348012345678",
          company_name: "Lagos FinTech Group",
          position: "VP Operations",
          summary: "Requested enterprise pricing quote via website form.",
          budget_amount: 18500,
          budget_currency: "USD",
          location: "Lagos, Nigeria",
          logo_url: null,
          contacts: [],
          profile_urls: [],
          assigned_to_user_id: 1,
          assignee: { id: 1, name: "Amara Okafor", email: "amara@p23africa.com" },
          created_by_user_id: 1,
          creator: { id: 1, name: "Amara Okafor", email: "amara@p23africa.com" },
          primary_interest: { id: 1, name: "Enterprise CRM" },
          interests: [{ id: 1, name: "Enterprise CRM" }],
          score: 88,
          pipeline_id: 1,
          is_hot: true,
          is_inactive: false,
          created_at: daysAgo(10),
        },
        candidate_lead: {
          name: "Adaeze N.",
          email: "a.nwosu@lagosfintech.io",
          phone: "+2348012345678",
          company_name: "Lagos FinTech",
          position: "Operations Lead",
          channel: "linkedin",
          capture_method: "import",
          summary: "Imported from Q4 FinTech Summit CSV list.",
          profile_urls: [],
        },
        match_reason: "Exact phone number match (+2348012345678)",
        match_field: "phone",
        status: "pending",
        created_at: hoursAgo(3),
      },
      {
        id: 502,
        existing_lead_id: 105,
        existing_lead: {
          id: 105,
          organization_id: 1,
          name: "Samuel Osei",
          source: "referral",
          capture_method: "manual",
          channel: "referral",
          status: "qualified",
          priority: "medium",
          email: "samuel@kumasiagri.com",
          phone: "+233201112233",
          company_name: "Kumasi AgriTech",
          position: "Managing Director",
          summary: "Referred by partner network in Accra.",
          budget_amount: 12000,
          budget_currency: "USD",
          location: "Kumasi, Ghana",
          logo_url: null,
          contacts: [],
          profile_urls: [],
          assigned_to_user_id: 1,
          assignee: { id: 1, name: "Amara Okafor", email: "amara@p23africa.com" },
          created_by_user_id: 1,
          creator: { id: 1, name: "Amara Okafor", email: "amara@p23africa.com" },
          primary_interest: { id: 2, name: "B2B Market Entry" },
          interests: [{ id: 2, name: "B2B Market Entry" }],
          score: 82,
          pipeline_id: 1,
          is_hot: true,
          is_inactive: false,
          created_at: daysAgo(14),
        },
        candidate_lead: {
          name: "Sam Osei",
          email: "samuel@kumasiagri.com",
          phone: "+233209998877",
          company_name: "Kumasi AgriTech Ltd",
          position: "MD",
          channel: "website",
          capture_method: "website_form",
          summary: "Submitted second enquiry requesting demo.",
          profile_urls: [],
        },
        match_reason: "Exact email match (samuel@kumasiagri.com)",
        match_field: "email",
        status: "pending",
        created_at: hoursAgo(7),
      },
    ],
    settings: {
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
    },
  };
}

function loadState(): DummyMvpState {
  if (memoryState) return memoryState;
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as DummyMvpState;
        if (parsed.version === STORAGE_KEY) {
          if (!Array.isArray(parsed.duplicateReviews)) {
            parsed.duplicateReviews = buildSeedState().duplicateReviews;
          }
          memoryState = parsed;
          return memoryState;
        }
      }
    } catch {
      // Ignore storage errors and rebuild seed state
    }
  }
  memoryState = buildSeedState();
  saveState(memoryState);
  return memoryState;
}

function saveState(next: DummyMvpState) {
  memoryState = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
}

export function resetCrmDummyStore() {
  const fresh = buildSeedState();
  saveState(fresh);
  return fresh;
}

function ensureTimelineForLead(state: DummyMvpState, leadId: number | string): ActivityEvent[] {
  const key = String(leadId);
  if (state.timelines[key]) return state.timelines[key];
  const numericId = Number(leadId) || 1;
  const seeded: ActivityEvent[] = [
    {
      id: `dummy-evt-${key}-3`,
      lead_id: numericId,
      type: "automation_trigger",
      actor_name: "CRM Automation",
      summary: "Flagged as Hot Lead: Requested Quote",
      metadata: { reason: "Requested Quote" },
      created_at: hoursAgo(4),
    },
    {
      id: `dummy-evt-${key}-2`,
      lead_id: numericId,
      type: "stage_change",
      actor_name: "Amara Okafor",
      summary: "Moved stage from New to Contacted",
      metadata: { from_stage: "new", to_stage: "contacted" },
      created_at: daysAgo(2),
    },
    {
      id: `dummy-evt-${key}-1`,
      lead_id: numericId,
      type: "enquiry",
      actor_name: "Website Capture",
      summary: "Lead submitted enquiry via Website Form",
      created_at: daysAgo(6),
    },
  ];
  state.timelines[key] = seeded;
  saveState(state);
  return seeded;
}

export function dummyCheckLeadDuplicate(params: {
  email?: string;
  phone?: string;
}): DuplicateCheckResponse {
  const state = loadState();
  const email = (params.email ?? "").trim().toLowerCase();
  const phone = (params.phone ?? "").replace(/\D+/g, "");
  if (!email && !phone) {
    return { exists: false, match_field: null, lead: null };
  }

  const match = state.hotLeads.find((l) => {
    const emailMatch = Boolean(email && l.email?.toLowerCase() === email);
    const phoneMatch = Boolean(phone && (l.phone ?? "").replace(/\D+/g, "") === phone);
    return emailMatch || phoneMatch;
  });

  if (!match) {
    return { exists: false, match_field: null, lead: null };
  }

  const emailMatch = Boolean(email && match.email?.toLowerCase() === email);
  const phoneMatch = Boolean(phone && (match.phone ?? "").replace(/\D+/g, "") === phone);

  return {
    exists: true,
    match_field: emailMatch && phoneMatch ? "both" : emailMatch ? "email" : "phone",
    lead: {
      id: match.lead_id,
      name: match.lead_name,
      email: match.email,
      phone: match.phone,
      company_name: match.company_name,
      status: "contacted",
    },
  };
}

export function dummyGetLeadTimeline(leadId: number | string): ActivityEvent[] {
  const state = loadState();
  return [...ensureTimelineForLead(state, leadId)];
}

export function dummyCreateLeadActivityEvent(
  leadId: number | string,
  payload: CreateActivityPayload,
  actorName = "You",
): ActivityEvent {
  const state = loadState();
  const key = String(leadId);
  const numericId = Number(leadId) || 1;
  const now = new Date().toISOString();

  const event: ActivityEvent = {
    id: `dummy-evt-${key}-${Date.now()}`,
    lead_id: numericId,
    type: payload.type,
    actor_name: actorName,
    summary: payload.summary,
    due_at: payload.due_at ?? null,
    metadata: payload.metadata ?? null,
    created_at: now,
  };

  const timeline = ensureTimelineForLead(state, leadId);
  state.timelines[key] = [event, ...timeline];

  // Clear inactive alert for this lead if present
  state.inactiveLeads = state.inactiveLeads.filter((l) => String(l.lead_id) !== key);

  // If follow-up scheduled, add to reminders queue
  if (payload.type === "follow_up" && payload.due_at) {
    const knownLead =
      state.hotLeads.find((l) => String(l.lead_id) === key) ??
      state.reminders.find((r) => String(r.lead_id) === key);
    state.reminders.unshift({
      id: `dummy-rem-${Date.now()}`,
      lead_id: numericId,
      lead_name: knownLead?.lead_name ?? `Lead #${key}`,
      company_name: knownLead?.company_name ?? null,
      owner_id: 1,
      owner_name: actorName,
      note: payload.summary,
      due_at: payload.due_at,
      bucket: computeReminderBucket(payload.due_at),
      completed_at: null,
    });
  }

  saveState(state);
  return event;
}

export function dummyGetAutomationDashboard(): AutomationDashboardData {
  const state = loadState();
  const openReminders = state.reminders
    .filter((r) => !r.completed_at)
    .map((r) => ({ ...r, bucket: computeReminderBucket(r.due_at) }));

  return {
    reminders: openReminders,
    hot_leads: [...state.hotLeads],
    inactive_leads: [...state.inactiveLeads],
    recovery_queue: [...state.recoveryQueue],
    counts: {
      overdue_reminders: openReminders.filter((r) => r.bucket === "overdue").length,
      due_today_reminders: openReminders.filter((r) => r.bucket === "due_today").length,
      hot_leads: state.hotLeads.length,
      inactive_leads: state.inactiveLeads.length,
      eligible_recovery: state.recoveryQueue.filter((i) => i.recovery_status === "eligible").length,
    },
  };
}

export function dummyCompleteReminder(reminderId: string): { id: string; completed_at: string } {
  const state = loadState();
  const now = new Date().toISOString();
  state.reminders = state.reminders.map((r) =>
    r.id === reminderId ? { ...r, completed_at: now } : r,
  );
  saveState(state);
  return { id: reminderId, completed_at: now };
}

export function dummyRescheduleReminder(
  reminderId: string,
  dueAt: string,
): { id: string; due_at: string } {
  const state = loadState();
  state.reminders = state.reminders.map((r) =>
    r.id === reminderId ? { ...r, due_at: dueAt, bucket: computeReminderBucket(dueAt) } : r,
  );
  saveState(state);
  return { id: reminderId, due_at: dueAt };
}

export function dummyClaimHotLead(
  leadId: number | string,
  ownerId: number,
  ownerName = "You",
): { lead_id: number; owner_id: number } {
  const state = loadState();
  state.hotLeads = state.hotLeads.map((l) =>
    String(l.lead_id) === String(leadId)
      ? { ...l, owner_id: ownerId, owner_name: ownerName }
      : l,
  );
  saveState(state);
  return { lead_id: Number(leadId), owner_id: ownerId };
}

export function dummyStartLeadRecovery(
  leadId: number | string,
): { lead_id: number; recovery_status: "in_progress" } {
  const state = loadState();
  const target = state.recoveryQueue.find((i) => String(i.lead_id) === String(leadId));
  state.recoveryQueue = state.recoveryQueue.map((i) =>
    String(i.lead_id) === String(leadId) ? { ...i, recovery_status: "in_progress" } : i,
  );

  if (target && state.settings.recovery_auto_task_enabled) {
    const dueAt = hoursFromNow(24);
    state.reminders.unshift({
      id: `dummy-rem-rec-${Date.now()}`,
      lead_id: target.lead_id,
      lead_name: target.lead_name,
      company_name: target.company_name,
      owner_id: target.owner_id,
      owner_name: target.owner_name,
      note: "Lost lead recovery outreach",
      due_at: dueAt,
      bucket: computeReminderBucket(dueAt),
      completed_at: null,
    });
  }

  const timeline = ensureTimelineForLead(state, leadId);
  state.timelines[String(leadId)] = [
    {
      id: `dummy-evt-rec-${Date.now()}`,
      lead_id: Number(leadId) || 1,
      type: "automation_trigger",
      actor_name: "CRM Automation",
      summary: "Started Lost Lead Recovery workflow & created 24h follow-up task",
      created_at: new Date().toISOString(),
    },
    ...timeline,
  ];

  saveState(state);
  return { lead_id: Number(leadId), recovery_status: "in_progress" };
}

export function dummyGetAutomationSettings(): AutomationSettings {
  return { ...loadState().settings };
}

export function dummyUpdateAutomationSettings(payload: AutomationSettings): AutomationSettings {
  const state = loadState();
  state.settings = {
    ...payload,
    hot_triggers: { ...payload.hot_triggers },
  };
  saveState(state);
  return state.settings;
}

export function dummyGetCrmAnalyticsDashboard(
  filters: CrmAnalyticsFilters,
): CrmAnalyticsResponse {
  const state = loadState();
  const presetFactor =
    filters.preset === "7d" ? 0.35 : filters.preset === "90d" ? 2.4 : 1;
  const sourceFactor = filters.source && filters.source !== "all" ? 0.45 : 1;
  const ownerFactor = filters.owner_id && filters.owner_id !== "all" ? 0.38 : 1;
  const scale = (n: number) => Math.max(1, Math.round(n * presetFactor * sourceFactor * ownerFactor));

  const stageCounts: Record<string, number> = {
    new: scale(46),
    contacted: scale(34),
    qualified: scale(26),
    proposal_sent: scale(18),
    converted: scale(14),
    lost: scale(11),
  };

  if (filters.stage && filters.stage !== "all") {
    for (const key of Object.keys(stageCounts)) {
      if (key !== filters.stage) stageCounts[key] = 0;
    }
  }

  const total = Object.values(stageCounts).reduce((a, b) => a + b, 0);

  const completedReminders = state.reminders.filter((r) => Boolean(r.completed_at)).length + scale(18);
  const openReminders = state.reminders.filter((r) => !r.completed_at);
  const overdueReminders = openReminders.filter((r) => computeReminderBucket(r.due_at) === "overdue").length;
  const generatedReminders = completedReminders + openReminders.length;

  const sourceMultipliers: Record<string, [number, number]> = {
    website: [0.34, 0.24],
    social_media: [0.24, 0.16],
    referral: [0.18, 0.38],
    manual: [0.14, 0.2],
    bulk_import: [0.1, 0.12],
  };

  return {
    kpis: [
      { key: "total", label: "Total Leads", count: total, delta_pct: 14.2 },
      { key: "new", label: "New", count: stageCounts.new, delta_pct: 9.8 },
      { key: "contacted", label: "Contacted", count: stageCounts.contacted, delta_pct: 6.4 },
      { key: "qualified", label: "Qualified", count: stageCounts.qualified, delta_pct: 12.1 },
      { key: "converted", label: "Converted", count: stageCounts.converted, delta_pct: 19.5 },
      { key: "lost", label: "Lost", count: stageCounts.lost, delta_pct: -3.7 },
    ],
    funnel: CRM_LEAD_STAGES.filter((s) => s.id !== "lost").map((stage) => {
      const count = stageCounts[stage.id] ?? 0;
      return {
        stage: stage.id,
        label: stage.label,
        count,
        conversion_pct: total > 0 ? Math.round((count / total) * 100) : 0,
        color: stage.color,
      };
    }),
    pipeline_distribution: CRM_LEAD_STAGES.map((stage) => ({
      stage: stage.id,
      label: stage.label,
      count: stageCounts[stage.id] ?? 0,
      color: stage.color,
    })),
    source_breakdown: CRM_LEAD_SOURCES.map((src) => {
      const [share, convRate] = sourceMultipliers[src.id] ?? [0.15, 0.15];
      const volume =
        filters.source && filters.source !== "all"
          ? filters.source === src.id
            ? total
            : 0
          : Math.max(1, Math.round(total * share));
      const converted = Math.round(volume * convRate);
      return {
        source: src.id,
        label: src.label,
        volume,
        converted,
        conversion_rate_pct: volume > 0 ? Math.round((converted / volume) * 100) : 0,
      };
    }),
    automation_roi: {
      reminders_generated: generatedReminders,
      reminders_completed: completedReminders,
      reminders_pending: openReminders.length,
      reminders_overdue: overdueReminders,
      completion_rate_pct:
        generatedReminders > 0 ? Math.round((completedReminders / generatedReminders) * 100) : 0,
      hot_leads_identified: state.hotLeads.length + scale(7),
      inactive_alerts_triggered: state.inactiveLeads.length + scale(5),
      lost_leads_recovered:
        state.recoveryQueue.filter((i) => i.recovery_status !== "eligible").length + scale(3),
    },
    rep_leaderboard: [
      {
        rep_id: 1,
        rep_name: "Amara Okafor",
        assigned_leads: scale(48),
        completed_follow_ups: scale(31),
        overdue_tasks: 1,
        conversions: scale(11),
        conversion_rate_pct: 23,
        lost_leads: scale(4),
      },
      {
        rep_id: 2,
        rep_name: "Tunde Bello",
        assigned_leads: scale(41),
        completed_follow_ups: scale(24),
        overdue_tasks: 2,
        conversions: scale(8),
        conversion_rate_pct: 20,
        lost_leads: scale(5),
      },
      {
        rep_id: 3,
        rep_name: "Zainab Musa",
        assigned_leads: scale(35),
        completed_follow_ups: scale(27),
        overdue_tasks: 0,
        conversions: scale(9),
        conversion_rate_pct: 26,
        lost_leads: scale(2),
      },
    ],
  };
}

export function dummyFetchDuplicateReviews(): DuplicateReview[] {
  const state = loadState();
  return state.duplicateReviews.filter((r) => r.status === "pending");
}

export function dummyMergeDuplicateReview(id: number): CrmLead {
  const state = loadState();
  const target = state.duplicateReviews.find((r) => r.id === id);
  state.duplicateReviews = state.duplicateReviews.filter((r) => r.id !== id);
  saveState(state);

  const fallbackLead: CrmLead = target?.existing_lead ?? {
    id: target?.existing_lead_id ?? id,
    organization_id: 1,
    name: target?.candidate_lead.name ?? "Merged Lead",
    source: "manual",
    capture_method: target?.candidate_lead.capture_method ?? "manual",
    channel: target?.candidate_lead.channel ?? "website",
    status: "contacted",
    priority: "medium",
    email: target?.candidate_lead.email ?? null,
    phone: target?.candidate_lead.phone ?? null,
    company_name: target?.candidate_lead.company_name ?? null,
    position: target?.candidate_lead.position ?? null,
    summary: target?.candidate_lead.summary ?? null,
    budget_amount: null,
    budget_currency: "USD",
    location: null,
    logo_url: null,
    contacts: [],
    profile_urls: target?.candidate_lead.profile_urls ?? [],
    assigned_to_user_id: 1,
    assignee: { id: 1, name: "Amara Okafor", email: "amara@p23africa.com" },
    created_by_user_id: 1,
    creator: { id: 1, name: "Amara Okafor", email: "amara@p23africa.com" },
    primary_interest: null,
    interests: [],
    score: null,
    pipeline_id: 1,
    is_hot: false,
    is_inactive: false,
    created_at: new Date().toISOString(),
  };

  return fallbackLead;
}

export function dummyKeepBothDuplicateReview(id: number): CrmLead {
  const state = loadState();
  const target = state.duplicateReviews.find((r) => r.id === id);
  state.duplicateReviews = state.duplicateReviews.filter((r) => r.id !== id);
  saveState(state);

  return {
    id: Date.now(),
    organization_id: 1,
    name: target?.candidate_lead.name ?? "New Lead",
    source: "manual",
    capture_method: target?.candidate_lead.capture_method ?? "manual",
    channel: target?.candidate_lead.channel ?? "website",
    status: "new",
    priority: "medium",
    email: target?.candidate_lead.email ?? null,
    phone: target?.candidate_lead.phone ?? null,
    company_name: target?.candidate_lead.company_name ?? null,
    position: target?.candidate_lead.position ?? null,
    summary: target?.candidate_lead.summary ?? null,
    budget_amount: null,
    budget_currency: "USD",
    location: null,
    logo_url: null,
    contacts: [],
    profile_urls: target?.candidate_lead.profile_urls ?? [],
    assigned_to_user_id: 1,
    assignee: { id: 1, name: "Amara Okafor", email: "amara@p23africa.com" },
    created_by_user_id: 1,
    creator: { id: 1, name: "Amara Okafor", email: "amara@p23africa.com" },
    primary_interest: null,
    interests: [],
    score: null,
    pipeline_id: 1,
    is_hot: false,
    is_inactive: false,
    created_at: new Date().toISOString(),
  };
}

export function dummyDismissDuplicateReview(id: number): void {
  const state = loadState();
  state.duplicateReviews = state.duplicateReviews.filter((r) => r.id !== id);
  saveState(state);
}
