import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import React from "react";
import type { AnalyticsChannel, AnalyticsDateRange, ChannelAnalyticsSnapshot } from "@/lib/api/contracts/channel-analytics";
import type { SocialPlatformAnalyticsSnapshot, SocialPlatformSlug } from "@/lib/api/contracts/social-platform-analytics";
import { AnalyticsView, platformTabForId } from "./analytics-view";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

// ResponsiveContainer mock for jsdom environment
vi.mock("recharts", async (importOriginal) => {
  const original = await importOriginal<typeof import("recharts")>();
  return {
    ...original,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div style={{ width: 400, height: 300 }}>{children}</div>
    ),
  };
});

// ---- Fixtures in the backend's response format (AnalyticsController) ----

const def = (what: string) => ({ what, how: `How ${what} is counted.`, note: "" });
const meta = {
  generatedAt: "2026-12-16T12:00:00Z",
  period: { start: "2026-11-16T00:00:00Z", end: "2026-12-16T12:00:00Z", label: "Last 30 days" },
  lastSyncedAt: "2026-12-16T11:57:00Z",
  syncedLabel: "Synced 3 min ago",
};

function website(range: AnalyticsDateRange): ChannelAnalyticsSnapshot {
  return {
    channel: "website",
    range,
    eyebrow: "P23 Website Intelligence",
    title: "Website Traffic & Conversion Analytics",
    subtitle: "Real visits to p23africa.com (bots removed).",
    hero: {
      label: "Website Sessions & Visitors",
      primaryValue: 18_204,
      primaryFormatted: "18,204",
      secondaryBadge: "15,930 visitors",
      deltaPct: range === "all" ? null : -12.5,
      subtext: "1.21 pages per session · Bounce rate 84.3%",
      simulateLabel: "Refresh data",
      secondaryCtaLabel: "Inspect CRM Leads",
      secondaryCtaHref: "/crm/leads?source=website",
    },
    bar1: { label: "Website-Attributed Pipeline", valueFormatted: "£12,400", subtext: "from 31 website leads (26 matched to their visit)", deltaPct: 8 },
    bar2Left: { label: "Conversion Rate (CVR)", valueFormatted: "0.17%", subValue: "31 leads ÷ 18,204 sessions", deltaPct: 3.1 },
    bar2Right: { label: "Engaged Sessions", valueFormatted: "2,912", subValue: "16% of sessions" },
    barChart: {
      title: "Landing Page Performance",
      primaryMetricLabel: "Sessions",
      secondaryMetricLabel: "Conversion Rate (%)",
      items: [
        { id: "pg-Home_Page", label: "Home Page", primaryValue: 9000, secondaryRate: 0.1, secondaryLabel: "0.1% CVR", conversions: 9, revenueGbp: 3000, revenueFormatted: "£3,000", color: "#2ae9c9" },
      ],
    },
    donut: {
      title: "Traffic Acquisition Split",
      subtitle: "Where sessions came from",
      centerLabel: "Total Sessions",
      totalFormatted: "18,204",
      segments: [
        { id: "acq-direct", name: "Direct & Brand", percentage: 70, count: 12743, color: "#b8f78e", highlightMetric: "0.1% CVR" },
        { id: "acq-organic_search", name: "Organic Search", percentage: 30, count: 5461, color: "#2ae9c9", highlightMetric: "0.3% CVR" },
      ],
    },
    funnel: {
      title: "Website Conversion Funnel",
      subtitle: "Sessions → Engaged → High intent → Action → Lead",
      stages: [
        { id: "wf-1", stage: "Total Sessions", count: 18204, percentage: 100, note: "Human visits" },
        { id: "wf-5", stage: "Website Leads", count: 31, percentage: 0.17, note: "£12,400 stated budget" },
      ],
    },
    trackedAssets: {
      title: "Completed Website Actions",
      subtitle: "164 forms sent, bookings & downloads",
      items: [
        { id: "act-playbook", label: "Founders' Playbook download", target: "Playbook download form (site-wide)", tag: "Lead Magnet", clicks: 120, primaryLabel: "completed", secondaryCount: 118, secondaryLabel: "people", ctrPct: null, rateLabel: "of page sessions" },
        { id: "act-contact", label: "Contact enquiry sent", target: "Contact page form", tag: "B2B Market Entry", clicks: 12, primaryLabel: "completed", secondaryCount: 12, secondaryLabel: "people", ctrPct: 0.6, rateLabel: "of page sessions" },
      ],
    },
    reportTable: {
      title: "Landing Page & Attribution Breakdown",
      subtitle: "Each page people arrived on",
      filterLabel: "Filter website reports by engine",
      filterAllLabel: "All Engines",
      filterOptions: ["All Engines", "B2B Market Entry", "Membership", "General"],
      columns: ["LANDING PAGE", "ENGINE", "TOP SOURCE", "SESSIONS", "AVG. TIME", "BOUNCE", "CTA CLICKS", "CVR", "PIPELINE"],
      rows: [
        { id: "wr-Market_Entry_Page", name: "Market Entry Page", group: "B2B Market Entry", tag: "Organic Search", volume: 640, metricA: "1m 12s", metricB: "61%", clicks: 0, ratePct: 0.47, leads: 3, revenueGbp: 4500, revenueFormatted: "£4,500" },
        { id: "wr-NOEL_Page", name: "NOEL Page", group: "Membership", tag: "Social Media", volume: 410, metricA: "—", metricB: "70%", clicks: 0, ratePct: 1.2, leads: 5, revenueGbp: 0, revenueFormatted: "£0" },
      ],
    },
    meta: { ...meta, botViewsExcluded: 2011, ctaTracking: false },
    definitions: {
      "website.hero": def("Website visits"),
      "website.pipeline": def("Website pipeline"),
      "website.cvr": def("Website CVR"),
      "website.engaged": def("Engaged sessions"),
      "website.landingPages": def("Landing pages"),
      "website.sources": def("Traffic sources"),
      "website.funnel": def("Website funnel"),
      "website.ctas": def("Completed actions"),
      "website.table": def("Landing page table"),
    },
  };
}

