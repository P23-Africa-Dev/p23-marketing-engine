export type AnalyticsChannel = "website" | "social";
export type AnalyticsDateRange = "7d" | "30d" | "90d" | "all";

export interface ChannelBarDatum {
  id: string;
  label: string;
  primaryValue: number;
  secondaryRate: number;
  secondaryLabel: string;
  conversions: number;
  revenueUsd: number;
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
  secondaryCount: number;
  secondaryLabel: string;
  ctrPct: number;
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
  revenueUsd: number;
  revenueFormatted: string;
}

export interface ChannelAnalyticsSnapshot {
  channel: AnalyticsChannel;
  eyebrow: string;
  title: string;
  subtitle: string;
  hero: {
    label: string;
    primaryValue: number;
    primaryFormatted: string;
    secondaryBadge: string;
    deltaPct: number;
    subtext: string;
    simulateLabel: string;
    secondaryCtaLabel: string;
    secondaryCtaHref: string;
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
}

const RANGE_MULTIPLIER: Record<AnalyticsDateRange, number> = {
  "7d": 0.27,
  "30d": 1,
  "90d": 2.85,
  all: 7.4,
};

function fmtNum(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

function fmtUsd(n: number): string {
  return `$${Math.round(n).toLocaleString("en-US")}`;
}

export function getChannelAnalyticsSnapshot(
  channel: AnalyticsChannel,
  range: AnalyticsDateRange,
  pulseOffset = 0
): ChannelAnalyticsSnapshot {
  const m = RANGE_MULTIPLIER[range];

  if (channel === "website") {
    const sessions = Math.round(48920 * m) + pulseOffset;
    const uniqueVisitors = Math.round(sessions * 0.699);
    const engagedSessions = Math.round(sessions * 0.686);
    const highIntentViews = Math.round(sessions * 0.342);
    const formStarts = Math.round(sessions * 0.084);
    const qualifiedLeads = Math.round(sessions * 0.0289);
    const pipelineUsd = Math.round(264500 * m) + pulseOffset * 14;
    const cvrPct = Number(((qualifiedLeads / Math.max(1, sessions)) * 100).toFixed(2));

    const barItems: ChannelBarDatum[] = [
      {
        id: "pg-market-entry",
        label: "Market Entry",
        primaryValue: Math.round(14280 * m) + Math.round(pulseOffset * 0.3),
        secondaryRate: 3.4,
        secondaryLabel: "3.4% CVR",
        conversions: Math.round(486 * m),
        revenueUsd: Math.round(98400 * m),
        revenueFormatted: fmtUsd(98400 * m),
        color: "#2ae9c9",
      },
      {
        id: "pg-membership",
        label: "Membership",
        primaryValue: Math.round(11140 * m) + Math.round(pulseOffset * 0.22),
        secondaryRate: 3.1,
        secondaryLabel: "3.1% CVR",
        conversions: Math.round(345 * m),
        revenueUsd: Math.round(64200 * m),
        revenueFormatted: fmtUsd(64200 * m),
        color: "#a855f7",
      },
      {
        id: "pg-programmes",
        label: "Programmes",
        primaryValue: Math.round(8620 * m) + Math.round(pulseOffset * 0.18),
        secondaryRate: 2.7,
        secondaryLabel: "2.7% CVR",
        conversions: Math.round(233 * m),
        revenueUsd: Math.round(47800 * m),
        revenueFormatted: fmtUsd(47800 * m),
        color: "#b8f78e",
      },
      {
        id: "pg-expansion",
        label: "Expansion Guide",
        primaryValue: Math.round(6940 * m) + Math.round(pulseOffset * 0.14),
        secondaryRate: 2.5,
        secondaryLabel: "2.5% CVR",
        conversions: Math.round(174 * m),
        revenueUsd: Math.round(28900 * m),
        revenueFormatted: fmtUsd(28900 * m),
        color: "#38bdf8",
      },
      {
        id: "pg-consult",
        label: "Consultation",
        primaryValue: Math.round(4680 * m) + Math.round(pulseOffset * 0.1),
        secondaryRate: 4.8,
        secondaryLabel: "4.8% CVR",
        conversions: Math.round(118 * m),
        revenueUsd: Math.round(18400 * m),
        revenueFormatted: fmtUsd(18400 * m),
        color: "#fbbf24",
      },
      {
        id: "pg-resources",
        label: "Resource Hub",
        primaryValue: Math.round(3260 * m) + Math.round(pulseOffset * 0.06),
        secondaryRate: 1.9,
        secondaryLabel: "1.9% CVR",
        conversions: Math.round(56 * m),
        revenueUsd: Math.round(6800 * m),
        revenueFormatted: fmtUsd(6800 * m),
        color: "#f87171",
      },
    ];

    const donutSegments: ChannelDonutSegment[] = [
      {
        id: "acq-seo",
        name: "Organic Search (SEO)",
        percentage: 41.2,
        count: Math.round(sessions * 0.412),
        color: "#2ae9c9",
        highlightMetric: "3.3% CVR",
      },
      {
        id: "acq-direct",
        name: "Direct & Brand",
        percentage: 23.8,
        count: Math.round(sessions * 0.238),
        color: "#a855f7",
        highlightMetric: "3.1% CVR",
      },
      {
        id: "acq-referral",
        name: "Referral & Partner",
        percentage: 16.4,
        count: Math.round(sessions * 0.164),
        color: "#b8f78e",
        highlightMetric: "2.9% CVR",
      },
      {
        id: "acq-paid",
        name: "Paid Search (SEM)",
        percentage: 11.9,
        count: Math.round(sessions * 0.119),
        color: "#fbbf24",
        highlightMetric: "2.4% CVR",
      },
      {
        id: "acq-email",
        name: "Email & Newsletter",
        percentage: 6.7,
        count: Math.round(sessions * 0.067),
        color: "#f87171",
        highlightMetric: "4.2% CVR",
      },
    ];

    const trackedAssets: TrackedAssetItem[] = [
      {
        id: "cta-strategy",
        label: "Book Strategy Call CTA",
        target: "/consultation · Hero + Sticky Bar",
        tag: "Consultation",
        clicks: Math.round(2840 * m) + Math.round(pulseOffset * 0.08),
        secondaryCount: Math.round(2190 * m),
        secondaryLabel: "unique",
        ctrPct: 6.4,
      },
      {
        id: "cta-playbook",
        label: "2026 Africa Market Entry Playbook",
        target: "/resources/market-entry-guide",
        tag: "Lead Magnet",
        clicks: Math.round(2120 * m) + Math.round(pulseOffset * 0.05),
        secondaryCount: Math.round(1780 * m),
        secondaryLabel: "unique",
        ctrPct: 5.1,
      },
      {
        id: "cta-membership",
        label: "Apply for P23 Membership",
        target: "/membership · Pricing Tier CTA",
        tag: "Membership",
        clicks: Math.round(1690 * m) + Math.round(pulseOffset * 0.04),
        secondaryCount: Math.round(1340 * m),
        secondaryLabel: "unique",
        ctrPct: 4.3,
      },
      {
        id: "cta-syllabus",
        label: "Download Programme Syllabus",
        target: "/programmes/executive-cohort",
        tag: "Programmes",
        clicks: Math.round(1245 * m) + Math.round(pulseOffset * 0.03),
        secondaryCount: Math.round(980 * m),
        secondaryLabel: "unique",
        ctrPct: 3.8,
      },
    ];

    const reportRows: ChannelReportRow[] = [
      {
        id: "wr-1",
        name: "/market-entry/west-africa",
        group: "B2B Market Entry",
        tag: "Organic SEO",
        volume: Math.round(14280 * m) + Math.round(pulseOffset * 0.3),
        metricA: "4m 18s",
        metricB: "26.4%",
        clicks: Math.round(2840 * m),
        ratePct: 3.4,
        leads: Math.round(486 * m),
        revenueUsd: Math.round(98400 * m),
        revenueFormatted: fmtUsd(98400 * m),
      },
      {
        id: "wr-2",
        name: "/membership/apply",
        group: "Membership",
        tag: "Direct & Brand",
        volume: Math.round(11140 * m) + Math.round(pulseOffset * 0.22),
        metricA: "3m 54s",
        metricB: "29.1%",
        clicks: Math.round(1690 * m),
        ratePct: 3.1,
        leads: Math.round(345 * m),
        revenueUsd: Math.round(64200 * m),
        revenueFormatted: fmtUsd(64200 * m),
      },
      {
        id: "wr-3",
        name: "/programmes/executive-cohort",
        group: "Paid Programmes",
        tag: "Paid Search",
        volume: Math.round(8620 * m) + Math.round(pulseOffset * 0.18),
        metricA: "3m 36s",
        metricB: "32.8%",
        clicks: Math.round(1245 * m),
        ratePct: 2.7,
        leads: Math.round(233 * m),
        revenueUsd: Math.round(47800 * m),
        revenueFormatted: fmtUsd(47800 * m),
      },
      {
        id: "wr-4",
        name: "/resources/expansion-guide-2026",
        group: "B2B Market Entry",
        tag: "Referral",
        volume: Math.round(6940 * m) + Math.round(pulseOffset * 0.14),
        metricA: "4m 05s",
        metricB: "30.2%",
        clicks: Math.round(2120 * m),
        ratePct: 2.5,
        leads: Math.round(174 * m),
        revenueUsd: Math.round(28900 * m),
        revenueFormatted: fmtUsd(28900 * m),
      },
      {
        id: "wr-5",
        name: "/consultation/book",
        group: "B2B Market Entry",
        tag: "Email & Direct",
        volume: Math.round(4680 * m) + Math.round(pulseOffset * 0.1),
        metricA: "2m 49s",
        metricB: "21.5%",
        clicks: Math.round(980 * m),
        ratePct: 4.8,
        leads: Math.round(118 * m),
        revenueUsd: Math.round(18400 * m),
        revenueFormatted: fmtUsd(18400 * m),
      },
    ];

    return {
      channel: "website",
      eyebrow: "P23 Website Intelligence",
      title: "Website Traffic & Conversion Analytics",
      subtitle:
        "Real-time session telemetry, acquisition attribution, landing page funnel progression, and CTA conversion performance.",
      hero: {
        label: "Website Sessions & Visitors",
        primaryValue: sessions,
        primaryFormatted: fmtNum(sessions),
        secondaryBadge: `${fmtNum(uniqueVisitors)} unique`,
        deltaPct: 18.6,
        subtext: "Avg. session 3m 42s · Bounce rate 31.4% · Core Web Vitals 96/100",
        simulateLabel: "Simulate Traffic (+250)",
        secondaryCtaLabel: "Inspect CRM Leads",
        secondaryCtaHref: "/crm/leads?source=website",
      },
      bar1: {
        label: "Website-Attributed Pipeline",
        valueFormatted: fmtUsd(pipelineUsd),
        subtext: `across ${fmtNum(qualifiedLeads)} verified website conversions`,
        deltaPct: 21.4,
      },
      bar2Left: {
        label: "Conversion Rate (CVR)",
        valueFormatted: `${cvrPct}%`,
        subValue: `${fmtNum(qualifiedLeads)} leads`,
        deltaPct: 0.64,
      },
      bar2Right: {
        label: "Engaged Sessions",
        valueFormatted: "68.6%",
        subValue: "3.8 pages/visit · 3m 42s avg",
      },
      barChart: {
        title: "Landing Page Performance",
        primaryMetricLabel: "Sessions",
        secondaryMetricLabel: "Conversion Rate (%)",
        items: barItems,
      },
      donut: {
        title: "Traffic Acquisition Split",
        subtitle: "Channel share & qualified conversion efficiency",
        centerLabel: "Total Sessions",
        totalFormatted: fmtNum(sessions),
        segments: donutSegments,
      },
      funnel: {
        title: "Website Conversion Funnel",
        subtitle: "Sessions → Engaged → Intent → Form → Lead",
        stages: [
          {
            id: "wf-1",
            stage: "Total Sessions",
            count: sessions,
            percentage: 100,
            note: "All tracked web visits across P23 Africa properties",
          },
          {
            id: "wf-2",
            stage: "Engaged Visits (>30s)",
            count: engagedSessions,
            percentage: 68.6,
            note: "2+ pages viewed or active scroll depth >60%",
          },
          {
            id: "wf-3",
            stage: "High-Intent Page Views",
            count: highIntentViews,
            percentage: 34.2,
            note: "Pricing, Market Entry & Programme syllabus views",
          },
          {
            id: "wf-4",
            stage: "Form / CTA Initiated",
            count: formStarts,
            percentage: 8.4,
            note: "Lead capture forms, playbooks & booking widgets",
          },
          {
            id: "wf-5",
            stage: "Qualified Lead / Booking",
            count: qualifiedLeads,
            percentage: cvrPct,
            note: `${fmtUsd(pipelineUsd)} website-attributed pipeline`,
          },
        ],
      },
      trackedAssets: {
        title: "Tracked CTAs & Conversion Events",
        subtitle: `${fmtNum(
          trackedAssets.reduce((sum, a) => sum + a.clicks, 0)
        )} tracked clicks · 4.9% avg CTR`,
        items: trackedAssets,
      },
      reportTable: {
        title: "Landing Page & Attribution Breakdown",
        subtitle:
          "Granular route performance by Business Engine, acquisition source, engagement quality, and pipeline contribution",
        filterLabel: "Filter website reports by engine",
        filterAllLabel: "All Engines",
        filterOptions: [
          "All Engines",
          "B2B Market Entry",
          "Membership",
          "Paid Programmes",
        ],
        columns: [
          "LANDING PAGE",
          "ENGINE",
          "TOP SOURCE",
          "SESSIONS",
          "AVG. TIME",
          "BOUNCE",
          "CTA CLICKS",
          "CVR",
          "PIPELINE",
        ],
        rows: reportRows,
      },
    };
  }

  // Social Media Analytics Snapshot
  const impressions = Math.round(312400 * m) + pulseOffset;
  const uniqueReach = Math.round(impressions * 0.592);
  const engagements = Math.round(impressions * 0.0584);
  const linkClicks = Math.round(impressions * 0.0342);
  const socialLeads = Math.round(914 * m) + Math.round(pulseOffset * 0.012);
  const pipelineUsd = Math.round(158400 * m) + pulseOffset * 6;
  const engRatePct = Number(((engagements / Math.max(1, impressions)) * 100).toFixed(2));
  const ctrPct = Number(((linkClicks / Math.max(1, impressions)) * 100).toFixed(2));

  const barItems: ChannelBarDatum[] = [
    {
      id: "soc-linkedin",
      label: "LinkedIn",
      primaryValue: Math.round(124800 * m) + Math.round(pulseOffset * 0.4),
      secondaryRate: 6.9,
      secondaryLabel: "6.9% Eng",
      conversions: Math.round(418 * m),
      revenueUsd: Math.round(78400 * m),
      revenueFormatted: fmtUsd(78400 * m),
      color: "#2ae9c9",
    },
    {
      id: "soc-x",
      label: "X (Twitter)",
      primaryValue: Math.round(68400 * m) + Math.round(pulseOffset * 0.22),
      secondaryRate: 5.2,
      secondaryLabel: "5.2% Eng",
      conversions: Math.round(196 * m),
      revenueUsd: Math.round(32600 * m),
      revenueFormatted: fmtUsd(32600 * m),
      color: "#38bdf8",
    },
    {
      id: "soc-instagram",
      label: "Instagram",
      primaryValue: Math.round(52100 * m) + Math.round(pulseOffset * 0.16),
      secondaryRate: 6.4,
      secondaryLabel: "6.4% Eng",
      conversions: Math.round(134 * m),
      revenueUsd: Math.round(21800 * m),
      revenueFormatted: fmtUsd(21800 * m),
      color: "#c974f4",
    },
    {
      id: "soc-youtube",
      label: "YouTube",
      primaryValue: Math.round(31200 * m) + Math.round(pulseOffset * 0.1),
      secondaryRate: 4.8,
      secondaryLabel: "4.8% Eng",
      conversions: Math.round(92 * m),
      revenueUsd: Math.round(14900 * m),
      revenueFormatted: fmtUsd(14900 * m),
      color: "#f87171",
    },
    {
      id: "soc-tiktok",
      label: "TikTok",
      primaryValue: Math.round(22900 * m) + Math.round(pulseOffset * 0.08),
      secondaryRate: 7.4,
      secondaryLabel: "7.4% Eng",
      conversions: Math.round(46 * m),
      revenueUsd: Math.round(6900 * m),
      revenueFormatted: fmtUsd(6900 * m),
      color: "#b8f78e",
    },
    {
      id: "soc-facebook",
      label: "Facebook",
      primaryValue: Math.round(13000 * m) + Math.round(pulseOffset * 0.04),
      secondaryRate: 3.1,
      secondaryLabel: "3.1% Eng",
      conversions: Math.round(28 * m),
      revenueUsd: Math.round(3800 * m),
      revenueFormatted: fmtUsd(3800 * m),
      color: "#fbbf24",
    },
  ];

  const donutSegments: ChannelDonutSegment[] = [
    {
      id: "fmt-carousel",
      name: "Thought Leadership Carousels",
      percentage: 34.6,
      count: Math.round(engagements * 0.346),
      color: "#2ae9c9",
      highlightMetric: "7.1% Eng",
    },
    {
      id: "fmt-video",
      name: "Founder Video Clips",
      percentage: 26.8,
      count: Math.round(engagements * 0.268),
      color: "#c974f4",
      highlightMetric: "6.4% Eng",
    },
    {
      id: "fmt-threads",
      name: "Market Intel Threads",
      percentage: 18.4,
      count: Math.round(engagements * 0.184),
      color: "#38bdf8",
      highlightMetric: "5.5% Eng",
    },
    {
      id: "fmt-events",
      name: "Event & Webinar Recaps",
      percentage: 12.7,
      count: Math.round(engagements * 0.127),
      color: "#b8f78e",
      highlightMetric: "4.9% Eng",
    },
    {
      id: "fmt-partners",
      name: "Partner Spotlights",
      percentage: 7.5,
      count: Math.round(engagements * 0.075),
      color: "#fbbf24",
      highlightMetric: "4.2% Eng",
    },
  ];

  const trackedAssets: TrackedAssetItem[] = [
    {
      id: "sc-li-report",
      label: "West Africa Market Entry Report",
      target: "LinkedIn Carousel · utm_campaign=wa_q4",
      tag: "LinkedIn",
      clicks: Math.round(3840 * m) + Math.round(pulseOffset * 0.06),
      secondaryCount: Math.round(920 * m),
      secondaryLabel: "shares",
      ctrPct: 4.8,
    },
    {
      id: "sc-x-thread",
      label: "Fintech Expansion Regulatory Thread",
      target: "X (Twitter) · utm_campaign=fintech_intel",
      tag: "X (Twitter)",
      clicks: Math.round(2490 * m) + Math.round(pulseOffset * 0.04),
      secondaryCount: Math.round(640 * m),
      secondaryLabel: "reposts",
      ctrPct: 3.9,
    },
    {
      id: "sc-ig-summit",
      label: "Lagos Founder Summit Highlight Reel",
      target: "Instagram Reels · utm_campaign=summit_26",
      tag: "Instagram",
      clicks: Math.round(1920 * m) + Math.round(pulseOffset * 0.03),
      secondaryCount: Math.round(780 * m),
      secondaryLabel: "saves",
      ctrPct: 3.6,
    },
    {
      id: "sc-yt-masterclass",
      label: "Pan-African B2B Sales Masterclass",
      target: "YouTube · utm_campaign=exec_webinar",
      tag: "YouTube",
      clicks: Math.round(1480 * m) + Math.round(pulseOffset * 0.02),
      secondaryCount: Math.round(410 * m),
      secondaryLabel: "subs",
      ctrPct: 4.1,
    },
  ];

  const reportRows: ChannelReportRow[] = [
    {
      id: "sr-1",
      name: "West Africa Market Entry Carousel",
      group: "LinkedIn",
      tag: "Carousel",
      volume: Math.round(124800 * m) + Math.round(pulseOffset * 0.4),
      metricA: fmtNum(8611 * m),
      metricB: "6.9%",
      clicks: Math.round(3840 * m),
      ratePct: 4.8,
      leads: Math.round(418 * m),
      revenueUsd: Math.round(78400 * m),
      revenueFormatted: fmtUsd(78400 * m),
    },
    {
      id: "sr-2",
      name: "Fintech Expansion Regulatory Thread",
      group: "X (Twitter)",
      tag: "Thread",
      volume: Math.round(68400 * m) + Math.round(pulseOffset * 0.22),
      metricA: fmtNum(3556 * m),
      metricB: "5.2%",
      clicks: Math.round(2490 * m),
      ratePct: 3.9,
      leads: Math.round(196 * m),
      revenueUsd: Math.round(32600 * m),
      revenueFormatted: fmtUsd(32600 * m),
    },
    {
      id: "sr-3",
      name: "Lagos Founder Summit Reel Series",
      group: "Instagram",
      tag: "Video Reel",
      volume: Math.round(52100 * m) + Math.round(pulseOffset * 0.16),
      metricA: fmtNum(3334 * m),
      metricB: "6.4%",
      clicks: Math.round(1920 * m),
      ratePct: 3.6,
      leads: Math.round(134 * m),
      revenueUsd: Math.round(21800 * m),
      revenueFormatted: fmtUsd(21800 * m),
    },
    {
      id: "sr-4",
      name: "Pan-African B2B Sales Masterclass",
      group: "YouTube",
      tag: "Long Video",
      volume: Math.round(31200 * m) + Math.round(pulseOffset * 0.1),
      metricA: fmtNum(1497 * m),
      metricB: "4.8%",
      clicks: Math.round(1480 * m),
      ratePct: 4.1,
      leads: Math.round(92 * m),
      revenueUsd: Math.round(14900 * m),
      revenueFormatted: fmtUsd(14900 * m),
    },
    {
      id: "sr-5",
      name: "60s Executive Insights Clips",
      group: "TikTok",
      tag: "Short Video",
      volume: Math.round(22900 * m) + Math.round(pulseOffset * 0.08),
      metricA: fmtNum(1694 * m),
      metricB: "7.4%",
      clicks: Math.round(740 * m),
      ratePct: 3.2,
      leads: Math.round(46 * m),
      revenueUsd: Math.round(6900 * m),
      revenueFormatted: fmtUsd(6900 * m),
    },
  ];

  return {
    channel: "social",
    eyebrow: "P23 Social Media Intelligence",
    title: "Social Media Reach & Attribution Analytics",
    subtitle:
      "Cross-platform impressions, audience engagement velocity, content format share, and social-to-CRM lead attribution.",
    hero: {
      label: "Total Reach & Impressions",
      primaryValue: impressions,
      primaryFormatted: fmtNum(impressions),
      secondaryBadge: `${fmtNum(uniqueReach)} reach`,
      deltaPct: 24.8,
      subtext: `Engagement rate ${engRatePct}% · ${fmtNum(
        engagements
      )} interactions · 682 high-intent social signals`,
      simulateLabel: "Simulate Social Pulse (+500)",
      secondaryCtaLabel: "Open Social Listening",
      secondaryCtaHref: "/social-listening",
    },
    bar1: {
      label: "Social-Attributed Pipeline",
      valueFormatted: fmtUsd(pipelineUsd),
      subtext: `across ${fmtNum(socialLeads)} social-sourced leads & inbound DMs`,
      deltaPct: 19.2,
    },
    bar2Left: {
      label: "Avg. Engagement Rate",
      valueFormatted: `${engRatePct}%`,
      subValue: `${fmtNum(engagements)} interactions`,
      deltaPct: 1.12,
    },
    bar2Right: {
      label: "Link Clicks & CTR",
      valueFormatted: `${ctrPct}%`,
      subValue: `${fmtNum(linkClicks)} link clicks · 418 DMs`,
    },
    barChart: {
      title: "Platform Performance",
      primaryMetricLabel: "Impressions",
      secondaryMetricLabel: "Engagement Rate (%)",
      items: barItems,
    },
    donut: {
      title: "Content Format Engagement Mix",
      subtitle: "Interaction share by creative format across platforms",
      centerLabel: "Engagements",
      totalFormatted: fmtNum(engagements),
      segments: donutSegments,
    },
    funnel: {
      title: "Social Discovery to Lead Funnel",
      subtitle: "Impressions → Reach → Engage → Clicks → CRM",
      stages: [
        {
          id: "sf-1",
          stage: "Total Impressions",
          count: impressions,
          percentage: 100,
          note: "Organic + boosted distribution across 6 platforms",
        },
        {
          id: "sf-2",
          stage: "Unique Audience Reach",
          count: uniqueReach,
          percentage: 59.2,
          note: "Deduplicated B2B decision-makers & founders",
        },
        {
          id: "sf-3",
          stage: "Engagements & Shares",
          count: engagements,
          percentage: engRatePct,
          note: "Likes, comments, saves, carousel swipes & reposts",
        },
        {
          id: "sf-4",
          stage: "Profile & Link Clicks",
          count: linkClicks,
          percentage: ctrPct,
          note: "UTM-tagged bio links, post CTAs & landing cards",
        },
        {
          id: "sf-5",
          stage: "CRM Leads & Inbound DMs",
          count: socialLeads,
          percentage: 0.98,
          note: `${fmtUsd(pipelineUsd)} social-attributed pipeline`,
        },
      ],
    },
    trackedAssets: {
      title: "Top Tracked Campaigns & Links",
      subtitle: `${fmtNum(linkClicks)} total link clicks · ${ctrPct}% avg CTR`,
      items: trackedAssets,
    },
    reportTable: {
      title: "Social Campaign & Platform Telemetry Report",
      subtitle:
        "Granular campaign performance across LinkedIn, X, Instagram, YouTube, and TikTok with CRM pipeline attribution",
      filterLabel: "Filter social reports by platform",
      filterAllLabel: "All Platforms",
      filterOptions: [
        "All Platforms",
        "LinkedIn",
        "X (Twitter)",
        "Instagram",
        "YouTube",
        "TikTok",
      ],
      columns: [
        "CAMPAIGN / POST",
        "PLATFORM",
        "FORMAT",
        "IMPRESSIONS",
        "ENGAGEMENTS",
        "ENG. RATE",
        "LINK CLICKS",
        "CTR",
        "PIPELINE",
      ],
      rows: reportRows,
    },
  };
}
