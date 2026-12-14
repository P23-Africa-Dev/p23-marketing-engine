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
  campaigns: false,
  /** Profile menu → Analytics (admin/owner surface, not in primary top nav). */
  analytics: true,
  reports: false,
  websiteEnquiryDemo: false,
  outreachWorkspace: false,
  userManagement: false,
  /** Profile menu → Legacy: P23 Africa website data (Content + Applications). */
  legacy: true,
} as const;

export type FeatureFlagKey = keyof typeof FEATURE_FLAGS;

export function isFeatureEnabled(flag: FeatureFlagKey): boolean {
  return FEATURE_FLAGS[flag];
}