function social(range: AnalyticsDateRange): ChannelAnalyticsSnapshot {
  const w = website(range);
  return {
    ...w,
    channel: "social",
    eyebrow: "P23 Social Intelligence",
    title: "Social Media Performance & Attribution",
    hero: { ...w.hero, label: "Website Visits from Social", primaryValue: 1204, primaryFormatted: "1,204", secondaryBadge: "1,100 visitors", secondaryCtaHref: "/social-listening", secondaryCtaLabel: "Open Social Listening" },
    bar1: { label: "Social-Attributed Pipeline", valueFormatted: "£2,100", subtext: "from 9 leads", deltaPct: null },
    bar2Left: { label: "Avg. Engagement Rate", valueFormatted: "—", subValue: "Connect accounts in Settings", deltaPct: null },
    bar2Right: { label: "Engaged Social Visits", valueFormatted: "301", subValue: "25% of social visits" },
    donut: { ...w.donut, title: "Where Social Visitors Landed", segments: [{ id: "land-NOEL_Page", name: "NOEL Page", percentage: 100, count: 1204, color: "#a855f7", highlightMetric: "1,204 visits" }] },
    funnel: { ...w.funnel, title: "Social → Lead Funnel" },
    trackedAssets: {
      title: "Tagged Social Links",
      subtitle: "940 visits from links with UTM tags",
      items: [{ id: "cmp-instagram-ig", label: "ig", target: "Instagram · social", tag: "Instagram", clicks: 938, primaryLabel: "visits", secondaryCount: 870, secondaryLabel: "visitors", ctrPct: 0.4, rateLabel: "to lead" }],
    },
    reportTable: {
      ...w.reportTable,
      title: "Social Links & Attribution Breakdown",
      filterLabel: "Filter social reports by platform",
      filterAllLabel: "All Platforms",
      filterOptions: ["All Platforms", "LinkedIn", "Instagram"],
      columns: ["CAMPAIGN / LINK", "PLATFORM", "TYPE", "VISITS", "ENGAGED", "AVG. TIME", "HIGH-INTENT", "LEADS", "CVR", "STATED BUDGET"],
      rows: [
        { id: "sr-instagram-ig", detail: { kind: "campaign", key: "instagram:ig" }, name: "ig", nameDetail: 'Link tagged "ig"', group: "Instagram", tag: "Tagged link", volume: 938, metricA: "201", metricB: "—", clicks: 80, ratePct: 0.4, leads: 4, revenueGbp: 900, revenueFormatted: "£900" },
        { id: "sr-linkedin-dec", detail: { kind: "campaign", key: "linkedin:dec-launch" }, name: "dec-launch", group: "LinkedIn", tag: "Tagged link", volume: 28, metricA: "9", metricB: "41s", clicks: 6, ratePct: 3.57, leads: 1, revenueGbp: 1200, revenueFormatted: "£1,200" },
        { id: "sr-threads-untagged", name: "Untagged links & profile", group: "Threads", tag: "Referral", volume: 2, metricA: "0", metricB: "—", clicks: 0, ratePct: 0, leads: 0, revenueGbp: 0, revenueFormatted: "£0" },
      ],
    },
    meta: { ...meta, unmatchedLeads: 2 },
    definitions: {
      "social.hero": def("Social visits"),
      "social.engagementRate": def("Engagement rate"),
      "social.col.cvr": def("How many of these visits became a lead"),
      "social.col.budget": def("What these leads said they could spend. Not money received"),
    },
  };
}

