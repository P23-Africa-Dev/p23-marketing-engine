import { z } from "zod";

export const kpiMetricSchema = z.object({
  key: z.enum(["total", "new", "contacted", "qualified", "converted", "lost"]),
  label: z.string(),
  count: z.number(),
  delta_pct: z.number(),
  /** The one stage this card's leads are in (null = several), so the card can open them. */
  stage: z.string().nullable().optional(),
});
export type KpiMetric = z.infer<typeof kpiMetricSchema>;

export const funnelStageMetricSchema = z.object({
  stage: z.string(),
  label: z.string(),
  count: z.number(),
  conversion_pct: z.number(),
  color: z.string(),
});
export type FunnelStageMetric = z.infer<typeof funnelStageMetricSchema>;

export const sourcePerformanceMetricSchema = z.object({
  source: z.string(),
  label: z.string(),
  volume: z.number(),
  converted: z.number(),
  conversion_rate_pct: z.number(),
});
export type SourcePerformanceMetric = z.infer<typeof sourcePerformanceMetricSchema>;

export const automationRoiMetricSchema = z.object({
  reminders_generated: z.number(),
  reminders_completed: z.number(),
  reminders_pending: z.number(),
  reminders_overdue: z.number(),
  completion_rate_pct: z.number(),
  hot_leads_identified: z.number(),
  inactive_alerts_triggered: z.number(),
  lost_leads_recovered: z.number(),
});
export type AutomationRoiMetric = z.infer<typeof automationRoiMetricSchema>;

export const repPerformanceRowSchema = z.object({
  rep_id: z.number(),
  rep_name: z.string(),
  assigned_leads: z.number(),
  completed_follow_ups: z.number(),
  overdue_tasks: z.number(),
  conversions: z.number(),
  conversion_rate_pct: z.number(),
  lost_leads: z.number(),
});
export type RepPerformanceRow = z.infer<typeof repPerformanceRowSchema>;

export const crmAnalyticsResponseSchema = z.object({
  kpis: z.array(kpiMetricSchema),
  funnel: z.array(funnelStageMetricSchema),
  pipeline_distribution: z.array(
    z.object({
      stage: z.string(),
      label: z.string(),
      count: z.number(),
      color: z.string(),
    }),
  ),
  source_breakdown: z.array(sourcePerformanceMetricSchema),
  automation_roi: automationRoiMetricSchema,
  rep_leaderboard: z.array(repPerformanceRowSchema),
  /** The days counted (lead created date): links to the leads list use them to show the same leads. */
  range: z.object({ from: z.string(), to: z.string() }).optional(),
  /** ⓘ texts, keyed e.g. "crmAnalytics.funnel" (backend CrmMetricDefinitions::analytics). */
  definitions: z.record(z.string(), z.object({ what: z.string(), how: z.string(), note: z.string() })).optional(),
});
export type CrmAnalyticsResponse = z.infer<typeof crmAnalyticsResponseSchema>;

export type CrmAnalyticsFilters = {
  from?: string;
  to?: string;
  preset?: "7d" | "30d" | "90d" | "custom";
  source?: string;
  stage?: string;
  owner_id?: string;
};
