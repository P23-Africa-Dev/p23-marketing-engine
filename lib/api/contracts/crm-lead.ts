import { z } from "zod";

export const captureMethodSchema = z.enum([
  "manual",
  "import",
  "smart_lead",
  "social_listening",
  "website_form",
]);
export type CaptureMethod = z.infer<typeof captureMethodSchema>;

export const channelSchema = z.enum([
  "google",
  "instagram",
  "linkedin",
  "tiktok",
  "youtube",
  "facebook",
  "x",
  "website",
  "referral",
  "other",
  "unknown",
]);
export type Channel = z.infer<typeof channelSchema>;

export const leadStageSchema = z.enum([
  "new",
  "contacted",
  "qualified",
  "proposal_sent",
  "converted",
  "lost",
]);
export type LeadStage = z.infer<typeof leadStageSchema>;

export const leadSourceSchema = z.enum([
  "website",
  "social_media",
  "referral",
  "manual",
  "bulk_import",
]);
export type LeadSource = z.infer<typeof leadSourceSchema>;

export const recoveryStatusSchema = z.enum([
  "eligible",
  "in_progress",
  "recovered",
  "exhausted",
]);
export type RecoveryStatus = z.infer<typeof recoveryStatusSchema>;

export const duplicateCheckResponseSchema = z.object({
  exists: z.boolean(),
  match_field: z.enum(["email", "phone", "both"]).nullable().default(null),
  lead: z
    .object({
      id: z.number(),
      name: z.string(),
      email: z.string().nullable().default(null),
      phone: z.string().nullable().default(null),
      company_name: z.string().nullable().default(null),
      status: z.string().default("new"),
    })
    .nullable()
    .default(null),
});
export type DuplicateCheckResponse = z.infer<typeof duplicateCheckResponseSchema>;

export const interestItemSchema = z.object({
  id: z.number(),
  name: z.string(),
});
export type InterestItem = z.infer<typeof interestItemSchema>;

export const crmLeadSchema = z.object({
  id: z.number(),
  organization_id: z.number().default(1),
  name: z.string(),
  source: z.string().nullable().default("manual"),
  capture_method: captureMethodSchema.default("manual"),
  channel: channelSchema.default("unknown"),
  status: z.string().default("new"),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
  email: z.string().nullable().default(null),
  phone: z.string().nullable().default(null),
  company_name: z.string().nullable().default(null),
  position: z.string().nullable().default(null),
  summary: z.string().nullable().default(null),
  budget_amount: z.number().nullable().default(null),
  budget_currency: z.string().default("USD"),
  location: z.string().nullable().default(null),
  logo_url: z.string().nullable().default(null),
  contacts: z.array(z.any()).default([]),
  profile_urls: z.array(z.string()).default([]),
  assigned_to_user_id: z.number().nullable().default(null),
  assignee: z.object({
    id: z.number(),
    name: z.string(),
    email: z.string(),
  }).nullable().default(null),
  created_by_user_id: z.number().nullable().default(null),
  creator: z.object({
    id: z.number(),
    name: z.string(),
    email: z.string(),
  }).nullable().default(null),
  primary_interest: interestItemSchema.nullable().default(null),
  interests: z.array(interestItemSchema).default([]),
  score: z.number().nullable().default(null),
  pipeline_id: z.number().default(1),
  last_activity_at: z.string().nullable().optional(),
  stage_entered_at: z.string().nullable().optional(),
  is_hot: z.boolean().default(false),
  hot_trigger_reason: z.string().nullable().optional(),
  is_inactive: z.boolean().default(false),
  recovery_status: recoveryStatusSchema.nullable().optional(),
  created_at: z.string(),
  updated_at: z.string().optional(),
});
export type CrmLead = z.infer<typeof crmLeadSchema>;
