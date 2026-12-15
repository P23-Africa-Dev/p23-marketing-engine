import { z } from "zod";

export const activityEventTypeSchema = z.enum([
  "call",
  "email",
  "enquiry",
  "note",
  "follow_up",
  "stage_change",
  "automation_trigger",
  "whatsapp",
]);
export type ActivityEventType = z.infer<typeof activityEventTypeSchema>;

export const activityEventSchema = z.object({
  id: z.union([z.number(), z.string()]),
  lead_id: z.number(),
  type: activityEventTypeSchema,
  actor_name: z.string().default("System"),
  summary: z.string(),
  metadata: z.record(z.string(), z.unknown()).nullable().optional(),
  due_at: z.string().nullable().optional(), // UTC ISO-8601 for follow_up events
  created_at: z.string(), // UTC ISO-8601
});
export type ActivityEvent = z.infer<typeof activityEventSchema>;

export const createActivityPayloadSchema = z.object({
  type: z.enum(["note", "call", "email", "follow_up"]),
  summary: z.string().min(1, "Please enter activity details"),
  due_at: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});
export type CreateActivityPayload = z.infer<typeof createActivityPayloadSchema>;
