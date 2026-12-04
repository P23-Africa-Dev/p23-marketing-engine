import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import SalesEnginePage from "./page";

vi.mock("@/components/dashboard/outreach-dashboard", () => ({
  OutreachDashboard: () => <div>Live outreach dashboard</div>,
}));

describe("Sales Engine route", () => {
  it("opens the outreach workspace", () => {
    render(<SalesEnginePage />);
    expect(screen.getByText("Live outreach dashboard")).toBeTruthy();
  });
});
