/**
 * /analytics Website and Social media tabs: GET /api/v1/analytics/website|social?range=…
 * Built by backend/app/Services/Analytics/{Website,Social}AnalyticsService.php from
 * recorded website visits, form records and CRM leads. Nothing here is estimated:
 * a figure that is not measured is sent as "—" (with deltaPct null) and its ⓘ hint
 * explains why.
 */
import type { MetricDefinition } from "@/lib/dashboard/metric-definitions";

export type AnalyticsChannel = "website" | "social";
export type AnalyticsDateRange = "7d" | "30d" | "90d" | "1y" | "all";

export interface ChannelBarDatum {
  id: string;
  label: string;
  primaryValue: number;
  secondaryRate: number;
  secondaryLabel: string;
  conversions: number;
  revenueGbp: number;
  revenueFormatted: string;
  color: string;
}

export interface ChannelDonutSegment {
  id: string;
  name: string;
  percentage: number;
  count: number;
  color: string;
  highlightMetric: string;
}

export interface ChannelFunnelStage {
  id: string;
  stage: string;
  count: number;
  percentage: number;
  note: string;
}

export interface TrackedAssetItem {
  id: string;
  label: string;
  target: string;
  tag: string;
  clicks: number;
  /** Word after the count: "clicks", "completed", "visits". */
  primaryLabel: string;
  secondaryCount: number;
  secondaryLabel: string;
  /** null when no rate can be measured (e.g. a form shown on many pages). */
  ctrPct: number | null;
  /** Word after the rate: "CTR", "of page sessions", "to lead". */
  rateLabel: string;
}

export interface ChannelReportRow {
  id: string;
  name: string;
  group: string;
  tag: string;
  volume: number;
  metricA: string;
  metricB: string;
  clicks: number;
  ratePct: number;
  leads: number;
  revenueGbp: number;
  revenueFormatted: string;
}

/** Where the data came from and when; shared by every analytics view. */
export interface AnalyticsMeta {
  generatedAt: string;
  period: { start: string; end: string; label: string };
  lastSyncedAt: string | null;
  syncedLabel: string;
  botViewsExcluded?: number;
  ctaTracking?: boolean;
  connected?: boolean;
  /** P23's own connected accounts behind the account figures (name, status, last sync). */
  accounts?: ConnectedAccountMeta[];
  connectedAccounts?: ConnectedAccountMeta[];
  /** split: "Measured on p23africa.com" apart from "From your account"; classic: the previous layout. */
  layout?: "split" | "classic";
  /** Social overview: every platform's account state. */
  platformStatuses?: PlatformAccountStatus[];
}

/** not_connected · connected · no_activity (true zeros) · reconnect (sign-in expired). */
export type SocialAccountState = "not_connected" | "connected" | "no_activity" | "reconnect";

export interface PlatformAccountStatus {
  platform: string;
  platformName: string;
  state: SocialAccountState;
  /** Provider whose Connect button adds this platform (meta, google, linkedin, x, tiktok). */
  provider: string | null;
  accounts: string[];
}

export interface ChannelAnalyticsSnapshot {
  channel: AnalyticsChannel;
  range: AnalyticsDateRange;
  eyebrow: string;
  title: string;
  subtitle: string;
  hero: {
    label: string;
    primaryValue: number;
    primaryFormatted: string;
    secondaryBadge: string;
    /** null = no earlier period to compare ("All time"). */
    deltaPct: number | null;
    subtext: string;
    simulateLabel: string;
    secondaryCtaLabel: string;
    secondaryCtaHref: string;
  };
  bar1: {
    label: string;
    valueFormatted: string;
    subtext: string;
    deltaPct: number | null;
  };
  bar2Left: {
    label: string;
    valueFormatted: string;
    subValue: string;
    deltaPct: number | null;
  };
  bar2Right: {
    label: string;
    valueFormatted: string;
    subValue: string;
  };
  barChart: {
    title: string;
    primaryMetricLabel: string;
    secondaryMetricLabel: string;
    items: ChannelBarDatum[];
  };
  donut: {
    title: string;
    subtitle: string;
    centerLabel: string;
    totalFormatted: string;
    segments: ChannelDonutSegment[];
  };
  funnel: {
    title: string;
    subtitle: string;
    stages: ChannelFunnelStage[];
  };
  trackedAssets: {
    title: string;
    subtitle: string;
    items: TrackedAssetItem[];
  };
  reportTable: {
    title: string;
    subtitle: string;
    filterLabel: string;
    filterAllLabel: string;
    filterOptions: string[];
    columns: [string, string, string, string, string, string, string, string, string];
    rows: ChannelReportRow[];
  };
  meta: AnalyticsMeta;
  definitions: Record<string, MetricDefinition>;
}

export interface ConnectedAccountMeta {
  platform: string;
  name: string | null;
  handle: string | null;
  status: "connected" | "reconnect" | "error";
  lastSyncedAt: string | null;
  connectedBy?: string | null;
  connectedAt?: string | null;
}
