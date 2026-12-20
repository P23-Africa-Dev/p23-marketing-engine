import { ExecutiveDashboardView } from "@/components/dashboard/executive/executive-dashboard-view";
import { isFeatureEnabled } from "@/lib/config/feature-flags";
import { Navbar } from "@/components/layout/navbar";
import { P23ThemeProvider } from "@/components/providers/theme-provider";
import {
  buildExecutiveDashboardData,
  type ExecutiveDashboardData,
} from "@/lib/api/contracts/executive-dashboard";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

const DEFINITIONS: ExecutiveDashboardData["definitions"] = {
  "kpi.totalRevenue": { what: "Money received in the selected period.", how: "Paid consultations and won deals.", note: "Compared with the same length of time just before." },
  "kpi.qualifiedLeads": { what: "New leads that are worth pursuing.", how: "Reached Qualified or later.", note: "" },
  "kpi.conversionRate": { what: "How many new leads became customers.", how: "Won ÷ leads.", note: "Example: 5 won out of 50 leads = 10%." },
  revenueFlow: { what: "Revenue over time.", how: "7 equal parts.", note: "" },
  engines: { what: "Each engine's share of revenue.", how: "Engine revenue ÷ all revenue.", note: "" },
  hotLeads: { what: "Open leads with the strongest intent.", how: "Score 40 or more.", note: "" },
  leadSources: { what: "Where new leads came from.", how: "Each lead counts once.", note: "" },
  funnel: { what: "How far new leads got.", how: "Milestones reached.", note: "" },
  activity: { what: "The latest things that happened.", how: "Merged from the CRM and Customers.", note: "" },
  "breakdown.regions": { what: "Where revenue came from.", how: "By customer country.", note: "" },
  "forecast.projection": { what: "Expected revenue in the next 90 days.", how: "Run rate × 90 + weighted pipeline.", note: "" },
};

function fixture(overrides: Partial<ExecutiveDashboardData> = {}): ExecutiveDashboardData {
  const base = buildExecutiveDashboardData({ range: "30d", revPeriod: "30D" });
  return {
    ...base,
    definitions: DEFINITIONS,
    businessEngines: {
      ...base.businessEngines,
      items: base.businessEngines.items.map((item, i) => ({
        ...item,
        slug: ["b2b_market_entry", "membership", "paid_programmes"][i],
      })),
    },
    realtimeActivity: {
      ...base.realtimeActivity,
      items: base.realtimeActivity.items.map((item, i) => ({ ...item, href: i === 0 ? "/crm/leads?leadId=7" : null })),
    },
    ...overrides,
  };
}

let fetchMock: ReturnType<typeof vi.fn>;

function respondWith(data: ExecutiveDashboardData) {
  fetchMock.mockImplementation(async (url: string) => {
    if (String(url).includes("/dashboard/executive/export")) {
      return new Response("﻿\"P23 Africa · Executive Growth Report\"\n", {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=UTF-8",
          "Content-Disposition": 'attachment; filename="p23-executive-growth-report-30d-2026-12-16.csv"',
        },
      });
    }
    return new Response(JSON.stringify({ success: true, message: "", errors: null, data }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });
}

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  return render(
    <QueryClientProvider client={queryClient}>
      <P23ThemeProvider>{ui}</P23ThemeProvider>
    </QueryClientProvider>,
  );
}

async function renderDashboard() {
  renderWithProviders(<ExecutiveDashboardView />);
  await screen.findByTestId("kpi-total-revenue");
}

