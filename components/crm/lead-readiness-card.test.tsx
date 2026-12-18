import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LeadReadinessCard } from "@/components/crm/lead-readiness-card";

describe("LeadReadinessCard", () => {
  it("shows the score, tier and biggest risk from the lead's meta", () => {
    render(
      <LeadReadinessCard
        meta={{
          readiness_assessment: {
            legacy_id: 19,
            total_score: 28,
            max_score: 42,
            percentage: 67,
            tier_id: "tier3",
            tier_name: "Almost Market-Ready",
            biggest_risk_category: "Competitive position (3/6)",
            cat5_na: false,
          },
        }}
      />,
    );

    expect(screen.getByText("28/42 (67%)")).toBeTruthy();
    expect(screen.getByText("Almost Market-Ready")).toBeTruthy();
    expect(screen.getByText("Competitive position (3/6)")).toBeTruthy();
    expect(screen.queryByText("Category 5 not applicable")).toBeNull();
  });

  it("notes a score out of 36 when category 5 was not applicable", () => {
    render(
      <LeadReadinessCard
        meta={{ readiness_assessment: { total_score: 30, max_score: 36, percentage: 83, tier_id: "tier4", tier_name: "Ready to Execute", cat5_na: true } }}
      />,
    );

    expect(screen.getByText("30/36 (83%)")).toBeTruthy();
    expect(screen.getByText("Category 5 not applicable")).toBeTruthy();
  });

  it("renders nothing for leads that never took the assessment", () => {
    const { container } = render(<LeadReadinessCard meta={{ interests: ["Market Entry"] }} />);
    expect(container.innerHTML).toBe("");
  });
});
