import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import React from "react";
import { AnalyticsView } from "./analytics-view";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
  }),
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

describe("AnalyticsView (Website & Social Media Telemetry Hub)", () => {
  beforeEach(() => {
    mockPush.mockClear();
  });

  it("renders Website analytics by default with Website and Social media anchor buttons", () => {
    render(<AnalyticsView />);

    const websiteBtn = screen.getByTestId("toggle-website-channel");
    const socialBtn = screen.getByTestId("toggle-social-channel");

    expect(websiteBtn.textContent).toContain("Website");
    expect(socialBtn.textContent).toContain("Social media");
    expect(websiteBtn.classList.contains("is-active")).toBe(true);
    expect(socialBtn.classList.contains("is-active")).toBe(false);

    expect(
      screen.getByText("Website Traffic & Conversion Analytics")
    ).toBeDefined();
    expect(screen.getByTestId("kpi-channel-hero").textContent).toContain(
      "48,920"
    );
    expect(screen.getByTestId("kpi-channel-pipeline").textContent).toContain(
      "$264,500"
    );
    expect(screen.getByTestId("kpi-channel-efficiency").textContent).toContain(
      "2.89%"
    );
    expect(screen.getByTestId("channel-conversion-funnel").textContent).toContain(
      "Website Conversion Funnel"
    );
    expect(
      screen.getByTestId("analytics-tracked-assets-card").textContent
    ).toContain("Book Strategy Call CTA");
    expect(
      screen.getByTestId("channel-analytics-report-table").textContent
    ).toContain("/market-entry/west-africa");
  });

  it("switches cleanly to Social media analytics with platform KPIs, funnel, and campaign table", () => {
    render(<AnalyticsView />);

    fireEvent.click(screen.getByTestId("toggle-social-channel"));

    expect(
      screen.getByTestId("toggle-social-channel").classList.contains("is-active")
    ).toBe(true);
    expect(
      screen.getByText("Social Media Reach & Attribution Analytics")
    ).toBeDefined();
    expect(screen.getByTestId("kpi-channel-hero").textContent).toContain(
      "312,400"
    );
    expect(screen.getByTestId("kpi-channel-pipeline").textContent).toContain(
      "$158,400"
    );
    expect(screen.getByTestId("kpi-channel-efficiency").textContent).toContain(
      "5.84%"
    );
    expect(screen.getByTestId("chart-channel-mix").textContent).toContain(
      "Thought Leadership Carousels"
    );
    expect(screen.getByTestId("channel-conversion-funnel").textContent).toContain(
      "Social Discovery to Lead Funnel"
    );
    expect(
      screen.getByTestId("channel-analytics-report-table").textContent
    ).toContain("West Africa Market Entry Carousel");
  });

  it("updates live telemetry metrics on simulate pulse and triggers CSV export toast", () => {
    render(<AnalyticsView />);

    // Website live traffic pulse (+250 sessions)
    fireEvent.click(screen.getByTestId("analytics-simulate-pulse-btn"));
    expect(screen.getByTestId("kpi-channel-hero").textContent).toContain(
      "49,170"
    );

    // Export CSV report for Website
    fireEvent.click(screen.getByTestId("export-analytics-report-btn"));
    expect(screen.getByTestId("analytics-toast").textContent).toContain(
      "Exported p23-website-analytics-30d.csv"
    );

    // Switch to Social media and export CSV report
    fireEvent.click(screen.getByTestId("toggle-social-channel"));
    fireEvent.click(screen.getByTestId("export-analytics-report-btn"));
    expect(screen.getByTestId("analytics-toast").textContent).toContain(
      "Exported p23-social-media-analytics-30d.csv"
    );
  });

  it("filters the granular report table by engine (Website) and platform (Social media)", () => {
    render(<AnalyticsView />);

    // Website filter by engine
    const websiteSelect = screen.getByLabelText(
      "Filter website reports by engine"
    );
    fireEvent.change(websiteSelect, { target: { value: "Membership" } });
    const websiteTable = screen.getByTestId("channel-analytics-report-table");
    expect(websiteTable.textContent).toContain("/membership/apply");
    expect(websiteTable.textContent).not.toContain("/market-entry/west-africa");

    // Switch to Social media and filter by platform
    fireEvent.click(screen.getByTestId("toggle-social-channel"));
    const socialSelect = screen.getByLabelText(
      "Filter social reports by platform"
    );
    fireEvent.change(socialSelect, { target: { value: "LinkedIn" } });
    const socialTable = screen.getByTestId("channel-analytics-report-table");
    expect(socialTable.textContent).toContain("West Africa Market Entry Carousel");
    expect(socialTable.textContent).not.toContain("Lagos Founder Summit Reel Series");
  });

  it("only shows the social platform sub-nav banner when Social media is active and switches to strictly trackable platform telemetry", () => {
    render(<AnalyticsView />);

    // Hidden on Website by default
    expect(screen.queryByTestId("analytics-social-subnav")).toBeNull();

    // Revealed when switching to Social media
    fireEvent.click(screen.getByTestId("toggle-social-channel"));
    expect(screen.getByTestId("analytics-social-subnav")).toBeDefined();

    const overviewTab = screen.getByTestId("analytics-subnav-overview");
    expect(overviewTab.getAttribute("aria-selected")).toBe("true");

    // Switch to LinkedIn
    fireEvent.click(screen.getByTestId("analytics-subnav-linkedin"));
    expect(screen.getByTestId("platform-analytics-linkedin")).toBeDefined();
    expect(screen.getByText("LinkedIn Organization Analytics")).toBeDefined();
    expect(screen.getByTestId("platform-hero-kpi").textContent).toContain("124,800");
    expect(screen.getByTestId("platform-telemetry-table").textContent).toContain(
      "LinkedIn Post Performance Log"
    );

    // Switch to YouTube
    fireEvent.click(screen.getByTestId("analytics-subnav-youtube"));
    expect(screen.getByTestId("platform-analytics-youtube")).toBeDefined();
    expect(screen.getByText("YouTube Watch Time & Audience Analytics")).toBeDefined();
    expect(screen.getByTestId("platform-hero-kpi").textContent).toContain("2,480 hrs");

    // Switching back to Website hides the social sub-nav banner
    fireEvent.click(screen.getByTestId("toggle-website-channel"));
    expect(screen.queryByTestId("analytics-social-subnav")).toBeNull();
    expect(
      screen.getByText("Website Traffic & Conversion Analytics")
    ).toBeDefined();
  });
});
