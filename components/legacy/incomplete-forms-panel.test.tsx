import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import React from "react";
import type { IncompleteFormRow } from "@/lib/api/legacy";
import { FinishedIncompleteTabs, IncompleteFormsPanel } from "./incomplete-forms-panel";

const rows: IncompleteFormRow[] = [
  {
    id: 1, name: "Ama Mensah", email: "ama@kente.co", phone: "+233 20 111 2222", company: "Kente Co", status: "in_progress",
    reachedStep: 4, totalSteps: 8, lastActivityAt: "2026-12-17T09:00:00Z", startedAt: "2026-12-17T08:50:00Z",
    followedUpAt: null, lead: { id: 77, name: "Ama Mensah" }, questionsAnswered: 6,
  },
  {
    id: 2, name: null, email: null, phone: null, company: null, status: "in_progress", reachedStep: 1, totalSteps: 8,
    lastActivityAt: "2026-12-18T11:50:00Z", startedAt: "2026-12-18T11:45:00Z", followedUpAt: null, lead: null,
  },
];

vi.mock("@/hooks/use-legacy", () => ({
  useIncompleteForms: () => ({
    data: { data: rows, meta: { current_page: 1, last_page: 1, per_page: 20, total: 2 } },
    isLoading: false, isError: false, isFetching: false, refetch: vi.fn(),
  }),
  useIncompleteStats: () => ({
    data: { in_progress: 2, with_email: 1, this_week: 2, became_leads: 1, abandon_hours: 24 }, isLoading: false,
  }),
  useIncompleteForm: () => ({ data: undefined, isLoading: false, isError: false }),
}));

describe("IncompleteFormsPanel", () => {
  it("lists unfinished forms with progress, status and the lead link", () => {
    render(<IncompleteFormsPanel form="assessments" />);
    expect(screen.getByText("Ama Mensah")).toBeTruthy();
    expect(screen.getByText("Step 4 of 8")).toBeTruthy();
    expect(screen.getByText("Lead created")).toBeTruthy();
    expect(screen.getByText("No email yet", { selector: "span" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open lead" }).getAttribute("href")).toBe("/crm/leads/77");
    expect(screen.getAllByText("24h").length).toBeGreaterThan(0);
  });

  it("switches between finished and incomplete", () => {
    const onChange = vi.fn();
    render(<FinishedIncompleteTabs value="finished" onChange={onChange} />);
    expect(screen.getByRole("tab", { name: "Finished" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("tab", { name: "Incomplete" }));
    expect(onChange).toHaveBeenCalledWith("incomplete");
  });
});
