/**
 * Analytics table column header → the key of its ⓘ definition, which the API
 * sends in `definitions` (backend AnalyticsMetricDefinitions: `{prefix}.col.*`).
 */
const COLUMN_DEFINITIONS: Record<string, string> = {
  VISITS: "col.visits",
  SESSIONS: "col.sessions",
  ENGAGED: "col.engaged",
  "AVG. TIME": "col.avgTime",
  "HIGH-INTENT": "col.highIntent",
  BOUNCE: "col.bounce",
  "CTA CLICKS": "col.ctaClicks",
  LEADS: "col.leads",
  CVR: "col.cvr",
  "STATED BUDGET": "col.budget",
};

/** @param prefix "website", "social" or "platform" */
export function columnDefinitionKey(prefix: string, column: string): string | null {
  const suffix = COLUMN_DEFINITIONS[column];
  return suffix ? `${prefix}.${suffix}` : null;
}
