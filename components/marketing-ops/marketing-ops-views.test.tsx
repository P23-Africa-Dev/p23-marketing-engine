import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import React from "react";
import { CampaignsView } from "@/components/campaigns/campaigns-view";
import { EmailAutomationView, waitText } from "@/components/email-automation/email-automation-view";
import { ReportsView } from "@/components/reports/reports-view";

const { mutate, mutation } = vi.hoisted(() => {
  const mutate = vi.fn();
  return { mutate, mutation: () => ({ mutate, isPending: false, error: null }) };
});

const CAMPAIGNS = vi.hoisted(() => ({
  meta: { range: "all", period: { start: "", end: "", label: "All time" }, attribution: "last", generatedAt: "2026-12-16T12:00:00Z" },
  totals: {
    campaigns: 1, live: 1, upcoming: 0, sessions: 120, leads: 12, qualified: 5, won: 2, revenueGbp: 18000,
    spendGbp: 4000, budgetGbp: 6000, costPerLeadGbp: 333.33, roas: 4.5, websiteLeads: 40, websiteLeadsWithCampaign: 12,
  },
  campaigns: [
    {
      id: 7, name: "Lagos Summit", utmCampaign: "lagos-summit", engine: null, engineLabel: null, channel: "events", status: "live",
      paused: false, startsOn: "2026-12-01", endsOn: null, owner: null, notes: null, budgetGbp: 6000, spendGbp: 4000,
      sessions: 120, leads: 12, qualified: 5, won: 2, revenueGbp: 18000, leadRate: 10, conversionRate: 16.7, costPerLeadGbp: 333.33,
      roas: 4.5, leadIds: [1, 2],
    },
  ],
  untracked: [{ utmCampaign: "black-friday", sessions: 30, leads: 1 }],
  definitions: { "campaign.roas": { what: "Return on ad spend.", how: "Revenue ÷ spend.", note: "" } },
}));

const SEQUENCES = vi.hoisted(() => ({
  sequences: [
    {
      id: 3, name: "Market entry nurture", automationType: "sequential_nurture", tone: null, engine: null, trigger: "lead_created",
      status: "active", stopOnReply: true, sender: { id: 1, name: "Ada", email: "ada@p23africa.com" }, stepsCount: 3,
      activatedAt: null, createdAt: null,
      stats: { enrolled: 10, active: 6, completed: 2, sent: 14, reached: 8, replied: 2, unsubscribed: 1, failed: 0, replyRate: 25 },
    },
  ],
  totals: { active: 1, inAutomation: 6, sent30d: 14, suppressed: 3 },
  options: { types: [], tones: [], triggers: ["manual", "lead_created", "lead_qualified"], variables: ["first_name", "company_name"] },
}));

const REPORTS = vi.hoisted(() => ({
  catalog: [
    { kind: "executive", label: "Executive growth report", description: "Revenue and leads.", ranges: ["7d", "30d", "90d", "1y"], options: {} },
    { kind: "campaigns", label: "Campaign performance", description: "Campaigns.", ranges: ["30d", "all"], options: { attribution: ["last", "first"] } },
  ],
  saved: [
    {
      id: 4, name: "Monday growth", kind: "executive", range: "7d", options: {}, schedule: "weekly", scheduleDay: 1, scheduleHour: 8,
      recipients: ["ada@p23africa.com"], owner: { id: 1, name: "Ada" }, nextRunAt: "2026-12-21T07:00:00Z", lastRunAt: null,
    },
  ],
  runs: [
    {
      id: 9, savedReportId: 4, name: "Monday growth", kind: "executive", range: "7d", trigger: "schedule", status: "ready",
      filename: "x.csv", bytes: 100, emailedTo: ["ada@p23africa.com", "bayo@p23africa.com"], error: null, by: "Ada", createdAt: "2026-12-14T07:00:00Z",
    },
  ],
  scheduleTimezone: "Africa/Lagos",
  historyDays: 90,
}));

