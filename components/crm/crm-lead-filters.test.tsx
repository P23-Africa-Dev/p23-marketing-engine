import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CrmUrlFilters } from "@/hooks/use-crm-url-filters";
import { CrmLeadFilters, countActiveFilters, toLeadFilterParams } from "./crm-lead-filters";

const base: CrmUrlFilters = {
  search: "",
  stage: "all",
  source: "all",
  ownerId: "all",
  engine: "all",
  priority: "all",
  hot: false,
  added: "all",
  sortBy: "recent",
  page: 1,
  leadId: null,
};

describe("toLeadFilterParams", () => {
  afterEach(() => vi.useRealTimers());

  it("sends nothing for 'all' so the server returns every lead", () => {
    expect(toLeadFilterParams(base, 1)).toEqual({
      company_id: 1,
      search: undefined,
      source: undefined,
      assigned_to_user_id: undefined,
      engine: undefined,
      priority: undefined,
      hot: undefined,
      acquired_from: undefined,
    });
  });

  it("maps every chosen filter, including unassigned and the arrival window", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 16, 12));

    expect(
      toLeadFilterParams(
        { ...base, source: "event", ownerId: "none", engine: "membership", priority: "high", hot: true, added: "30d" },
        1,
      ),
    ).toMatchObject({
      source: "event",
      assigned_to_user_id: "none",
      engine: "membership",
      priority: "high",
      hot: true,
      acquired_from: "2026-11-17",
    });
  });

  it("counts active filters for the badge", () => {
    expect(countActiveFilters(base)).toBe(0);
    expect(countActiveFilters({ ...base, source: "website", hot: true })).toBe(2);
  });
});

describe("CrmLeadFilters", () => {
  it("lists every team member with their role, plus Unassigned", () => {
    render(
      <CrmLeadFilters
        filters={base}
        assignees={[
          { id: 1, name: "Ada", email: "ada@p23.test", role: "owner" },
          { id: 2, name: "Sam", email: "sam@p23.test", role: "agent" },
        ]}
        onChange={vi.fn()}
        onClear={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByText("All team members"));
    expect(screen.getByText("Unassigned")).toBeTruthy();
    expect(screen.getByText("Ada · Admin")).toBeTruthy();
    expect(screen.getByText("Sam · Staff")).toBeTruthy();
  });

  it("toggles Hot only and clears", () => {
    const onChange = vi.fn();
    const onClear = vi.fn();
    render(<CrmLeadFilters filters={base} assignees={[]} onChange={onChange} onClear={onClear} />);

    fireEvent.click(screen.getByRole("button", { name: /Hot only/ }));
    expect(onChange).toHaveBeenCalledWith({ hot: "1" });
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(onClear).toHaveBeenCalled();
  });
});
