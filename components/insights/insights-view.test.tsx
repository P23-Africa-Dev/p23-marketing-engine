import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import React from "react";
import { InsightsView, daysText, hoursText } from "./insights-view";

const REPORT = vi.hoisted(() => ({
  meta: { range: "90d", period: { start: "", end: "", label: "Last 90 days" }, generatedAt: "2026-12-16T12:00:00Z", leads: 3 },
  anomalies: [
    {
      id: 1, metric: "sessions", label: "Website visits", day: "2026-12-15", value: 90, baseline: 20, expectedLow: 6, expectedHigh: 34,
      direction: "up", changePercent: 350, summary: "Website visits were 90 on 15 Dec, against a usual 20 (up 350%).",
    },
  ],
  speedToLead: {
    targetHours: 4, leads: 3, responded: 2, waiting: 1, medianHours: 6, withinTargetRate: 33.3,
    byOwner: [{ id: 2, name: "Bayo", leads: 2, responded: 2, waiting: 0, medianHours: 6, withinTargetRate: 50 }],
    bySource: [],
    overdue: [{ id: 9, name: "Waiting Hot", company: "Kora", hot: true, owner: null, waitingHours: 120 }],
  },
  velocity: {
    stages: { leads: 3, engaged: 2, qualified: 1, won: 1 },
    stepRates: { engaged: 66.7, qualified: 50, won: 100, overall: 33.3 },
    medianDays: { toFirstContact: 1, toQualified: 1, toWon: 2, leadToWon: 4 },
    lost: { total: 0, beforeContact: 0, afterContact: 0, afterQualifying: 0 },
    stalledDays: 21, stalledCount: 0, stalled: [],
  },
  sourceQuality: {
    sources: [{ key: "website", label: "Website", color: "#a855f7", leads: 2, qualified: 1, won: 1, qualifiedRate: 50, winRate: 50, revenueGbp: 9000, revenuePerLeadGbp: 4500 }],
    websiteChannels: [],
  },
  demand: {
    countries: [{ country: "Nigeria", region: "West Africa", sessions: 30, sessionsPrevious: 10, growthPercent: 200, leads: 1, guideDownloads: 4, consultations: 2, won: 1, revenueGbp: 9000, leadsPer1kVisits: 33.3, signal: "rising" }],
    regions: [],
    rising: ["Nigeria"],
  },
  content: {
    pages: [{ route: "Market_Entry", title: "Market entry", sessions: 30, leadRate: 6.67, leads: 2, qualified: 1, won: 1, qualifiedRate: 50, winRate: 50, revenueGbp: 9000, revenuePerLeadGbp: 4500 }],
    leadsWithLandingPage: 2,
    missedOpportunities: [{ route: "About_Us", title: "About us", sessions: 25 }],
    guides: [{ key: "playbook_downloads", title: "Founders Playbook", downloads: 12, leads: 3, qualified: 2, won: 1, qualifiedRate: 66.7, winRate: 33.3, revenueGbp: 2500, revenuePerLeadGbp: 833.33 }],
    events: [],
    socialPosts: [{ key: "post-1", title: "Launching our Q4 programme", platform: "linkedin", account: "P23 Africa", url: "https://linkedin.example/p/1", publishedAt: "2026-12-01", visits: 40, leads: 2, qualified: 1, won: 0, qualifiedRate: 50, winRate: 0, revenueGbp: 0, revenuePerLeadGbp: 0 }],
  },
  definitions: { "insights.speed_to_lead": { what: "How long leads wait.", how: "First response.", note: "" } },
}));

vi.mock("@/hooks/use-insights", () => ({
  useInsights: () => ({ data: REPORT, isLoading: false, isError: false, refetch: vi.fn() }),
}));

describe("InsightsView", () => {
  it("shows what changed, who is waiting, the funnel, source quality, demand and pages", () => {
    render(<InsightsView />);

    expect(within(screen.getByTestId("anomaly-1")).getByText(/Website visits up 350%/)).toBeTruthy();
    expect(screen.getByTestId("insights-median-response").textContent).toContain("6 h");
    expect(screen.getByTestId("insights-within-target").textContent).toContain("33.3%");
    expect(within(screen.getByTestId("overdue-9")).getByText("5 days")).toBeTruthy();
    expect(screen.getByTestId("stage-won").textContent).toContain("100% of previous");
    expect(within(screen.getByTestId("insights-sources")).getByText("£4,500")).toBeTruthy();
    expect(screen.getByTestId("insights-demand").textContent).toContain("Rising: Nigeria");
    expect(screen.getByTestId("insights-content").textContent).toContain("About us (25 visits)");
    expect(screen.getByTestId("insights-guides").textContent).toContain("Founders Playbook");
    expect(screen.getByTestId("insights-events").textContent).toContain("No seats booked in this period.");
    expect(within(screen.getByTestId("insights-social-posts")).getByRole("link", { name: "Launching our Q4 programme" }).getAttribute("href")).toBe(
      "https://linkedin.example/p/1",
    );
  });

  it("states response times in plain units", () => {
    expect(hoursText(0.25)).toBe("15 min");
    expect(hoursText(6)).toBe("6 h");
    expect(hoursText(72)).toBe("3 days");
    expect(hoursText(null)).toBe("—");
    expect(daysText(0)).toBe("under a day");
    expect(daysText(1)).toBe("1 day");
  });
});
