import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import React from "react";
import type { CrmAnalyticsResponse } from "@/lib/api/contracts/crm-analytics";
import { CrmAnalyticsView } from "./crm-analytics-view";

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), search: "source=website" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
  usePathname: () => "/crm/analytics",
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock("recharts", async (importOriginal) => {
  const original = await importOriginal<typeof import("recharts")>();
  return {
    ...original,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div style={{ width: 400, height: 300 }}>{children}</div>
    ),
  };
});
vi.mock("@/store/auth", () => ({ useAuthStore: (pick: (s: unknown) => unknown) => pick({ user: null }) }));
vi.mock("@/hooks/use-crm", () => ({ useCrmAssignees: () => ({ data: [{ id: 7, name: "Rep Seven" }] }) }));
vi.mock("@/hooks/use-crm-permissions", () => ({
  useCrmPermissions: () => ({ canViewAllRepsAnalytics: true, currentUserId: 1, currentUserName: "Admin" }),
}));

const def = (what: string) => ({ what, how: `How ${what} is counted.`, note: "" });
const data: CrmAnalyticsResponse = {
  kpis: [
    { key: "total", label: "Total Leads", count: 6, delta_pct: 0, stage: null },
    { key: "new", label: "New Leads", count: 1, delta_pct: 0, stage: "new" },
    { key: "converted", label: "Converted", count: 1, delta_pct: 0, stage: null },
  ],
  funnel: [{ stage: "new", label: "New", count: 5, conversion_pct: 100, color: "#000" }],
  pipeline_distribution: [{ stage: "qualified", label: "Qualified", count: 2, color: "#111" }],
  source_breakdown: [{ source: "website", label: "Website", volume: 6, converted: 1, conversion_rate_pct: 16.7 }],
  automation_roi: {
    reminders_generated: 3, reminders_completed: 1, reminders_pending: 1, reminders_overdue: 1,
    completion_rate_pct: 33, hot_leads_identified: 2, inactive_alerts_triggered: 1, lost_leads_recovered: 0,
  },
  rep_leaderboard: [
    { rep_id: 7, rep_name: "Rep Seven", assigned_leads: 4, completed_follow_ups: 1, overdue_tasks: 0, conversions: 1, conversion_rate_pct: 25, lost_leads: 1 },
  ],
  range: { from: "2026-11-20", to: "2026-12-20" },
  definitions: {
    "crmAnalytics.kpi.total": def("Total leads"),
    "crmAnalytics.funnel": def("The funnel"),
    "crmAnalytics.automation.inactive": def("Open leads untouched for 7 days"),
    "crmAnalytics.reps": def("Rep performance"),
  },
};
vi.mock("@/hooks/use-crm-analytics", () => ({
  useCrmAnalyticsDashboard: () => ({ data, isLoading: false, isError: false, refetch: vi.fn() }),
}));

const leadsUrl = (extra: string) =>
  `/crm/leads?pipeline=all&from=2026-11-20&to=2026-12-20&source=website${extra}`;

describe("CrmAnalyticsView (explained, click-through figures)", () => {
  beforeEach(() => {
    nav.push.mockClear();
    nav.search = "source=website";
  });

  it("explains figures with the backend's definitions", () => {
    render(<CrmAnalyticsView />);
    expect(screen.getByTestId("info-hint-crmAnalytics.kpi.total")).toBeDefined();
    expect(screen.getByTestId("info-hint-crmAnalytics.funnel")).toBeDefined();
    expect(screen.getByTestId("info-hint-crmAnalytics.automation.inactive")).toBeDefined();
    expect(screen.getByTestId("info-hint-crmAnalytics.reps")).toBeDefined();
    // No hint without a definition, and no hard-coded "7+ days" (the setting may differ).
    expect(screen.queryByTestId("info-hint-crmAnalytics.kpi.new")).toBeNull();
    expect(document.body.textContent).not.toContain("7+ days untouched");
  });

  it("opens the same leads in the CRM, carrying the period and the page's filters", () => {
    render(<CrmAnalyticsView />);
    expect(screen.getByTestId("crm-kpi-total").getAttribute("href")).toBe(leadsUrl(""));
    expect(screen.getByTestId("crm-kpi-new").getAttribute("href")).toBe(leadsUrl("&stage=new"));
    // Several stages (or none) behind a card: nothing to open.
    expect(screen.getByTestId("crm-kpi-converted").getAttribute("href")).toBeNull();
    expect(screen.getByTestId("crm-stage-qualified").getAttribute("href")).toBe(leadsUrl("&stage=qualified"));

    fireEvent.click(screen.getByTestId("crm-rep-7"));
    expect(nav.push).toHaveBeenCalledWith(leadsUrl("&ownerId=7"));
  });
});
