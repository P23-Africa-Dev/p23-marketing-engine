import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import React from "react";
import { CustomersView } from "./customers-view";

describe("CustomersView (Split-Canvas Master-Detail Account Hub)", () => {
  beforeEach(() => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
  });

  it("renders live portfolio metrics without phantom filter counts and displays the inspector", () => {
    render(<CustomersView />);

    expect(screen.getByRole("heading", { name: "Customers" })).toBeDefined();
    expect(screen.getByTestId("customers-view").className).toContain(
      "exec-dashboard-canvas"
    );
    expect(screen.getByTestId("kpi-total-customers").textContent).toContain(
      "across 10 accounts"
    );
    expect(screen.queryByTestId("active-filter-badge")).toBeNull();
    expect(
      screen.getByTestId("inspector-customer-name").textContent
    ).toContain("TechGlobal Ltd");
  });

  it("keeps row selection independent from bulk checkboxes and updates the inspector", () => {
    render(<CustomersView />);

    const koraRow = screen.getByTestId("customer-row-cust-kora");
    fireEvent.click(koraRow);

    expect(
      screen.getByTestId("inspector-customer-name").textContent
    ).toContain("Kora Systems");

    const koraCheckbox = screen.getByLabelText("Select Kora Systems");
    expect(koraCheckbox.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(koraCheckbox);
    expect(koraCheckbox.getAttribute("aria-pressed")).toBe("true");
  });

  it("filters accounts via quick-filter chips and shows accurate active filter count", () => {
    render(<CustomersView />);

    fireEvent.click(screen.getByTestId("quick-filter-at-risk"));
    expect(screen.getByTestId("active-filter-badge").textContent).toBe("1");

    const tableText = screen.getByTestId("customers-table-card").textContent ?? "";
    expect(tableText).toContain("At risk");
    expect(tableText).not.toContain("TechGlobal Ltd");
  });

  it("supports inline status updates and adding a new customer via portaled modal", () => {
    render(<CustomersView />);

    const statusSelect = screen.getByTestId("inspector-status-select");
    fireEvent.change(statusSelect, { target: { value: "Renewal due" } });
    expect(screen.getByTestId("customers-toast").textContent).toContain(
      "Updated account status to Renewal due"
    );

    fireEvent.click(screen.getByTestId("customers-add-btn"));
    expect(screen.getByTestId("add-customer-modal")).toBeDefined();

    fireEvent.change(screen.getByPlaceholderText("e.g. Zenith Logistics"), {
      target: { value: "Sahara Cloud Ltd" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Customer" }));

    expect(screen.getByTestId("kpi-total-customers").textContent).toContain(
      "across 11 accounts"
    );
    expect(
      screen.getByTestId("inspector-customer-name").textContent
    ).toContain("Sahara Cloud Ltd");
  });
});
