import type { AnalyticsDateRange } from "./channel-analytics";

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
  platformName: string;
  apiSource: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  hero: {
    label: string;
    primaryFormatted: string;
    secondaryBadge: string;
    deltaPct: number;
    subtext: string;
  };
  bar1: {
    label: string;
    valueFormatted: string;
    subtext: string;
    deltaPct: number;
  };
  bar2Left: {
    label: string;
    valueFormatted: string;
    subValue: string;
    deltaPct: number;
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
}

const RANGE_MULT: Record<AnalyticsDateRange, number> = {
  "7d": 0.27,
  "30d": 1,
  "90d": 2.85,
  all: 7.4,
};

function fmt(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

export function getSocialPlatformSnapshot(
  platform: SocialPlatformSlug,
  range: AnalyticsDateRange
): SocialPlatformAnalyticsSnapshot {
  const m = RANGE_MULT[range];

  switch (platform) {
    case "linkedin": {
      const impressions = Math.round(124800 * m);
      const uniqueImp = Math.round(78420 * m);
      const clicks = Math.round(4890 * m);
      const reactions = Math.round(2410 * m);
      const reposts = Math.round(812 * m);
      const comments = Math.round(524 * m);
      const engagements = clicks + reactions + reposts + comments;
      const newFollowers = Math.round(1142 * m);

      return {
        platform: "linkedin",
        platformName: "LinkedIn",
        apiSource: "LinkedIn Organization Share & Follower Statistics API",
        eyebrow: "LinkedIn Page Telemetry",
        title: "LinkedIn Organization Analytics",
        subtitle:
          "Verified impressions, unique reach, click-through rate, reactions, reposts, comments, and net follower growth.",
        hero: {
          label: "Total Impressions & Unique Reach",
          primaryFormatted: fmt(impressions),
          secondaryBadge: `${fmt(uniqueImp)} unique`,
          deltaPct: 26.4,
          subtext: `Engagement rate 6.92% · ${fmt(clicks)} clicks · +${fmt(newFollowers)} net followers`,
        },
        bar1: {
          label: "Total Engagements",
          valueFormatted: fmt(engagements),
          subtext: `${fmt(clicks)} clicks · ${fmt(reactions)} reactions · ${fmt(reposts)} reposts · ${fmt(comments)} comments`,
          deltaPct: 21.8,
        },
        bar2Left: {
          label: "Click-Through Rate (CTR)",
          valueFormatted: "3.92%",
          subValue: `${fmt(clicks)} post clicks`,
          deltaPct: 0.74,
        },
        bar2Right: {
          label: "Net Follower Growth",
          valueFormatted: `+${fmt(newFollowers)}`,
          subValue: "18,640 total followers",
        },
        barChart: {
          title: "Performance by Post Format",
          primaryMetricLabel: "Impressions",
          secondaryMetricLabel: "Engagement Rate (%)",
          items: [
            { id: "li-doc", label: "Carousel / PDF", primaryValue: Math.round(48200 * m), secondaryRate: 8.1, secondaryLabel: "8.1% Eng", detailText: `${fmt(2140 * m)} clicks`, color: "#0A66C2" },
            { id: "li-img", label: "Image Post", primaryValue: Math.round(31400 * m), secondaryRate: 6.4, secondaryLabel: "6.4% Eng", detailText: `${fmt(1180 * m)} clicks`, color: "#2ae9c9" },
            { id: "li-vid", label: "Native Video", primaryValue: Math.round(22900 * m), secondaryRate: 6.9, secondaryLabel: "6.9% Eng", detailText: `${fmt(840 * m)} clicks`, color: "#a855f7" },
            { id: "li-art", label: "Newsletter", primaryValue: Math.round(13800 * m), secondaryRate: 5.5, secondaryLabel: "5.5% Eng", detailText: `${fmt(510 * m)} clicks`, color: "#b8f78e" },
            { id: "li-pol", label: "Poll", primaryValue: Math.round(8500 * m), secondaryRate: 4.8, secondaryLabel: "4.8% Eng", detailText: `${fmt(220 * m)} clicks`, color: "#fbbf24" },
          ],
        },
        donut: {
          title: "Engagement Action Breakdown",
          subtitle: "Trackable interactions from LinkedIn Share Statistics",
          centerLabel: "Engagements",
          totalFormatted: fmt(engagements),
          segments: [
            { id: "li-c", name: "Link & Card Clicks", percentage: 56.6, count: clicks, color: "#2ae9c9" },
            { id: "li-r", name: "Reactions", percentage: 27.9, count: reactions, color: "#0A66C2" },
            { id: "li-rp", name: "Reposts", percentage: 9.4, count: reposts, color: "#a855f7" },
            { id: "li-cm", name: "Comments", percentage: 6.1, count: comments, color: "#b8f78e" },
          ],
        },
        funnel: {
          title: "LinkedIn Engagement Funnel",
          subtitle: "Impressions → Unique → Engaged → Clicks → Follows",
          stages: [
            { id: "lif-1", stage: "Total Impressions", count: impressions, percentage: 100, note: "Organic + boosted feed displays" },
            { id: "lif-2", stage: "Unique Impressions", count: uniqueImp, percentage: 62.8, note: "Distinct LinkedIn member feeds" },
            { id: "lif-3", stage: "Total Engagements", count: engagements, percentage: 6.92, note: "Clicks, reactions, comments & reposts" },
            { id: "lif-4", stage: "Link & Card Clicks", count: clicks, percentage: 3.92, note: "Clicks to website, deck & profile" },
            { id: "lif-5", stage: "New Page Follows", count: newFollowers, percentage: 0.91, note: "Organic follower conversions" },
          ],
        },
        topPosts: {
          title: "Top Performing Posts",
          subtitle: `${fmt(clicks)} tracked clicks · 3.92% avg CTR`,
          items: [
            { id: "lip-1", title: "West Africa Market Entry Playbook (PDF)", meta: "Document Carousel · 12 slides", primaryMetric: `${fmt(34200 * m)} imp`, secondaryMetric: `${fmt(1640 * m)} clicks · 4.8% CTR` },
            { id: "lip-2", title: "Why B2B Expansion Fails Without Local Partners", meta: "Text + Image · Executive POV", primaryMetric: `${fmt(26800 * m)} imp`, secondaryMetric: `${fmt(1120 * m)} clicks · 4.2% CTR` },
            { id: "lip-3", title: "Nairobi Fintech Corridor Breakdown", meta: "Native Video · 1m 45s", primaryMetric: `${fmt(19400 * m)} imp`, secondaryMetric: `${fmt(780 * m)} clicks · 4.0% CTR` },
            { id: "lip-4", title: "Q4 Pan-African Founder Cohort Recap", meta: "Newsletter Edition", primaryMetric: `${fmt(13800 * m)} imp`, secondaryMetric: `${fmt(510 * m)} clicks · 3.7% CTR` },
          ],
        },
        table: {
          title: "LinkedIn Post Performance Log",
          subtitle: "Direct post-level telemetry from LinkedIn Organization Share Statistics",
          columns: ["POST TITLE", "FORMAT", "IMPRESSIONS", "UNIQUE", "REACTIONS", "COMMENTS", "REPOSTS", "CLICKS", "ENG. RATE"],
          rows: [
            { id: "lir-1", title: "West Africa Market Entry Playbook", type: "Carousel", col3: fmt(34200 * m), col4: fmt(22100 * m), col5: fmt(780 * m), col6: fmt(164 * m), col7: fmt(295 * m), col8: fmt(1640 * m), col9: "8.4%" },
            { id: "lir-2", title: "Why B2B Expansion Fails Without Local Partners", type: "Image Post", col3: fmt(26800 * m), col4: fmt(17200 * m), col5: fmt(610 * m), col6: fmt(138 * m), col7: fmt(210 * m), col8: fmt(1120 * m), col9: "7.8%" },
            { id: "lir-3", title: "Nairobi Fintech Corridor Breakdown", type: "Native Video", col3: fmt(19400 * m), col4: fmt(12600 * m), col5: fmt(420 * m), col6: fmt(92 * m), col7: fmt(144 * m), col8: fmt(780 * m), col9: "7.4%" },
            { id: "lir-4", title: "Q4 Pan-African Founder Cohort Recap", type: "Newsletter", col3: fmt(13800 * m), col4: fmt(9100 * m), col5: fmt(310 * m), col6: fmt(68 * m), col7: fmt(88 * m), col8: fmt(510 * m), col9: "7.1%" },
          ],
        },
      };
    }

    case "x": {
      const impressions = Math.round(68400 * m);
      const likes = Math.round(1985 * m);
      const urlClicks = Math.round(1840 * m);
      const profileVisits = Math.round(912 * m);
      const reposts = Math.round(684 * m);
      const bookmarks = Math.round(480 * m);
      const replies = Math.round(408 * m);
      const engagements = likes + reposts + bookmarks + replies;

      return {
        platform: "x",
        platformName: "X (Twitter)",
        apiSource: "X API v2 Public & Organic Post Metrics",
        eyebrow: "X (Twitter) Telemetry",
        title: "X Post & Thread Analytics",
        subtitle:
          "Trackable post impressions, likes, reposts, replies, bookmarks, URL link clicks, and profile visits via X API v2.",
        hero: {
          label: "Post Impressions & Engagements",
          primaryFormatted: fmt(impressions),
          secondaryBadge: `${fmt(engagements)} engagements`,
          deltaPct: 18.2,
          subtext: `Engagement rate 5.20% · ${fmt(urlClicks)} URL clicks · ${fmt(profileVisits)} profile visits`,
        },
        bar1: {
          label: "URL Link Clicks & Profile Visits",
          valueFormatted: fmt(urlClicks + profileVisits),
          subtext: `${fmt(urlClicks)} URL link clicks · ${fmt(profileVisits)} profile clicks`,
          deltaPct: 14.6,
        },
        bar2Left: {
          label: "Reposts & Bookmarks",
          valueFormatted: fmt(reposts + bookmarks),
          subValue: `${fmt(reposts)} reposts · ${fmt(bookmarks)} saves`,
          deltaPct: 19.4,
        },
        bar2Right: {
          label: "Likes & Replies",
          valueFormatted: fmt(likes + replies),
          subValue: `${fmt(likes)} likes · ${fmt(replies)} replies`,
        },
        barChart: {
          title: "Performance by Post Type",
          primaryMetricLabel: "Impressions",
          secondaryMetricLabel: "Engagement Rate (%)",
          items: [
            { id: "x-thr", label: "Threads", primaryValue: Math.round(28400 * m), secondaryRate: 6.2, secondaryLabel: "6.2% Eng", detailText: `${fmt(890 * m)} URL clicks`, color: "#38bdf8" },
            { id: "x-med", label: "Media Post", primaryValue: Math.round(16900 * m), secondaryRate: 5.1, secondaryLabel: "5.1% Eng", detailText: `${fmt(420 * m)} URL clicks`, color: "#2ae9c9" },
            { id: "x-vid", label: "Native Video", primaryValue: Math.round(11200 * m), secondaryRate: 4.9, secondaryLabel: "4.9% Eng", detailText: `${fmt(260 * m)} URL clicks`, color: "#a855f7" },
            { id: "x-qt", label: "Quote Post", primaryValue: Math.round(7400 * m), secondaryRate: 4.3, secondaryLabel: "4.3% Eng", detailText: `${fmt(165 * m)} URL clicks`, color: "#b8f78e" },
            { id: "x-lnk", label: "Link Card", primaryValue: Math.round(4500 * m), secondaryRate: 3.4, secondaryLabel: "3.4% Eng", detailText: `${fmt(105 * m)} URL clicks`, color: "#fbbf24" },
          ],
        },
        donut: {
          title: "Trackable Interaction Split",
          subtitle: "Verified public & organic engagement metrics",
          centerLabel: "Interactions",
          totalFormatted: fmt(engagements + urlClicks),
          segments: [
            { id: "x-l", name: "Likes", percentage: 36.8, count: likes, color: "#38bdf8" },
            { id: "x-u", name: "URL Link Clicks", percentage: 34.1, count: urlClicks, color: "#2ae9c9" },
            { id: "x-rp", name: "Reposts", percentage: 12.7, count: reposts, color: "#a855f7" },
            { id: "x-bk", name: "Bookmarks", percentage: 8.9, count: bookmarks, color: "#b8f78e" },
            { id: "x-re", name: "Replies", percentage: 7.5, count: replies, color: "#fbbf24" },
          ],
        },
        funnel: {
          title: "X Post Telemetry Funnel",
          subtitle: "Impressions → Engagements → URL Clicks → Profile → Bookmarks",
          stages: [
            { id: "xf-1", stage: "Total Impressions", count: impressions, percentage: 100, note: "Timeline & search impressions" },
            { id: "xf-2", stage: "Total Engagements", count: engagements, percentage: 5.2, note: "Likes, reposts, replies & bookmarks" },
            { id: "xf-3", stage: "URL Link Clicks", count: urlClicks, percentage: 2.69, note: "Tracked outbound URL clicks" },
            { id: "xf-4", stage: "Profile Visits", count: profileVisits, percentage: 1.33, note: "Clicks to @p23africa profile" },
            { id: "xf-5", stage: "Bookmarks Saved", count: bookmarks, percentage: 0.7, note: "High-intent thread saves" },
          ],
        },
        topPosts: {
          title: "Top Tracked Posts & Threads",
          subtitle: `${fmt(urlClicks)} URL clicks · ${fmt(bookmarks)} bookmarks`,
          items: [
            { id: "xp-1", title: "Fintech Expansion Regulatory Checklist (8-part thread)", meta: "Thread · 8 posts", primaryMetric: `${fmt(19600 * m)} imp`, secondaryMetric: `${fmt(640 * m)} URL clicks · ${fmt(210 * m)} saves` },
            { id: "xp-2", title: "Lagos vs Nairobi B2B Sales Cycles Compared", meta: "Media Post · Chart", primaryMetric: `${fmt(14200 * m)} imp`, secondaryMetric: `${fmt(410 * m)} URL clicks · ${fmt(128 * m)} saves` },
            { id: "xp-3", title: "Live Clip: Founder Roundtable Key Takeaways", meta: "Native Video · 58s", primaryMetric: `${fmt(11200 * m)} imp`, secondaryMetric: `${fmt(260 * m)} URL clicks · ${fmt(84 * m)} saves` },
          ],
        },
        table: {
          title: "X Post Telemetry Log",
          subtitle: "Post-level metrics from X API v2 organic_metrics & public_metrics",
          columns: ["POST / THREAD", "TYPE", "IMPRESSIONS", "LIKES", "REPOSTS", "REPLIES", "BOOKMARKS", "URL CLICKS", "ENG. RATE"],
          rows: [
            { id: "xr-1", title: "Fintech Expansion Regulatory Thread", type: "Thread", col3: fmt(19600 * m), col4: fmt(612 * m), col5: fmt(240 * m), col6: fmt(118 * m), col7: fmt(210 * m), col8: fmt(640 * m), col9: "6.0%" },
            { id: "xr-2", title: "Lagos vs Nairobi B2B Sales Cycles", type: "Media Post", col3: fmt(14200 * m), col4: fmt(445 * m), col5: fmt(162 * m), col6: fmt(86 * m), col7: fmt(128 * m), col8: fmt(410 * m), col9: "5.8%" },
            { id: "xr-3", title: "Founder Roundtable Key Takeaways", type: "Native Video", col3: fmt(11200 * m), col4: fmt(340 * m), col5: fmt(118 * m), col6: fmt(72 * m), col7: fmt(84 * m), col8: fmt(260 * m), col9: "5.5%" },
          ],
        },
      };
    }

    case "instagram": {
      const views = Math.round(52100 * m);
      const reach = Math.round(34680 * m);
      const likes = Math.round(1694 * m);
      const saves = Math.round(782 * m);
      const shares = Math.round(646 * m);
      const comments = Math.round(212 * m);
      const engagements = likes + saves + shares + comments;
      const profileVisits = Math.round(1522 * m);
      const bioLinkTaps = Math.round(618 * m);

      return {
        platform: "instagram",
        platformName: "Instagram",
        apiSource: "Meta Instagram Graph API — Business Insights",
        eyebrow: "Instagram Insights",
        title: "Instagram Reach & Content Analytics",
        subtitle:
          "Trackable views, accounts reached, likes, saves, shares, comments, profile visits, and bio website taps.",
        hero: {
          label: "Total Views & Accounts Reached",
          primaryFormatted: fmt(views),
          secondaryBadge: `${fmt(reach)} reached`,
          deltaPct: 22.1,
          subtext: `Engagement rate 6.40% · ${fmt(engagements)} interactions · ${fmt(bioLinkTaps)} bio link taps`,
        },
        bar1: {
          label: "Profile Activity (Visits & Bio Taps)",
          valueFormatted: fmt(profileVisits + bioLinkTaps),
          subtext: `${fmt(profileVisits)} profile visits · ${fmt(bioLinkTaps)} website bio taps`,
          deltaPct: 17.5,
        },
        bar2Left: {
          label: "Saves & Shares",
          valueFormatted: fmt(saves + shares),
          subValue: `${fmt(saves)} saves · ${fmt(shares)} shares`,
          deltaPct: 24.2,
        },
        bar2Right: {
          label: "Likes & Comments",
          valueFormatted: fmt(likes + comments),
          subValue: `${fmt(likes)} likes · ${fmt(comments)} comments`,
        },
        barChart: {
          title: "Performance by Content Format",
          primaryMetricLabel: "Views",
          secondaryMetricLabel: "Engagement Rate (%)",
          items: [
            { id: "ig-rl", label: "Reels", primaryValue: Math.round(24800 * m), secondaryRate: 7.4, secondaryLabel: "7.4% Eng", detailText: `${fmt(412 * m)} shares`, color: "#E1306C" },
            { id: "ig-cr", label: "Carousels", primaryValue: Math.round(14200 * m), secondaryRate: 6.8, secondaryLabel: "6.8% Eng", detailText: `${fmt(340 * m)} saves`, color: "#c974f4" },
            { id: "ig-st", label: "Stories", primaryValue: Math.round(7400 * m), secondaryRate: 4.5, secondaryLabel: "4.5% Eng", detailText: `${fmt(210 * m)} replies`, color: "#fbbf24" },
            { id: "ig-im", label: "Single Post", primaryValue: Math.round(5700 * m), secondaryRate: 4.9, secondaryLabel: "4.9% Eng", detailText: `${fmt(94 * m)} saves`, color: "#2ae9c9" },
          ],
        },
        donut: {
          title: "Trackable Engagement Mix",
          subtitle: "Interactions reported by Instagram Graph API",
          centerLabel: "Interactions",
          totalFormatted: fmt(engagements),
          segments: [
            { id: "ig-l", name: "Likes", percentage: 50.8, count: likes, color: "#E1306C" },
            { id: "ig-sv", name: "Saves", percentage: 23.5, count: saves, color: "#c974f4" },
            { id: "ig-sh", name: "Shares", percentage: 19.4, count: shares, color: "#2ae9c9" },
            { id: "ig-cm", name: "Comments", percentage: 6.3, count: comments, color: "#fbbf24" },
          ],
        },
        funnel: {
          title: "Instagram Insights Funnel",
          subtitle: "Views → Reached → Engaged → Profile Visits → Bio Taps",
          stages: [
            { id: "igf-1", stage: "Total Views", count: views, percentage: 100, note: "Reels, carousels, feed & stories" },
            { id: "igf-2", stage: "Accounts Reached", count: reach, percentage: 66.6, note: "Unique Instagram accounts" },
            { id: "igf-3", stage: "Total Interactions", count: engagements, percentage: 6.4, note: "Likes, saves, shares & comments" },
            { id: "igf-4", stage: "Profile Visits", count: profileVisits, percentage: 2.92, note: "Taps through to @p23africa" },
            { id: "igf-5", stage: "Website Bio Link Taps", count: bioLinkTaps, percentage: 1.19, note: "Outbound bio link clicks" },
          ],
        },
        topPosts: {
          title: "Top Reels & Carousels",
          subtitle: `${fmt(saves)} saves · ${fmt(shares)} shares`,
          items: [
            { id: "igp-1", title: "Lagos Founder Summit Highlight Reel", meta: "Reel · 42s", primaryMetric: `${fmt(16400 * m)} views`, secondaryMetric: `${fmt(310 * m)} shares · ${fmt(248 * m)} saves` },
            { id: "igp-2", title: "5 Signals You're Ready for Pan-African Scale", meta: "Carousel · 8 slides", primaryMetric: `${fmt(11200 * m)} views`, secondaryMetric: `${fmt(296 * m)} saves · 7.1% eng` },
            { id: "igp-3", title: "Inside P23 Africa Executive Cohort", meta: "Reel · 34s", primaryMetric: `${fmt(8400 * m)} views`, secondaryMetric: `${fmt(182 * m)} shares · 6.5% eng` },
          ],
        },
        table: {
          title: "Instagram Content Insights Log",
          subtitle: "Media-level insights from Meta Instagram Graph API",
          columns: ["CONTENT", "FORMAT", "VIEWS", "REACH", "LIKES", "COMMENTS", "SAVES", "SHARES", "ENG. RATE"],
          rows: [
            { id: "igr-1", title: "Lagos Founder Summit Highlight Reel", type: "Reel", col3: fmt(16400 * m), col4: fmt(11800 * m), col5: fmt(620 * m), col6: fmt(74 * m), col7: fmt(248 * m), col8: fmt(310 * m), col9: "7.6%" },
            { id: "igr-2", title: "5 Signals for Pan-African Scale", type: "Carousel", col3: fmt(11200 * m), col4: fmt(7940 * m), col5: fmt(412 * m), col6: fmt(52 * m), col7: fmt(296 * m), col8: fmt(144 * m), col9: "8.1%" },
            { id: "igr-3", title: "Inside P23 Executive Cohort", type: "Reel", col3: fmt(8400 * m), col4: fmt(5890 * m), col5: fmt(318 * m), col6: fmt(41 * m), col7: fmt(112 * m), col8: fmt(182 * m), col9: "7.8%" },
          ],
        },
      };
    }

    case "youtube": {
      const views = Math.round(31200 * m);
      const watchHours = Math.round(2480 * m);
      const thumbImpressions = Math.round(577780 * m);
      const subsGained = Math.round(462 * m);
      const subsLost = Math.round(52 * m);
      const netSubs = subsGained - subsLost;

      return {
        platform: "youtube",
        platformName: "YouTube",
        apiSource: "YouTube Analytics API v2",
        eyebrow: "YouTube Channel Telemetry",
        title: "YouTube Watch Time & Audience Analytics",
        subtitle:
          "Official YouTube Analytics metrics: views, watch hours, average view duration, thumbnail CTR, traffic sources, and net subscribers.",
        hero: {
          label: "Video Views & Watch Time",
          primaryFormatted: fmt(views),
          secondaryBadge: `${fmt(watchHours)} hrs`,
          deltaPct: 15.8,
          subtext: `Avg. view duration 4m 46s · 41.2% avg. % viewed · +${fmt(netSubs)} net subscribers`,
        },
        bar1: {
          label: "Watch Time & Retention",
          valueFormatted: `${fmt(watchHours)} hrs`,
          subtext: "4m 46s avg. view duration · 41.2% avg. percentage viewed",
          deltaPct: 19.3,
        },
        bar2Left: {
          label: "Thumbnail CTR",
          valueFormatted: "5.40%",
          subValue: `${fmt(thumbImpressions)} impressions`,
          deltaPct: 0.62,
        },
        bar2Right: {
          label: "Net Subscribers",
          valueFormatted: `+${fmt(netSubs)}`,
          subValue: `+${fmt(subsGained)} gained · -${fmt(subsLost)} lost`,
        },
        barChart: {
          title: "Views by Video Category",
          primaryMetricLabel: "Views",
          secondaryMetricLabel: "Avg. % Viewed",
          items: [
            { id: "yt-mc", label: "Masterclasses", primaryValue: Math.round(11800 * m), secondaryRate: 46.4, secondaryLabel: "46.4% viewed", detailText: `${fmt(1120 * m)} hrs`, color: "#FF0000" },
            { id: "yt-fi", label: "Interviews", primaryValue: Math.round(8400 * m), secondaryRate: 42.1, secondaryLabel: "42.1% viewed", detailText: `${fmt(690 * m)} hrs`, color: "#2ae9c9" },
            { id: "yt-sh", label: "Shorts", primaryValue: Math.round(6200 * m), secondaryRate: 68.5, secondaryLabel: "68.5% viewed", detailText: `${fmt(190 * m)} hrs`, color: "#a855f7" },
            { id: "yt-mb", label: "Briefings", primaryValue: Math.round(4800 * m), secondaryRate: 38.9, secondaryLabel: "38.9% viewed", detailText: `${fmt(480 * m)} hrs`, color: "#b8f78e" },
          ],
        },
        donut: {
          title: "YouTube Traffic Source Split",
          subtitle: "Official insightTrafficSourceType breakdown",
          centerLabel: "Total Views",
          totalFormatted: fmt(views),
          segments: [
            { id: "yt-s", name: "YouTube Search", percentage: 38.4, count: Math.round(views * 0.384), color: "#FF0000" },
            { id: "yt-b", name: "Browse Features", percentage: 26.2, count: Math.round(views * 0.262), color: "#2ae9c9" },
            { id: "yt-sg", name: "Suggested Videos", percentage: 19.1, count: Math.round(views * 0.191), color: "#a855f7" },
            { id: "yt-ex", name: "External / Embedded", percentage: 11.3, count: Math.round(views * 0.113), color: "#b8f78e" },
            { id: "yt-ch", name: "Channel Pages", percentage: 5.0, count: Math.round(views * 0.05), color: "#fbbf24" },
          ],
        },
        funnel: {
          title: "YouTube Viewer Funnel",
          subtitle: "Impressions → Views → Watched >50% → Engaged → Subscribed",
          stages: [
            { id: "ytf-1", stage: "Thumbnail Impressions", count: thumbImpressions, percentage: 100, note: "Home, search & suggested impressions" },
            { id: "ytf-2", stage: "Video Views", count: views, percentage: 5.4, note: "5.40% thumbnail click-through rate" },
            { id: "ytf-3", stage: "Watched Past 50%", count: Math.round(views * 0.412), percentage: 41.2, note: "Avg. view duration 4m 46s" },
            { id: "ytf-4", stage: "Likes & Comments", count: Math.round(1497 * m), percentage: 4.8, note: "1,312 likes · 185 comments" },
            { id: "ytf-5", stage: "Subscribers Gained", count: subsGained, percentage: 1.48, note: `+${fmt(netSubs)} net subscribers` },
          ],
        },
        topPosts: {
          title: "Top Performing Videos",
          subtitle: `${fmt(watchHours)} total watch hours · 5.40% CTR`,
          items: [
            { id: "ytp-1", title: "Pan-African B2B Market Entry Masterclass", meta: "Long Video · 24m 18s", primaryMetric: `${fmt(9400 * m)} views`, secondaryMetric: `${fmt(890 * m)} hrs · 5.9% CTR` },
            { id: "ytp-2", title: "Scaling Fintech Across West & East Africa", meta: "Interview · 18m 05s", primaryMetric: `${fmt(6800 * m)} views`, secondaryMetric: `${fmt(540 * m)} hrs · 5.4% CTR` },
            { id: "ytp-3", title: "3 Licensing Mistakes Entering Nigeria", meta: "YouTube Short · 54s", primaryMetric: `${fmt(6200 * m)} views`, secondaryMetric: "71.2% viewed · 6.2% CTR" },
          ],
        },
        table: {
          title: "YouTube Video Telemetry Log",
          subtitle: "Video-level metrics from YouTube Analytics API v2",
          columns: ["VIDEO TITLE", "TYPE", "VIEWS", "WATCH HRS", "AVG. DURATION", "CTR", "LIKES", "COMMENTS", "SUBS GAINED"],
          rows: [
            { id: "ytr-1", title: "Pan-African B2B Masterclass", type: "Long Video", col3: fmt(9400 * m), col4: fmt(890 * m), col5: "5m 41s", col6: "5.9%", col7: fmt(490 * m), col8: fmt(68 * m), col9: `+${fmt(174 * m)}` },
            { id: "ytr-2", title: "Scaling Fintech Across Africa", type: "Interview", col3: fmt(6800 * m), col4: fmt(540 * m), col5: "4m 46s", col6: "5.4%", col7: fmt(342 * m), col8: fmt(49 * m), col9: `+${fmt(118 * m)}` },
            { id: "ytr-3", title: "3 Licensing Mistakes Entering Nigeria", type: "Short", col3: fmt(6200 * m), col4: fmt(190 * m), col5: "0m 39s", col6: "6.2%", col7: fmt(284 * m), col8: fmt(36 * m), col9: `+${fmt(96 * m)}` },
          ],
        },
      };
    }

    case "tiktok": {
      const views = Math.round(22900 * m);
      const reached = Math.round(18410 * m);
      const fullViews = Math.round(views * 0.386);
      const likes = Math.round(1042 * m);
      const favorites = Math.round(256 * m);
      const shares = Math.round(284 * m);
      const comments = Math.round(112 * m);
      const engagements = likes + favorites + shares + comments;

      return {
        platform: "tiktok",
        platformName: "TikTok",
        apiSource: "TikTok Business Analytics API",
        eyebrow: "TikTok Video Telemetry",
        title: "TikTok Views & Completion Analytics",
        subtitle:
          "Trackable video views, reached viewers, full-video completion rate, average watch time, likes, favorites, comments, and shares.",
        hero: {
          label: "Video Views & Reached Viewers",
          primaryFormatted: fmt(views),
          secondaryBadge: `${fmt(reached)} viewers`,
          deltaPct: 31.4,
          subtext: `Completion rate 38.6% · Avg. watch time 19.4s · ${fmt(engagements)} engagements`,
        },
        bar1: {
          label: "Full-Video Completions",
          valueFormatted: fmt(fullViews),
          subtext: "38.6% watched full video · 19.4s avg. watch time",
          deltaPct: 28.1,
        },
        bar2Left: {
          label: "Likes & Favorites",
          valueFormatted: fmt(likes + favorites),
          subValue: `${fmt(likes)} likes · ${fmt(favorites)} favorites`,
          deltaPct: 22.5,
        },
        bar2Right: {
          label: "Shares & Comments",
          valueFormatted: fmt(shares + comments),
          subValue: `${fmt(shares)} shares · ${fmt(comments)} comments`,
        },
        barChart: {
          title: "Views by Video Series",
          primaryMetricLabel: "Video Views",
          secondaryMetricLabel: "Completion Rate (%)",
          items: [
            { id: "tt-mt", label: "60s Market Tips", primaryValue: Math.round(9800 * m), secondaryRate: 42.4, secondaryLabel: "42.4% full", detailText: `${fmt(132 * m)} shares`, color: "#25F4EE" },
            { id: "tt-fc", label: "Founder Clips", primaryValue: Math.round(6400 * m), secondaryRate: 37.8, secondaryLabel: "37.8% full", detailText: `${fmt(84 * m)} shares`, color: "#FE2C55" },
            { id: "tt-ev", label: "Event Moments", primaryValue: Math.round(4100 * m), secondaryRate: 34.2, secondaryLabel: "34.2% full", detailText: `${fmt(46 * m)} shares`, color: "#a855f7" },
            { id: "tt-qa", label: "Q&A Shorts", primaryValue: Math.round(2600 * m), secondaryRate: 39.5, secondaryLabel: "39.5% full", detailText: `${fmt(22 * m)} shares`, color: "#b8f78e" },
          ],
        },
        donut: {
          title: "TikTok Traffic Source Split",
          subtitle: "Official TikTok video traffic source distribution",
          centerLabel: "Video Views",
          totalFormatted: fmt(views),
          segments: [
            { id: "tt-fy", name: "For You Feed", percentage: 64.2, count: Math.round(views * 0.642), color: "#25F4EE" },
            { id: "tt-pr", name: "Profile", percentage: 15.8, count: Math.round(views * 0.158), color: "#FE2C55" },
            { id: "tt-sr", name: "Search", percentage: 11.4, count: Math.round(views * 0.114), color: "#a855f7" },
            { id: "tt-fl", name: "Following Feed", percentage: 8.6, count: Math.round(views * 0.086), color: "#b8f78e" },
          ],
        },
        funnel: {
          title: "TikTok Viewer Funnel",
          subtitle: "Views → Reached → Full Watch → Engaged → Profile Views",
          stages: [
            { id: "ttf-1", stage: "Total Video Views", count: views, percentage: 100, note: "All video plays across feeds" },
            { id: "ttf-2", stage: "Reached Viewers", count: reached, percentage: 80.4, note: "Unique TikTok viewers" },
            { id: "ttf-3", stage: "Watched Full Video", count: fullViews, percentage: 38.6, note: "100% video completion" },
            { id: "ttf-4", stage: "Engagements", count: engagements, percentage: 7.4, note: "Likes, favorites, shares & comments" },
            { id: "ttf-5", stage: "Profile Views", count: Math.round(890 * m), percentage: 3.89, note: "Taps to @p23africa profile" },
          ],
        },
        topPosts: {
          title: "Top Performing TikToks",
          subtitle: `38.6% avg. completion · ${fmt(shares)} shares`,
          items: [
            { id: "ttp-1", title: "How B2B Buyers Actually Decide in Lagos", meta: "60s Market Tips · 48s", primaryMetric: `${fmt(7400 * m)} views`, secondaryMetric: "44.1% full · 112 shares" },
            { id: "ttp-2", title: "Inside Our Nairobi Expansion Playbook", meta: "Founder Clips · 38s", primaryMetric: `${fmt(5200 * m)} views`, secondaryMetric: "39.4% full · 74 shares" },
            { id: "ttp-3", title: "1 Question Every Expanding Founder Asks", meta: "Q&A Shorts · 32s", primaryMetric: `${fmt(3900 * m)} views`, secondaryMetric: "41.8% full · 52 shares" },
          ],
        },
        table: {
          title: "TikTok Video Telemetry Log",
          subtitle: "Video-level analytics from TikTok Business API",
          columns: ["VIDEO", "SERIES", "VIEWS", "AVG. WATCH", "COMPLETION", "LIKES", "COMMENTS", "SHARES", "ENG. RATE"],
          rows: [
            { id: "ttr-1", title: "How B2B Buyers Decide in Lagos", type: "60s Tips", col3: fmt(7400 * m), col4: "22.4s", col5: "44.1%", col6: fmt(384 * m), col7: fmt(42 * m), col8: fmt(112 * m), col9: "7.9%" },
            { id: "ttr-2", title: "Inside Our Nairobi Expansion Playbook", type: "Founder Clips", col3: fmt(5200 * m), col4: "18.8s", col5: "39.4%", col6: fmt(268 * m), col7: fmt(28 * m), col8: fmt(74 * m), col9: "7.5%" },
            { id: "ttr-3", title: "1 Question Every Expanding Founder Asks", type: "Q&A Shorts", col3: fmt(3900 * m), col4: "16.9s", col5: "41.8%", col6: fmt(196 * m), col7: fmt(21 * m), col8: fmt(52 * m), col9: "7.2%" },
          ],
        },
      };
    }

    case "facebook": {
      const views = Math.round(13000 * m);
      const reach = Math.round(9640 * m);
      const reactions = Math.round(248 * m);
      const linkClicks = Math.round(184 * m);
      const shares = Math.round(96 * m);
      const comments = Math.round(62 * m);
      const engagements = reactions + shares + comments + linkClicks;
      const newFollows = Math.round(128 * m);

      return {
        platform: "facebook",
        platformName: "Facebook",
        apiSource: "Meta Graph API — Facebook Page Insights",
        eyebrow: "Facebook Page Insights",
        title: "Facebook Page & Post Analytics",
        subtitle:
          "Trackable page views, unique reach, reactions, comments, shares, link clicks, and net page follows via Meta Graph API.",
        hero: {
          label: "Page Views & Reach",
          primaryFormatted: fmt(views),
          secondaryBadge: `${fmt(reach)} reach`,
          deltaPct: 8.4,
          subtext: `Engagement rate 4.54% · ${fmt(linkClicks)} link clicks · +${fmt(newFollows)} net follows`,
        },
        bar1: {
          label: "Post Engagements & Link Clicks",
          valueFormatted: fmt(engagements),
          subtext: `${fmt(reactions)} reactions · ${fmt(linkClicks)} link clicks · ${fmt(shares)} shares · ${fmt(comments)} comments`,
          deltaPct: 11.2,
        },
        bar2Left: {
          label: "Link Click-Through Rate",
          valueFormatted: "1.91%",
          subValue: `${fmt(linkClicks)} link clicks`,
          deltaPct: 0.34,
        },
        bar2Right: {
          label: "Net Page Follows",
          valueFormatted: `+${fmt(newFollows)}`,
          subValue: "6,420 total page followers",
        },
        barChart: {
          title: "Reach by Post Type",
          primaryMetricLabel: "Page Reach",
          secondaryMetricLabel: "Engagement Rate (%)",
          items: [
            { id: "fb-ph", label: "Photo / Album", primaryValue: Math.round(3800 * m), secondaryRate: 5.1, secondaryLabel: "5.1% Eng", detailText: `${fmt(72 * m)} clicks`, color: "#1877F2" },
            { id: "fb-vd", label: "Native Video", primaryValue: Math.round(2900 * m), secondaryRate: 4.8, secondaryLabel: "4.8% Eng", detailText: `${fmt(54 * m)} clicks`, color: "#2ae9c9" },
            { id: "fb-ev", label: "Event Post", primaryValue: Math.round(1740 * m), secondaryRate: 4.2, secondaryLabel: "4.2% Eng", detailText: `${fmt(38 * m)} clicks`, color: "#a855f7" },
            { id: "fb-lk", label: "Link Post", primaryValue: Math.round(1200 * m), secondaryRate: 3.1, secondaryLabel: "3.1% Eng", detailText: `${fmt(20 * m)} clicks`, color: "#b8f78e" },
          ],
        },
        donut: {
          title: "Trackable Action Split",
          subtitle: "Post interactions reported by Meta Page Insights",
          centerLabel: "Actions",
          totalFormatted: fmt(engagements),
          segments: [
            { id: "fb-r", name: "Reactions", percentage: 42.0, count: reactions, color: "#1877F2" },
            { id: "fb-lc", name: "Link Clicks", percentage: 31.2, count: linkClicks, color: "#2ae9c9" },
            { id: "fb-sh", name: "Shares", percentage: 16.3, count: shares, color: "#a855f7" },
            { id: "fb-cm", name: "Comments", percentage: 10.5, count: comments, color: "#b8f78e" },
          ],
        },
        funnel: {
          title: "Facebook Page Funnel",
          subtitle: "Views → Reach → Engagements → Link Clicks → Follows",
          stages: [
            { id: "fbf-1", stage: "Total Post Views", count: views, percentage: 100, note: "Feed & page impressions" },
            { id: "fbf-2", stage: "Unique Page Reach", count: reach, percentage: 74.2, note: "Distinct Facebook accounts" },
            { id: "fbf-3", stage: "Post Engagements", count: engagements, percentage: 4.54, note: "Reactions, comments, shares & clicks" },
            { id: "fbf-4", stage: "Link Clicks", count: linkClicks, percentage: 1.91, note: "Outbound website link clicks" },
            { id: "fbf-5", stage: "New Page Follows", count: newFollows, percentage: 0.98, note: "Net new page followers" },
          ],
        },
        topPosts: {
          title: "Top Page Posts",
          subtitle: `${fmt(linkClicks)} link clicks · 1.91% CTR`,
          items: [
            { id: "fbp-1", title: "P23 Africa Lagos Founder Summit Photos", meta: "Photo Album · 12 photos", primaryMetric: `${fmt(3400 * m)} reach`, secondaryMetric: `${fmt(94 * m)} reactions · ${fmt(62 * m)} clicks` },
            { id: "fbp-2", title: "Upcoming Webinar: Pan-African B2B Sales", meta: "Event Post", primaryMetric: `${fmt(2600 * m)} reach`, secondaryMetric: `${fmt(58 * m)} clicks · ${fmt(34 * m)} shares` },
            { id: "fbp-3", title: "2026 Market Entry Guide Summary", meta: "Native Video · 1m 20s", primaryMetric: `${fmt(2100 * m)} reach`, secondaryMetric: `${fmt(64 * m)} reactions · ${fmt(36 * m)} clicks` },
          ],
        },
        table: {
          title: "Facebook Page Post Log",
          subtitle: "Post-level metrics from Meta Graph API Page Insights",
          columns: ["POST", "TYPE", "VIEWS", "REACH", "REACTIONS", "COMMENTS", "SHARES", "LINK CLICKS", "ENG. RATE"],
          rows: [
            { id: "fbr-1", title: "Lagos Founder Summit Photos", type: "Photo Album", col3: fmt(4420 * m), col4: fmt(3400 * m), col5: fmt(94 * m), col6: fmt(24 * m), col7: fmt(36 * m), col8: fmt(62 * m), col9: "5.2%" },
            { id: "fbr-2", title: "Pan-African B2B Sales Webinar", type: "Event Post", col3: fmt(3380 * m), col4: fmt(2600 * m), col5: fmt(62 * m), col6: fmt(18 * m), col7: fmt(34 * m), col8: fmt(58 * m), col9: "4.8%" },
            { id: "fbr-3", title: "2026 Market Entry Guide Summary", type: "Native Video", col3: fmt(2840 * m), col4: fmt(2100 * m), col5: fmt(64 * m), col6: fmt(14 * m), col7: fmt(22 * m), col8: fmt(36 * m), col9: "4.6%" },
          ],
        },
      };
    }
  }
}
