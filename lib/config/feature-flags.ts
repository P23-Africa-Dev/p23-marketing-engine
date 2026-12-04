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
  analytics: false,
  reports: false,
  websiteEnquiryDemo: false,
  outreachWorkspace: false,
  userManagement: false,
} as const;

export type FeatureFlagKey = keyof typeof FEATURE_FLAGS;

export function isFeatureEnabled(flag: FeatureFlagKey): boolean {
  return FEATURE_FLAGS[flag];
}