function platformData(platform: SocialPlatformSlug, range: AnalyticsDateRange): SocialPlatformAnalyticsSnapshot {
  const label = platform === "linkedin" ? "LinkedIn" : "YouTube";
  return {
    platform,
    range,
    platformName: label,
    apiSource: `Measured on p23africa.com · Synced 3 min ago · ${label} account not connected`,
    eyebrow: `P23 ${label} Intelligence`,
    title: `${label} Performance & Attribution`,
    subtitle: "Visits and leads",
    hero: { label: `Website Visits from ${label}`, primaryValue: 54, primaryFormatted: "54", secondaryBadge: "50 visitors", deltaPct: 20, subtext: "4.5% of all social visits" },
    bar1: { label: `Leads from ${label}`, valueFormatted: "£200", subtext: "1 lead", deltaPct: null },
    bar2Left: { label: "Engagement Rate", valueFormatted: "—", subValue: `Connect ${label} in Settings`, deltaPct: null },
    bar2Right: { label: platform === "youtube" ? "Subscribers" : "Followers", valueFormatted: "—", subValue: `Connect ${label} in Settings` },
    barChart: { title: `Visits from ${label} Over Time`, primaryMetricLabel: "Visits", secondaryMetricLabel: "Engaged (%)", items: [] },
    donut: { title: `Where ${label} Visitors Landed`, subtitle: "", centerLabel: "Social Visits", totalFormatted: "54", segments: [] },
    funnel: { title: `${label} → Lead Funnel`, subtitle: "", stages: [] },
    topPosts: { title: `Top ${label} Links`, subtitle: "", items: [{ id: "tl-0", title: "dec-launch", meta: "Tagged link · social", primaryMetric: "28 visits", secondaryMetric: "1 lead" }] },
    table: { title: "Links & Landing Pages", subtitle: "", columns: ["LINK / PAGE", "TYPE", "VISITS", "ENGAGED", "AVG. TIME", "HIGH-INTENT", "LEADS", "CVR", "PIPELINE"], rows: [] },
    meta: { ...meta, connected: false },
    definitions: { "platform.followers": def("Followers") },
  };
}