describe("ExecutiveDashboardView", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.removeAttribute("data-p23-theme");
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    respondWith(fixture());
    URL.createObjectURL = vi.fn(() => "blob:report");
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads real figures from the dashboard API, never sample data while loading", async () => {
    renderWithProviders(<ExecutiveDashboardView />);

    // Nothing is shown before the API answers.
    expect(screen.queryByTestId("kpi-total-revenue")).toBeNull();
    await screen.findByTestId("kpi-total-revenue");

    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("/dashboard/executive?range=1y&revPeriod=1Y");

    expect(screen.getByTestId("dashboard-greeting-eyebrow").textContent).toContain("WELCOME BACK, THERE");
    expect(screen.getByTestId("kpi-total-revenue").textContent).toContain("£184,200");
    expect(screen.getByTestId("kpi-qualified-leads").textContent).toContain("24,850");
    expect(screen.getByTestId("kpi-conversion-rate").textContent).toContain("18.7%");
    expect(screen.queryByTestId("kpi-active-opps")).toBeNull();

    // The dashboard links to Email Automation only while its flag is on.
    const emailLink = screen.queryByTestId("dashboard-view-email-automation-btn");
    if (isFeatureEnabled("campaigns")) {
      expect(emailLink?.getAttribute("href")).toBe("/email-automation");
    } else {
      expect(emailLink).toBeNull();
    }
  });

  it("asks for the new period when the timeframe changes", async () => {
    await renderDashboard();
    fireEvent.click(screen.getByLabelText("Dashboard timeframe"));
    fireEvent.click(screen.getByRole("option", { name: "Last 90 days" }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => String(u).includes("range=90d&revPeriod=1Y"))).toBe(true));

    fireEvent.click(screen.getByTestId("rev-period-7D"));
    await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => String(u).includes("range=90d&revPeriod=7D"))).toBe(true));
    expect(screen.getByTestId("rev-period-7D").getAttribute("aria-selected")).toBe("true");
  });

  it("shows an error with retry instead of made-up numbers when the API fails", async () => {
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ success: false, message: "Server error" }), { status: 500 }));
    renderWithProviders(<ExecutiveDashboardView />);

    // The hook retries a server error twice before reporting it.
    const alert = await screen.findByTestId("dashboard-load-error", undefined, { timeout: 8000 });
    expect(alert.textContent).toContain("Server error");
    expect(screen.queryByTestId("kpi-total-revenue")).toBeNull();

    respondWith(fixture());
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByTestId("kpi-total-revenue");
  }, 15000);

  it("links every card to where the data can be managed", async () => {
    await renderDashboard();

    expect(screen.getByTestId("hot-leads-manage").getAttribute("href")).toBe("/crm/automation");
    expect(screen.getByTestId("recent-activity-see-all").getAttribute("href")).toBe("/dashboard/activity?range=30d");
    // The front engine card (Paid Programmes) is selected by default.
    expect(screen.getByTestId("business-engines-view").getAttribute("href")).toBe("/customers?engine=paid_programmes");
    fireEvent.click(screen.getByText("Membership"));
    expect(screen.getByTestId("business-engines-view").getAttribute("href")).toBe("/customers?engine=membership");

    const activity = screen.getByTestId("card-realtime-activity");
    expect(activity.querySelector('a[href="/crm/leads?leadId=7"]')).not.toBeNull();
    expect(screen.getByTestId("card-hot-leads").textContent).toContain("TechGlobal Ltd");
  });

  it("shows social media from connected accounts, with dashes where nothing is connected", async () => {
    respondWith(
      fixture({
        social: {
          connectedPlatforms: 1,
          followers: { formatted: "940", gainFormatted: "+40" },
          views: { formatted: "2,000" },
          engagementRate: { formatted: "3%" },
          leads: { value: 9, formatted: "9", pipelineFormatted: "£2,100", deltaPercent: null },
          platforms: [
            { platform: "linkedin", platformName: "LinkedIn", state: "connected", followersFormatted: "940", gainFormatted: "+40" },
            { platform: "facebook", platformName: "Facebook", state: "no_activity", followersFormatted: "17", gainFormatted: null },
            { platform: "tiktok", platformName: "TikTok", state: "not_connected", followersFormatted: "—", gainFormatted: null },
          ],
          note: null,
          href: "/analytics",
        },
      }),
    );
    await renderDashboard();

    const card = screen.getByTestId("card-social-summary");
    expect(card.textContent).toContain("1 of 3 platforms connected");
    expect(screen.getByTestId("social-stat-followers").textContent).toContain("940");
    expect(screen.getByTestId("social-stat-followers").textContent).toContain("+40 in period");
    expect(screen.getByTestId("social-stat-leads").textContent).toContain("£2,100 stated budget");
    expect(screen.getByTestId("social-platform-facebook").textContent).toContain("No activity");
    expect(screen.getByTestId("social-platform-tiktok").textContent).toContain("Not connected");
    expect(screen.getByTestId("social-summary-open").getAttribute("href")).toBe("/analytics");
  });

  it("leaves the social card out of an older response without it", async () => {
    respondWith(fixture({ social: undefined }));
    await renderDashboard();
    expect(screen.queryByTestId("card-social-summary")).toBeNull();
  });

  it("shows a falling revenue change with a minus sign", async () => {
    const base = fixture();
    respondWith(
      fixture({
        kpis: {
          ...base.kpis,
          totalRevenue: { ...base.kpis.totalRevenue, deltaPercent: -12.5, deltaAmountFormatted: "-£450", subtext: "vs. previous period" },
          qualifiedLeads: { ...base.kpis.qualifiedLeads, deltaPercent: 0 },
        },
      }),
    );
    await renderDashboard();

    const hero = screen.getByTestId("kpi-total-revenue").textContent ?? "";
    expect(hero).toContain("-12.5%");
    expect(hero).not.toContain("+-");
    expect(hero).toContain("-£450 vs. previous period");
    expect(screen.getByTestId("kpi-qualified-leads").textContent).toContain("0%");
    expect(screen.getByTestId("kpi-qualified-leads").textContent).not.toContain("+0%");
  });

  it("explains each figure in a quiet hint on hover, focus and tap", async () => {
    await renderDashboard();

    const hint = screen.getByTestId("info-hint-kpi.totalRevenue");
    expect(screen.queryByRole("tooltip")).toBeNull();

    fireEvent.mouseEnter(hint);
    const tip = screen.getByRole("tooltip");
    expect(tip.textContent).toContain("Money received in the selected period.");
    expect(hint.getAttribute("aria-describedby")).toBe(tip.id);
    fireEvent.mouseLeave(hint);
    expect(screen.queryByRole("tooltip")).toBeNull();

    // Keyboard: focus opens, Escape closes.
    act(() => hint.focus());
    expect(screen.getByRole("tooltip")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
    act(() => hint.blur());

    // Tap toggles it.
    fireEvent.click(screen.getByTestId("info-hint-kpi.conversionRate"));
    expect(screen.getByRole("tooltip").textContent).toContain("5 won out of 50 leads = 10%");

    // Every card header carries a hint.
    for (const key of ["kpi.qualifiedLeads", "revenueFlow", "engines", "hotLeads", "leadSources", "funnel", "activity"]) {
      expect(screen.getByTestId(`info-hint-${key}`)).toBeTruthy();
    }
  });

  it("hides a hint when the server sends no definition for it", async () => {
    respondWith(fixture({ definitions: {} }));
    await renderDashboard();
    expect(screen.queryByTestId("info-hint-kpi.totalRevenue")).toBeNull();
  });

  it("opens the breakdown and forecast dialogs without another request and exports the server report", async () => {
    await renderDashboard();
    const calls = fetchMock.mock.calls.length;

    fireEvent.click(screen.getByTestId("btn-view-breakdown"));
    expect(screen.getByTestId("revenue-breakdown-modal")).toBeTruthy();
    expect(screen.getByText(/West Africa Hub/i)).toBeTruthy();
    expect(screen.getByTestId("info-hint-breakdown.regions")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Done/i }));
    expect(screen.queryByTestId("revenue-breakdown-modal")).toBeNull();

    fireEvent.click(screen.getByTestId("btn-forecast"));
    expect(screen.getByText(/90-Day Growth Forecast/i)).toBeTruthy();
    expect(screen.getByTestId("info-hint-forecast.projection")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Close Forecast/i }));
    expect(fetchMock.mock.calls.length).toBe(calls);

    fireEvent.click(screen.getByTestId("export-report-btn"));
    expect(await screen.findByTestId("export-toast")).toBeTruthy();
    expect(screen.getByTestId("export-toast").textContent).toContain(
      "Exported p23-executive-growth-report-30d-2026-12-16.csv",
    );
    expect(String(fetchMock.mock.calls.at(-1)?.[0])).toContain("/dashboard/executive/export?range=1y&revPeriod=1Y");
  });

  it("renders inside the dark-teal .se-workspace background while keeping the shared navbar untouched", async () => {
    renderWithProviders(
      <>
        <Navbar />
        <ExecutiveDashboardView />
      </>,
    );

    await waitFor(() => {
      expect(document.documentElement.getAttribute("data-p23-theme")).toBe("light");
    });
    await screen.findByTestId("kpi-total-revenue");

    expect(screen.queryByTestId("theme-toggle-btn")).toBeNull();
    expect(screen.getByTestId("executive-dashboard-workspace").className).toContain("se-workspace");
    expect(screen.getByTestId("executive-dashboard-workspace").className).toContain("exec-dashboard-canvas");
  });
});
