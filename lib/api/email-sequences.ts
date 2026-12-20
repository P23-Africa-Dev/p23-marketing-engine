"use client";

/** Email Automation (/email-automation): backend app/Http/Controllers/Api/V1/EmailSequenceController.php. */
import { apiRequest } from "./crm-module-request";

export type SequenceStatus = "draft" | "active" | "paused";
export type SequenceTrigger = "manual" | "lead_created" | "lead_qualified";

export type SequenceStats = {
  enrolled: number;
  active: number;
  completed: number;
  sent: number;
  reached: number;
  replied: number;
  unsubscribed: number;
  failed: number;
  replyRate: number | null;
};

export type SequenceSummary = {
  id: number;
  name: string;
  automationType: string;
  tone: string | null;
  engine: string | null;
  trigger: SequenceTrigger;
  status: SequenceStatus;
  stopOnReply: boolean;
  sender: { id: number; name: string; email: string } | null;
  stepsCount: number;
  activatedAt: string | null;
  createdAt: string | null;
  stats: SequenceStats;
};

export type SequenceStep = { id?: number; position?: number; delayHours: number; subject: string; bodyText: string };

export type SequenceEnrollment = {
  id: number;
  leadId: number;
  leadName: string | null;
  company: string | null;
  email: string;
  status: "active" | "completed" | "exited";
  exitReason: string | null;
  nextPosition: number;
  nextSendAt: string | null;
  enrolledAt: string;
  lastSentAt: string | null;
};

export type SequenceDetail = SequenceSummary & { steps: SequenceStep[]; enrollments: SequenceEnrollment[] };

export type SequencesOverview = {
  sequences: SequenceSummary[];
  totals: { active: number; inAutomation: number; sent30d: number; suppressed: number };
  options: { types: string[]; tones: string[]; triggers: SequenceTrigger[]; variables: string[] };
};

export type SequenceInput = {
  name: string;
  automation_type?: string;
  tone?: string | null;
  engine?: string | null;
  trigger?: SequenceTrigger;
  stop_on_reply?: boolean;
  sender_user_id?: number | null;
  steps: Array<{ delay_hours: number; subject: string; body_text: string }>;
};

export type EnrollResult = { enrolled: number; skipped: Record<"no_email" | "suppressed" | "already_enrolled" | "lost", number> };

export type Suppression = { id: number; email: string; reason: string; source: string | null; createdAt: string | null };

export async function fetchSequences(): Promise<SequencesOverview> {
  return (await apiRequest<SequencesOverview>({ method: "GET", path: "/email-sequences" })).data;
}

export async function fetchSequence(id: number): Promise<SequenceDetail> {
  return (await apiRequest<SequenceDetail>({ method: "GET", path: `/email-sequences/${id}` })).data;
}

export async function createSequence(input: SequenceInput): Promise<{ id: number }> {
  return (await apiRequest<{ id: number }>({ method: "POST", path: "/email-sequences", body: input })).data;
}

export async function updateSequence({ id, ...input }: Partial<SequenceInput> & { id: number }): Promise<{ id: number }> {
  return (await apiRequest<{ id: number }>({ method: "PUT", path: `/email-sequences/${id}`, body: input })).data;
}

export async function setSequenceStatus({ id, status }: { id: number; status: "active" | "paused" }): Promise<void> {
  await apiRequest({ method: "POST", path: `/email-sequences/${id}/status`, body: { status } });
}

export async function deleteSequence(id: number): Promise<void> {
  await apiRequest({ method: "DELETE", path: `/email-sequences/${id}` });
}

export async function enrollLeads({ id, leadIds }: { id: number; leadIds: number[] }): Promise<EnrollResult> {
  return (await apiRequest<EnrollResult>({ method: "POST", path: `/email-sequences/${id}/enroll`, body: { lead_ids: leadIds } })).data;
}

export async function removeEnrollment({ id, enrollmentId }: { id: number; enrollmentId: number }): Promise<void> {
  await apiRequest({ method: "DELETE", path: `/email-sequences/${id}/enrollments/${enrollmentId}` });
}

export async function fetchSuppressions(q = ""): Promise<{ items: Suppression[]; pagination: { page: number; lastPage: number; total: number } }> {
  return (await apiRequest<{ items: Suppression[]; pagination: { page: number; lastPage: number; total: number } }>({
    method: "GET",
    path: `/email-sequences/suppressions${q ? `?q=${encodeURIComponent(q)}` : ""}`,
  })).data;
}

export async function addSuppression(email: string): Promise<void> {
  await apiRequest({ method: "POST", path: "/email-sequences/suppressions", body: { email } });
}

export async function removeSuppression(id: number): Promise<void> {
  await apiRequest({ method: "DELETE", path: `/email-sequences/suppressions/${id}` });
}