vi.mock("@/hooks/use-marketing-ops", () => ({
  useCampaigns: () => ({ data: CAMPAIGNS, isLoading: false, isError: false, refetch: vi.fn() }),
  useCreateCampaign: mutation,
  useUpdateCampaign: mutation,
  useDeleteCampaign: mutation,
  useSequences: () => ({ data: SEQUENCES, isLoading: false, isError: false, refetch: vi.fn() }),
  useSequence: () => ({ data: undefined, isLoading: true }),
  useSuppressions: () => ({ data: { items: [], pagination: { page: 1, lastPage: 1, total: 0 } }, isLoading: false }),
  useCreateSequence: mutation,
  useUpdateSequence: mutation,
  useSetSequenceStatus: mutation,
  useDeleteSequence: mutation,
  useEnrollLeads: mutation,
  useRemoveEnrollment: mutation,
  useAddSuppression: mutation,
  useRemoveSuppression: mutation,
  useReports: () => ({ data: REPORTS, isLoading: false, isError: false, refetch: vi.fn() }),
  useGenerateReport: mutation,
  useSaveReport: mutation,
  useDeleteSavedReport: mutation,
  useRunSavedReport: mutation,
}));
vi.mock("@/hooks/use-team-members", () => ({
  useTeamMembers: () => ({ data: [{ id: 1, name: "Ada", email: "ada@p23africa.com", role: "admin" }] }),
}));
vi.mock("@/hooks/use-crm", () => ({ useLeads: () => ({ data: { leads: [] }, isFetching: false }) }));

beforeEach(() => mutate.mockReset());

describe("CampaignsView", () => {
  it("shows measured figures per campaign and offers to add tags seen in traffic", () => {
    render(<CampaignsView />);
    const row = screen.getByTestId("campaign-row-7");
    expect(within(row).getByText("Lagos Summit")).toBeTruthy();
    expect(within(row).getByText("4.5×")).toBeTruthy();
    expect(within(row).getByText("£18,000")).toBeTruthy();
    expect(screen.getByTestId("campaigns-kpi-roas").textContent).toContain("4.5×");

    fireEvent.click(within(screen.getByTestId("campaigns-untracked")).getByText("Add as campaign"));
    const form = screen.getByTestId("campaign-form");
    expect((within(form).getByPlaceholderText("lagos-summit-2027") as HTMLInputElement).value).toBe("black-friday");
  });
});

describe("EmailAutomationView", () => {
  it("lists sequences with their real results and opens the editor with a first draft", () => {
    render(<EmailAutomationView />);
    const row = screen.getByTestId("sequence-row-3");
    expect(within(row).getByText("Every new CRM lead")).toBeTruthy();
    expect(within(row).getByText("25%")).toBeTruthy();

    fireEvent.click(screen.getByTestId("email-automation-new"));
    const editor = screen.getByTestId("sequence-editor");
    expect(within(editor).getAllByLabelText(/Subject of email/)).toHaveLength(3);
    fireEvent.change(within(editor).getByPlaceholderText("Market entry follow-up"), { target: { value: "Test" } });
    fireEvent.click(within(editor).getByText("Save"));
    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Test", trigger: "manual", sender_user_id: null, steps: expect.any(Array) }),
      expect.anything(),
    );
  });

  it("describes waits in plain words", () => {
    expect(waitText(0)).toBe("straight away");
    expect(waitText(72)).toBe("3 days");
    expect(waitText(5)).toBe("5 hours");
  });
});

describe("ReportsView", () => {
  it("shows the catalogue, schedules and history", () => {
    render(<ReportsView />);
    expect(screen.getByTestId("report-kind-executive")).toBeTruthy();
    expect(within(screen.getByTestId("saved-report-4")).getByText(/Every Monday at 08:00/)).toBeTruthy();
    expect(within(screen.getByTestId("reports-history")).getByText("Emailed to 2 people")).toBeTruthy();

    fireEvent.click(within(screen.getByTestId("report-kind-executive")).getByText("Download"));
    expect(mutate).toHaveBeenCalledWith({ kind: "executive", range: "30d" }, expect.anything());
  });
});
