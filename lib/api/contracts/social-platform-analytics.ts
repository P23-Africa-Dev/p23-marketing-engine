/**
 * One social platform's page: GET /api/v1/analytics/social/{platform}?range=…
 * Built by backend/app/Services/Analytics/SocialPlatformAnalyticsService.php.
 * Website visits and leads from the platform are measured on p23africa.com;
 * account figures (followers, impressions, engagement) arrive only from a
 * connected account and are "—" until then.
 */
import type { MetricDefinition } from "@/lib/dashboard/metric-definitions";
import type { AnalyticsDateRange, AnalyticsMeta } from "./channel-analytics";

export type SocialPlatformSlug =
  | "linkedin"
  | "x"
  | "instagram"
  | "youtube"
  | "tiktok"
  | "facebook";

export interface PlatformBarItem {
  id: string;
  label: string;
  primaryValue: number;
  secondaryRate: number;
  secondaryLabel: string;
  detailText: string;
  color: string;
}

export interface PlatformDonutSegment {
  id: string;
  name: string;
  percentage: number;
  count: number;
  color: string;
  highlightMetric?: string;
}

export interface PlatformFunnelStage {
  id: string;
  stage: string;
  count: number;
  percentage: number;
  note: string;
}

export interface PlatformTopPost {
  id: string;
  title: string;
  meta: string;
  primaryMetric: string;
  secondaryMetric: string;
  /** The post on the platform (connected accounts only). */
  url?: string | null;
}

export interface PlatformTableRow {
  id: string;
  title: string;
  type: string;
  col3: string;
  col4: string;
  col5: string;
  col6: string;
  col7: string;
  col8: string;
  col9: string;
}

export interface SocialPlatformAnalyticsSnapshot {
  platform: SocialPlatformSlug;
  range: AnalyticsDateRange;
  platformName: string;
  apiSource: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  hero: {
    label: string;
    primaryValue: number;
    primaryFormatted: string;
    secondaryBadge: string;
    deltaPct: number | null;
    subtext: string;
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
    items: PlatformBarItem[];
  };
  donut: {
    title: string;
    subtitle: string;
    centerLabel: string;
    totalFormatted: string;
    segments: PlatformDonutSegment[];
  };
  funnel: {
    title: string;
    subtitle: string;
    stages: PlatformFunnelStage[];
  };
  topPosts: {
    title: string;
    subtitle: string;
    items: PlatformTopPost[];
  };
  table: {
    title: string;
    subtitle: string;
    columns: [string, string, string, string, string, string, string, string, string];
    rows: PlatformTableRow[];
  };
  meta: AnalyticsMeta;
  definitions: Record<string, MetricDefinition>;
}
