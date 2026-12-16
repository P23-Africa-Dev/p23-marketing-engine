import { ExecutiveRightRail } from "@/components/dashboard/executive/widgets/executive-right-rail";
import { buildExecutiveDashboardData } from "@/lib/api/contracts/executive-dashboard";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

const base = buildExecutiveDashboardData({ range: "30d", revPeriod: "30D" });

function manyHotLeads(n: number) {
  const template = base.hotLeads.items[0];
  return {
    totalCount: n,
    items: Array.from({ length: n }, (_, i) => ({ ...template, id: `h-${i}`, company: `Company ${i}`, leadId: String(i) })),
  };
}

describe("ExecutiveRightRail hot leads", () => {
  it("keeps a long list inside a scroll box with a See all link", () => {
    render(<ExecutiveRightRail engines={base.businessEngines} hotLeads={manyHotLeads(40)} />);

    const box = screen.getByTestId("hot-leads-scroll");
    expect(box.className).toContain("overflow-y-auto");
    expect(box.className).toContain("min-h-0");
    expect(box.className).toMatch(/max-h-\[/);
    expect(box.querySelectorAll("a")).toHaveLength(40);

    const seeAll = screen.getByTestId("hot-leads-see-all");
    expect(seeAll.getAttribute("href")).toBe("/dashboard/hot-leads");
    expect(seeAll.textContent).toContain("See all 40 hot leads");
  });

  it("shows an empty note and no See all when there are none", () => {
    render(<ExecutiveRightRail engines={base.businessEngines} hotLeads={{ totalCount: 0, items: [] }} />);
    expect(screen.getByText("No hot leads right now.")).toBeTruthy();
    expect(screen.queryByTestId("hot-leads-see-all")).toBeNull();
  });
});