function splitPlatformData(platform: SocialPlatformSlug, range: AnalyticsDateRange): SocialPlatformAnalyticsSnapshot {
  const base = platformData(platform, range);
  return {
    ...base,
    meta: { ...base.meta, layout: "split" },
    account: {
      state: "not_connected",
      platform,
      platformName: base.platformName,
      provider: platform === "youtube" ? "google" : platform,
      title: `From your ${base.platformName} account`,
      subtitle: `Connect P23's ${base.platformName} account once and everyone in the workspace sees these figures.`,
      accounts: [],
      cards: [{ key: "followers", label: "Followers", valueFormatted: "—", subValue: "connect to see", deltaPct: null }],
      lastPostAt: null,
      note: null,
      unlocks: ["Followers and their growth"],
      topPosts: { title: `Top ${base.platformName} Posts`, subtitle: "", items: [] },
    },
  };
}

vi.mock("@/hooks/use-social-accounts", () => ({
  useConnectSocialProvider: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/use-current-user", () => ({
  useCurrentUser: () => ({ user: { can_manage_social: true } }),
}));

const state = vi.hoisted(() => ({
  pending: false,
  fail: false,
  split: false,
  websiteRows: null as ChannelAnalyticsSnapshot["reportTable"]["rows"] | null,
  refresh: vi.fn(),
  download: vi.fn(),
}));

