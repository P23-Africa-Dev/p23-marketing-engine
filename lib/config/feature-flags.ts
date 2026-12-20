/**
 * Central feature flags for toggling top-level navigation tabs and surfaces.
 * Flip any flag to `true` when the module is ready to be exposed.
 */
export const FEATURE_FLAGS = {
  dashboard: true,
  smartLeads: true,
  socialListening: true,
  crm: true,
  customers: true,
  /**
   * Campaigns and Email Automation. Built and working, hidden for now: set to
   * true (with reports and insights) to show them. While off, their pages
   * redirect to the dashboard and every link to them is hidden.
   */
  campaigns: false,
  /** Profile menu → Analytics (admin/owner surface, not in primary top nav). */
  analytics: true,
  /** Reports. Built and working, hidden for now (see campaigns). */
  reports: false,
  /**
   * Insights: what changed, speed to lead, velocity, source quality, demand
   * (admins and supervisors). Built and working, hidden for now (see
   * campaigns). Its alerts and weekly digest also stay off until
   * INSIGHTS_ENABLED=true on the API (backend/config/insights.php).
   */
  insights: false,
  outreachWorkspace: false,
  /** Profile menu → Legacy: P23 Africa website data (Content + Applications). */
  legacy: true,
} as const;

export type FeatureFlagKey = keyof typeof FEATURE_FLAGS;

export function isFeatureEnabled(flag: FeatureFlagKey): boolean {
  return FEATURE_FLAGS[flag];
}

/**
 * Pages that belong to a flagged module. proxy.ts redirects a disabled
 * module's pages to the dashboard, so hiding a tab also closes its URL.
 * Prefixes match the path and everything under it.
 */
const FLAGGED_ROUTES: ReadonlyArray<readonly [prefix: string, flag: FeatureFlagKey]> = [
  ["/dashboard", "dashboard"],
  ["/smart-leads", "smartLeads"],
  ["/social-listening", "socialListening"],
  ["/crm", "crm"],
  ["/customers", "customers"],
  ["/campaigns", "campaigns"],
  ["/email-automation", "campaigns"],
  ["/reports", "reports"],
  ["/insights", "insights"],
  ["/analytics", "analytics"],
  ["/legacy", "legacy"],
];

/** The flag guarding a path, or null when the path is not part of a flagged module. */
export function featureFlagForPath(pathname: string): FeatureFlagKey | null {
  const match = FLAGGED_ROUTES.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  return match ? match[1] : null;
}

/** True when the path belongs to a module whose flag is off. */
export function isPathDisabled(pathname: string): boolean {
  const flag = featureFlagForPath(pathname);
  return flag !== null && !isFeatureEnabled(flag);
}
