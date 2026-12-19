/**
 * One social platform's page: GET /api/v1/analytics/social/{platform}?range=…
 * Built by backend/app/Services/Analytics/SocialPlatformAnalyticsService.php.
 * Website visits and leads from the platform are measured on p23africa.com;
 * account figures (followers, impressions, engagement) arrive only from a
 * connected account and are "—" until then.
 */
import type { MetricDefinition } from "@/lib/dashboard/metric-definitions";
import type { AnalyticsDateRange, AnalyticsDetailRef, AnalyticsMeta, ConnectedAccountMeta, SocialAccountState } from "./channel-analytics";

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
  /** Website visits and leads its tracked link brought (split layout). Never inferred from timing. */
  attribution?: PostAttribution;
}

/** tracked: tags matched · untagged / no link · shared: tag used by several posts · no_post_links: Instagram/TikTok. */
export interface PostAttribution {
  status: "tracked" | "untagged" | "shared" | "no_post_links";
  visits: number;
  leads: number;
  pipelineFormatted: string;
  label: string;
}

export interface PlatformTableRow {
  id: string;
  /** Which details panel the row opens (GET /analytics/details). */
  detail?: AnalyticsDetailRef;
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
  /** "From your {platform} account" (split layout). Absent from older API versions. */
  account?: PlatformAccountSection;
  meta: AnalyticsMeta;
  definitions: Record<string, MetricDefinition>;
}

export interface PlatformAccountCard {
  key: "followers" | "views" | "engagement" | "posts" | "watch_time" | "link_clicks";
  label: string;
  /** "—" when the platform didn't report it (never 0 in its place). */
  valueFormatted: string;
  subValue: string;
  deltaPct: number | null;
}

/** Built by backend/app/Services/Analytics/SocialAccountSection.php, the same for all six platforms. */
export interface PlatformAccountSection {
  state: SocialAccountState;
  platform: SocialPlatformSlug;
  platformName: string;
  /** meta | google | linkedin | x | tiktok: whose Connect button adds this platform. */
  provider: string | null;
  title: string;
  subtitle: string;
  accounts: ConnectedAccountMeta[];
  cards: PlatformAccountCard[];
  lastPostAt: string | null;
  /** Shown for no_activity (true zeros) and reconnect. */
  note: string | null;
  /** What connecting adds, shown while not connected. */
  unlocks: string[];
  topPosts: { title: string; subtitle: string; items: PlatformTopPost[] };
  /** Builds tracked links: per post, or a bio link where posts can't carry links. */
  linkBuilder?: { utmSource: string; perPost: boolean; siteUrl: string };
  /** Which formats, days and times earn the most engagement per post (connected accounts only). */
  insights?: ContentInsights | null;
  /** Instagram and TikTok: visits from tagged bio and story links, credited to the account. */
  taggedVisits?: { label: string; valueFormatted: string; subValue: string } | null;
}

export interface InsightRow {
  label: string;
  posts: number;
  avg: number | null;
  avgFormatted: string;
  /** Bar length, 0–100, relative to the best row. */
  share: number;
}

/** Average engagements per post as the platform reports them; shown once there are enough posts. */
export interface ContentInsights {
  ready: boolean;
  posts: number;
  minPosts: number;
  basis: string;
  message: string | null;
  best: string | null;
  byFormat: InsightRow[];
  byWeekday: InsightRow[];
  byTime: InsightRow[];
}