vi.mock("@/hooks/use-channel-analytics", () => ({
  useChannelAnalytics: (channel: AnalyticsChannel, range: AnalyticsDateRange) => {
    if (state.pending) return { data: undefined, isError: false };
    if (state.fail) {
      return { data: undefined, isError: true, error: new Error("Couldn't reach the server."), refetch: vi.fn() };
    }
    const base = channel === "website" ? website(range) : social(range);
    if (channel === "social" && state.split) base.meta = { ...base.meta, layout: "split" };
    const data =
      channel === "website" && state.websiteRows
        ? { ...base, reportTable: { ...base.reportTable, rows: state.websiteRows } }
        : base;
    return { data, isError: false, error: null, refetch: vi.fn() };
  },
  useSocialPlatformAnalytics: (platform: SocialPlatformSlug, range: AnalyticsDateRange) => ({
    data: state.pending ? undefined : state.split ? splitPlatformData(platform, range) : platformData(platform, range),
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
  useRefreshAnalytics: () => ({ refresh: state.refresh, refreshing: false }),
  downloadAnalyticsReport: state.download,
  // The details panel: one LinkedIn lead behind the "dec-launch" row.
  useAnalyticsDetails: (detail: { kind: string; key: string } | null) => ({
    isLoading: false,
    isError: false,
    error: null,
    data: detail
      ? {
          kind: detail.kind, key: detail.key, range: "1y", title: "dec-launch · LinkedIn", subtitle: "Visits tagged dec-launch.", period: "Last 12 months",
          figures: [
            { key: "visits", label: "Visits", value: "28", formula: "21 different visitors; bots left out." },
            { key: "cvr", label: "CVR", value: "3.57%", formula: "1 lead ÷ 28 visits." },
            { key: "budget", label: "Stated budget", value: "£1,200", formula: "The budgets leads typed into the website form. Not money received." },
          ],
          leads: [{ id: 42, name: "Ada Ventures", company: "Ada Ltd", origin: "Website", budgetGbp: 1200, budgetFormatted: "£1,200", stage: "Qualified", lost: false, matchedBy: "Same website session", arrivedAt: "2026-12-10T10:00:00Z", href: "/crm/leads?leadId=42" }],
          landingPages: [{ route: "Service_Page", title: "Services", visits: 28, share: 100 }],
          tags: [{ utmSource: "linkedin", utmMedium: "social", utmCampaign: "dec-launch", visits: 28 }],
          referrers: [],
          actions: [{ type: "platform", platform: "linkedin", label: "Open LinkedIn page" }],
          note: null,
        }
      : undefined,
  }),
}));

function pickOption(label: string, optionLabel: string) {
  fireEvent.click(screen.getByLabelText(label));
  fireEvent.click(screen.getByRole("option", { name: optionLabel }));
}

describe("AnalyticsView (measured website & social data)", () => {
  beforeEach(() => {
    mockPush.mockClear();
    state.pending = false;
    state.fail = false;
    state.split = false;
    window.history.replaceState(null, "", "/analytics");
    state.websiteRows = null;
    state.refresh.mockReset().mockResolvedValue(website("30d"));
    state.download.mockReset().mockImplementation(async (channel: string, range: string, platform?: string) =>
      `p23-${platform ?? (channel === "website" ? "website" : "social-media")}-analytics-${range}-2026-12-16.csv`,
    );
  });

  it("shows the Website figures from the API with a signed change and every info hint", () => {
    render(<AnalyticsView />);

    expect(screen.getByTestId("toggle-website-channel").classList.contains("is-active")).toBe(true);
    expect(screen.getByText("Website Traffic & Conversion Analytics")).toBeDefined();
    const hero = screen.getByTestId("kpi-channel-hero");
    expect(hero.textContent).toContain("18,204");
    expect(hero.textContent).toContain("15,930 visitors");
    expect(hero.textContent).toContain("-12.5%");
    expect(hero.textContent).not.toContain("+-12.5%");
    expect(screen.getByTestId("kpi-channel-pipeline").textContent).toContain("£12,400");
    expect(screen.getByTestId("kpi-channel-efficiency").textContent).toContain("0.17%");
    expect(screen.getByTestId("analytics-synced-pill").textContent).toBe("Synced 3 min ago");
    expect(screen.queryByText("Live")).toBeNull();

    // Completed actions: a rate only where one is measured.
    const assets = screen.getByTestId("analytics-tracked-assets-card").textContent ?? "";
    expect(assets).toContain("120 completed");
    expect(assets).toContain("118 people");
    expect(assets).not.toContain("null");
    expect(assets).toContain("0.6% of page sessions");

    for (const key of ["website.hero", "website.pipeline", "website.cvr", "website.engaged", "website.landingPages", "website.sources", "website.funnel", "website.ctas", "website.table"]) {
      expect(screen.getByTestId(`info-hint-${key}`)).toBeDefined();
    }
    fireEvent.mouseEnter(screen.getByTestId("info-hint-website.hero"));
    expect(screen.getByTestId("info-hint-tip-website.hero").textContent).toContain("How Website visits is counted.");
  });

  it("shows — instead of a change for All time", () => {
    render(<AnalyticsView />);
    pickOption("Date range selector", "All Time");
    const pill = screen.getByTestId("kpi-channel-hero").querySelector("[title='No earlier period to compare']");
    expect(pill?.textContent).toBe("—");
  });

  it("switches to Social media, where unconnected account figures are — not numbers", () => {
    render(<AnalyticsView />);
    fireEvent.click(screen.getByTestId("toggle-social-channel"));

    expect(screen.getByTestId("toggle-social-channel").classList.contains("is-active")).toBe(true);
    expect(screen.getByText("Social Media Performance & Attribution")).toBeDefined();
    expect(screen.getByTestId("kpi-channel-hero").textContent).toContain("1,204");
    const efficiency = screen.getByTestId("kpi-channel-efficiency").textContent ?? "";
    expect(efficiency).toContain("—");
    expect(efficiency).toContain("Connect accounts in Settings");
    expect(screen.getByTestId("analytics-tracked-assets-card").textContent).toContain("938 visits");
    expect(screen.getByTestId("info-hint-social.engagementRate")).toBeDefined();
  });

  it("refreshes from the server and exports the server-built CSV", async () => {
    render(<AnalyticsView />);

    fireEvent.click(screen.getByTestId("analytics-refresh-btn"));
    await waitFor(() => expect(state.refresh).toHaveBeenCalledWith("website", "1y"));
    expect(await screen.findByText("Refreshed · synced 3 min ago")).toBeDefined();

    fireEvent.click(screen.getByTestId("export-analytics-report-btn"));
    await waitFor(() => expect(state.download).toHaveBeenCalledWith("website", "1y"));
    expect((await screen.findByTestId("analytics-toast")).textContent).toContain("Exported p23-website-analytics-1y-2026-12-16.csv");

    fireEvent.click(screen.getByTestId("toggle-social-channel"));
    fireEvent.click(screen.getByTestId("export-analytics-report-btn"));
    await waitFor(() => expect(state.download).toHaveBeenCalledWith("social", "1y"));
  });

  it("filters the report table by engine (Website) and platform (Social media)", () => {
    render(<AnalyticsView />);

    pickOption("Filter website reports by engine", "Membership");
    expect(screen.getByTestId("channel-analytics-report-table").textContent).toContain("—");
    let table = screen.getByTestId("channel-analytics-report-table").textContent ?? "";
    expect(table).toContain("NOEL Page");
    expect(table).not.toContain("Market Entry Page");

    pickOption("Filter website reports by engine", "General");
    expect(screen.getByTestId("channel-analytics-report-table").textContent).toContain("No visits in this period for General.");

    fireEvent.click(screen.getByTestId("toggle-social-channel"));
    pickOption("Filter social reports by platform", "LinkedIn");
    table = screen.getByTestId("channel-analytics-report-table").textContent ?? "";
    expect(table).toContain("dec-launch");
    expect(screen.queryByTestId("report-row-sr-instagram-ig")).toBeNull();
  });

  it("shows platform pages from the API, with the sub-nav only on Social media", () => {
    render(<AnalyticsView />);
    expect(screen.queryByTestId("analytics-social-subnav")).toBeNull();

    fireEvent.click(screen.getByTestId("toggle-social-channel"));
    expect(screen.getByTestId("analytics-subnav-overview").getAttribute("aria-selected")).toBe("true");

    fireEvent.click(screen.getByTestId("analytics-subnav-linkedin"));
    expect(screen.getByTestId("platform-analytics-linkedin")).toBeDefined();
    expect(screen.getByText("LinkedIn Performance & Attribution")).toBeDefined();
    expect(screen.getByTestId("platform-hero-kpi").textContent).toContain("54");
    expect(screen.getByTestId("platform-api-source").textContent).toContain("LinkedIn account not connected");
    expect(screen.getByTestId("platform-telemetry-table").textContent).toContain("No visits from LinkedIn in this period.");
    expect(screen.getByTestId("info-hint-platform.followers")).toBeDefined();

    fireEvent.click(screen.getByTestId("analytics-subnav-youtube"));
    expect(screen.getByText("YouTube Performance & Attribution")).toBeDefined();
    expect(screen.getByText("Subscribers")).toBeDefined();

    fireEvent.click(screen.getByTestId("toggle-website-channel"));
    expect(screen.queryByTestId("analytics-social-subnav")).toBeNull();
    expect(screen.getByText("Website Traffic & Conversion Analytics")).toBeDefined();
  });

  it("keeps navigation available while each analytics report loads", () => {
    state.pending = true;
    render(<AnalyticsView />);
    const checkLoading = () => {
      expect(screen.getByRole("status", { name: "Loading analytics" })).toBeDefined();
      expect(screen.queryByTestId("analytics-error")).toBeNull();
      expect(screen.queryByTestId("platform-hero-kpi")).toBeNull();
    };
    checkLoading();
    fireEvent.click(screen.getByTestId("toggle-social-channel"));
    checkLoading();
    for (const platform of ["linkedin", "x", "instagram", "youtube", "tiktok", "facebook"]) {
      fireEvent.click(screen.getByTestId("analytics-subnav-" + platform));
      expect(screen.getByTestId("platform-analytics-" + platform)).toBeDefined();
      checkLoading();
    }
  });

  it("splits a platform page into website figures and the account section, and keeps the classic layout when switched off", () => {
    state.split = true;
    const { unmount } = render(<AnalyticsView />);
    fireEvent.click(screen.getByTestId("toggle-social-channel"));
    expect(screen.getByTestId("platform-website-section").textContent).toContain("Measured on p23africa.com");
    expect(screen.queryByText("From your accounts")).toBeNull();
    fireEvent.click(screen.getByTestId("analytics-subnav-linkedin"));
    expect(screen.getByTestId("platform-api-source")).toBeDefined();
    expect(screen.getByTestId("platform-account-section").getAttribute("data-state")).toBe("not_connected");
    expect(screen.queryByText("Engagement Rate")).toBeNull();
    unmount();

    state.split = false;
    window.history.replaceState(null, "", "/analytics");
    render(<AnalyticsView />);
    fireEvent.click(screen.getByTestId("toggle-social-channel"));
    expect(screen.queryByTestId("platform-website-section")).toBeNull();
    fireEvent.click(screen.getByTestId("analytics-subnav-linkedin"));
    expect(screen.queryByTestId("platform-account-section")).toBeNull();
    expect(screen.getByText("Engagement Rate")).toBeDefined();
  });

  it("keeps the channel, platform tab and range in the address, and reopens them after a reload", async () => {
    const { unmount } = render(<AnalyticsView />);
    fireEvent.click(screen.getByTestId("toggle-social-channel"));
    fireEvent.click(screen.getByTestId("analytics-subnav-youtube"));
    await waitFor(() => expect(window.location.search).toBe("?channel=social&tab=youtube&range=1y"));
    unmount();

    // A reload renders the page afresh from the same address.
    window.history.replaceState(null, "", "/analytics?channel=social&tab=linkedin&range=30d");
    render(<AnalyticsView />);
    expect(await screen.findByTestId("platform-analytics-linkedin")).toBeDefined();
    expect(window.location.search).toBe("?channel=social&tab=linkedin&range=30d");
  });

  it("opens a row's details: formulas, the leads behind the budget, tags, and the platform page", async () => {
    render(<AnalyticsView />);
    fireEvent.click(screen.getByTestId("toggle-social-channel"));

    fireEvent.click(screen.getByTestId("report-row-sr-linkedin-dec"));

    const panel = await screen.findByTestId("analytics-details");
    expect(screen.getByTestId("details-figure-cvr").textContent).toContain("1 lead ÷ 28 visits");
    expect(screen.getByTestId("details-figure-budget").textContent).toContain("Not money received");
    const lead = screen.getByTestId("details-lead-42");
    expect(lead.textContent).toContain("Ada Ventures");
    expect(lead.textContent).toContain("£1,200");
    expect(lead.querySelector("a")?.getAttribute("href")).toBe("/crm/leads?leadId=42");
    expect(panel.textContent).toContain("utm_source=linkedin&utm_medium=social&utm_campaign=dec-launch");
    expect(mockPush).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("details-open-platform"));
    expect(await screen.findByTestId("platform-analytics-linkedin")).toBeDefined();
    await waitFor(() => expect(window.location.search).toBe("?channel=social&tab=linkedin&range=1y"));
    expect(screen.queryByTestId("analytics-details")).toBeNull();
  });

  it("shows the Leads column, column hints, the tag line and the unmatched-leads note", () => {
    render(<AnalyticsView />);
    fireEvent.click(screen.getByTestId("toggle-social-channel"));

    const table = screen.getByTestId("channel-analytics-report-table");
    expect(table.textContent).toContain("STATED BUDGET");
    expect(table.textContent).not.toContain("PIPELINE");
    expect(screen.getByTestId("info-hint-social.col.cvr")).toBeDefined();
    expect(screen.getByTestId("info-hint-social.col.budget")).toBeDefined();
    expect(screen.getByTestId("report-row-sr-instagram-ig").textContent).toContain('Link tagged "ig"');
    expect(screen.getByTestId("unmatched-leads-note").textContent).toContain("2 website leads");
  });

  it("leaves rows without details unclickable", () => {
    render(<AnalyticsView />);
    fireEvent.click(screen.getByTestId("toggle-social-channel"));

    const row = screen.getByTestId("report-row-sr-threads-untagged");
    expect(row.getAttribute("role")).toBeNull();
    fireEvent.click(row);

    expect(screen.queryByTestId("analytics-details")).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("maps row and bar ids to platform tabs", () => {
    expect(platformTabForId("sr-instagram-ig")).toBe("instagram");
    expect(platformTabForId("sr-x-untagged")).toBe("x");
    expect(platformTabForId("pl-facebook")).toBe("facebook");
    expect(platformTabForId("sr-threads-untagged")).toBeNull();
    expect(platformTabForId("land-NOEL_Page")).toBeNull();
  });

  it("ignores an unknown tab or range in the address", async () => {
    window.history.replaceState(null, "", "/analytics?channel=social&tab=myspace&range=5y");
    render(<AnalyticsView />);
    await waitFor(() => expect(window.location.search).toBe("?channel=social&range=1y"));
    expect(screen.queryByTestId("platform-analytics-myspace")).toBeNull();
  });

  it("shows an error, never sample figures, when the API fails", () => {
    state.fail = true;
    render(<AnalyticsView />);
    expect(screen.getByTestId("analytics-error").textContent).toContain("Couldn't reach the server.");
    expect(screen.queryByTestId("kpi-channel-hero")).toBeNull();
  });

  it("paginates the report table, changes page size, and resets page when filtering", () => {
    state.websiteRows = Array.from({ length: 13 }, (_, i) => ({
      id: `wr-page-${i + 1}`,
      name: `Landing Page ${i + 1}`,
      group: i % 2 === 0 ? "General" : "Membership",
      tag: "Direct & Brand",
      volume: 100 - i,
      metricA: "30s",
      metricB: "50%",
      clicks: 0,
      ratePct: 0.5,
      leads: 1,
      revenueGbp: 0,
      revenueFormatted: "£0",
    }));

    render(<AnalyticsView />);

    const table = () => screen.getByTestId("channel-analytics-report-table").textContent ?? "";
    expect(table()).toContain("Landing Page 1");
    expect(table()).toContain("Landing Page 10");
    expect(table()).not.toContain("Landing Page 11");
    expect(screen.getByTestId("channel-analytics-table-pagination").textContent).toContain("Showing 1–10 of 13");

    fireEvent.click(screen.getByLabelText("Next page"));
    expect(table()).not.toContain("Landing Page 10");
    expect(table()).toContain("Landing Page 11");
    expect(table()).toContain("Landing Page 13");
    expect(screen.getByTestId("channel-analytics-table-pagination").textContent).toContain("Showing 11–13 of 13");

    // Filtering resets to page 1 (7 General rows: 1, 3, 5, 7, 9, 11, 13)
    pickOption("Filter website reports by engine", "General");
    expect(table()).toContain("Landing Page 1");
    expect(table()).toContain("Landing Page 13");
    expect(screen.getByTestId("channel-analytics-table-pagination").textContent).toContain("Showing 1–7 of 7");
    expect(screen.queryByLabelText("Report table pagination")).toBeNull();

    // Reset filter and increase page size to 25
    pickOption("Filter website reports by engine", "All Engines");
    pickOption("Rows per page", "25 / page");
    expect(table()).toContain("Landing Page 13");
    expect(screen.getByTestId("channel-analytics-table-pagination").textContent).toContain("Showing 1–13 of 13");
  });
});
