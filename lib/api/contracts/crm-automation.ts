import { z } from "zod";

export const reminderBucketSchema = z.enum(["overdue", "due_today", "upcoming"]);
export type ReminderBucket = z.infer<typeof reminderBucketSchema>;

export const followUpReminderSchema = z.object({
  id: z.string(),
  lead_id: z.number(),
  lead_name: z.string(),
  company_name: z.string().nullable().default(null),
  owner_id: z.number().nullable().default(null),
  owner_name: z.string().default("Unassigned"),
  note: z.string(),
  due_at: z.string(), // UTC ISO-8601
  bucket: reminderBucketSchema,
  completed_at: z.string().nullable().default(null),
});
export type FollowUpReminder = z.infer<typeof followUpReminderSchema>;

export const hotLeadAlertSchema = z.object({
  lead_id: z.number(),
  lead_name: z.string(),
  company_name: z.string().nullable().default(null),
  phone: z.string().nullable().default(null),
  email: z.string().nullable().default(null),
  owner_id: z.number().nullable().default(null),
  owner_name: z.string().nullable().default(null),
  hot_trigger_reason: z.string(),
  triggered_at: z.string(), // UTC ISO-8601
});
export type HotLeadAlert = z.infer<typeof hotLeadAlertSchema>;

export const inactiveLeadAlertSchema = z.object({
  lead_id: z.number(),
  lead_name: z.string(),
  company_name: z.string().nullable().default(null),
  stage: z.string(),
  owner_id: z.number().nullable().default(null),
  owner_name: z.string().default("Unassigned"),
  last_activity_at: z.string(), // UTC ISO-8601
  days_inactive: z.number(),
});
export type InactiveLeadAlert = z.infer<typeof inactiveLeadAlertSchema>;

export const recoveryQueueItemSchema = z.object({
  lead_id: z.number(),
  lead_name: z.string(),
  company_name: z.string().nullable().default(null),
  owner_id: z.number().nullable().default(null),
  owner_name: z.string().default("Unassigned"),
  lost_at: z.string(), // UTC ISO-8601
  days_since_lost: z.number(),
  recovery_status: z.enum(["eligible", "in_progress", "recovered", "exhausted"]),
});
export type RecoveryQueueItem = z.infer<typeof recoveryQueueItemSchema>;

export const automationDashboardDataSchema = z.object({
  reminders: z.array(followUpReminderSchema),
  hot_leads: z.array(hotLeadAlertSchema),
  inactive_leads: z.array(inactiveLeadAlertSchema),
  recovery_queue: z.array(recoveryQueueItemSchema),
  counts: z.object({
    overdue_reminders: z.number(),
    due_today_reminders: z.number(),
    hot_leads: z.number(),
    inactive_leads: z.number(),
    eligible_recovery: z.number(),
  }),
});
export type AutomationDashboardData = z.infer<typeof automationDashboardDataSchema>;

export const automationSettingsSchema = z.object({
  inactivity_threshold_days: z.number().int().min(1).max(90).default(7),
  reminder_lead_hours: z.number().int().min(1).max(72).default(2),
  overdue_escalation_enabled: z.boolean().default(true),
  hot_triggers: z.object({
    repeated_enquiry: z.boolean().default(true),
    meeting_requested: z.boolean().default(true),
    quote_requested: z.boolean().default(true),
  }),
  recovery_min_days: z.number().int().min(7).max(180).default(30),
  recovery_max_days: z.number().int().min(14).max(365).default(60),
  recovery_auto_task_enabled: z.boolean().default(true),
});
export type AutomationSettings = z.infer<typeof automationSettingsSchema>;
