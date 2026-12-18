import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import React from "react";
import { CustomersView } from "./customers-view";

const mockCreateCustomer = vi.fn();
const mockCreateDeal = vi.fn();
const mockLogActivity = vi.fn();
const mockRenew = vi.fn();

const MOCK_API_CUSTOMERS = [
  {
    id: 1,
    name: "TechGlobal Ltd",
    industry: "Fintech",
    city: "Lagos",
    country: "Nigeria",
    primary_engine: "b2b_market_entry" as const,
    engines: ["b2b_market_entry" as const, "membership" as const],
    lifetime_value_gbp: 48600,
    ltv_delta_90d_gbp: 12400,
    health_score: 92,
    health_breakdown: null,
    status: "active" as const,
    pinned_reason: null,
    owner: { id: 10, name: "Adeze Okafor", email: "adeze@p23africa.com" },
    deals_won: 6,
    open_opps: 2,
    last_activity_at: new Date().toISOString(),
    since: "2025-03-01",
    next_renewal_at: null,
    email_lead_id: 101,
    engagements: [],
    contacts: [
      {
        id: 11,
        name: "Folake Adeyemi",
        role: "CFO",
        email: "f.adeyemi@techglobal.ng",
        is_primary: true,
        email_opt_out: false,
      },
    ],
  },
  {
    id: 2,
    name: "Kora Systems",
    industry: "SaaS",
    city: "Nairobi",
    country: "Kenya",
    primary_engine: "membership" as const,
    engines: ["membership" as const],
    lifetime_value_gbp: 31200,
    ltv_delta_90d_gbp: 8200,
    health_score: 41,
    health_breakdown: null,
    status: "at_risk" as const,
    pinned_reason: null,
    owner: { id: 11, name: "Tunde Bello", email: "tunde@p23africa.com" },
    deals_won: 4,
    open_opps: 1,
    last_activity_at: new Date().toISOString(),
    since: "2025-01-15",
    next_renewal_at: null,
    email_lead_id: null,
    engagements: [],
    contacts: [],
  },
];

// Every ⓘ on the page (texts come from backend CustomerMetricDefinitions).
const HINT_KEYS = vi.hoisted(() => [
  "customers.total", "customers.engines", "customers.active",
  "customers.atRisk", "customers.renewalDue", "customers.col.ltv", "customers.col.health", "customers.col.status",
  "customers.col.lastActivity", "customers.accountLtv", "customers.dealsWon", "customers.openOpps", "customers.health",
  "customers.activeEngines", "customers.timeline", "customers.contacts",
]);

vi.mock("@/hooks/use-customers", () => ({
  useCustomers: (filters: { status?: string }) => {
    const items = filters.status
      ? MOCK_API_CUSTOMERS.filter((c) => c.status === filters.status)
      : MOCK_API_CUSTOMERS;
    return {
      data: {
        items,
        pagination: {
          current_page: 1,
          last_page: 1,
          per_page: 10,
          total: items.length,
          from: items.length > 0 ? 1 : 0,
          to: items.length,
        },
        facets: {
          engines: {
            all: 2,
            b2b_market_entry: 1,
            membership: 1,
            paid_programmes: 0,
          },
          statuses: {
            active: 1,
            at_risk: 1,
            renewal_due: 0,
            onboarding: 0,
            churned: 0,
          },
          countries: ["Kenya", "Nigeria"],
        },
      },
      isLoading: false,
      isError: false,
      error: null,
    };
  },
  useCustomersOverview: () => ({
    data: {
      definitions: Object.fromEntries(
        HINT_KEYS.map((k) => [k, { what: `What ${k} is.`, how: `How ${k} is counted.`, note: "" }]),
      ),
      total_customers: { value: 2, new_this_period: 1, delta_percent: 9.6 },
      active_accounts: { value: 1, share_percent: 50, delta_percent: 6.1 },
      avg_lifetime_value: { value_gbp: 39900, delta_percent: 4.3 },
      churn_rate: { value_percent: 2.4, delta_points: -0.8 },
      engine_counts: {
        all: 2,
        b2b_market_entry: 1,
        membership: 1,
        paid_programmes: 0,
      },
    },
  }),
  useCustomerOwners: () => ({
    data: [{ id: 10, name: "Adeze Okafor", email: "adeze@p23africa.com" }],
  }),
  useCustomer: (id: number | null) => ({
    data: MOCK_API_CUSTOMERS.find((c) => c.id === id) ?? null,
  }),
  useCustomerTimeline: () => ({
    data: { items: [] },
    isLoading: false,
  }),
  useCreateCustomer: () => ({
    mutate: mockCreateCustomer,
    isPending: false,
  }),
  useCreateCustomerDeal: () => ({
    mutate: mockCreateDeal,
    isPending: false,
  }),
  useLogCustomerActivity: () => ({
    mutate: mockLogActivity,
    isPending: false,
  }),
  useRenewCustomerEngagement: () => ({
    mutate: mockRenew,
    isPending: false,
  }),
}));

describe("CustomersView (Split-Canvas Master-Detail Account Hub)", () => {
  beforeEach(() => {
    mockCreateCustomer.mockClear();
    mockCreateDeal.mockClear();
    mockLogActivity.mockClear();
    mockRenew.mockClear();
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

  it("renders API-backed overview KPIs without phantom filter counts and displays the inspector", () => {
    render(<CustomersView />);

    expect(screen.getByRole("heading", { name: "Customers" })).toBeDefined();
    expect(screen.getByTestId("customers-view").className).toContain(
      "exec-dashboard-canvas"
    );
    expect(screen.getByTestId("kpi-total-customers").textContent).toContain("2");
    expect(screen.getByTestId("kpi-active-accounts")).toBeDefined();
    expect(screen.queryByTestId("kpi-avg-ltv")).toBeNull();
    expect(screen.queryByTestId("kpi-churn-rate")).toBeNull();
    expect(screen.queryByTestId("active-filter-badge")).toBeNull();
    expect(
      screen.getByTestId("inspector-customer-name").textContent
    ).toContain("TechGlobal Ltd");
  });

  it("keeps row selection independent from bulk checkboxes and updates the inspector", () => {
    render(<CustomersView />);

    fireEvent.click(screen.getByTestId("customer-row-2"));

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
    expect(tableText).toContain("Kora Systems");
    expect(tableText).not.toContain("TechGlobal Ltd");
  });

  it("opens the portaled Add Customer modal and submits to the native Customers mutation", () => {
    render(<CustomersView />);

    fireEvent.click(screen.getByTestId("customers-add-btn"));
    expect(screen.getByTestId("add-customer-modal")).toBeDefined();

    fireEvent.change(screen.getByPlaceholderText("e.g. Zenith Logistics"), {
      target: { value: "Sahara Cloud Ltd" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Customer" }));

    expect(mockCreateCustomer).toHaveBeenCalledTimes(1);
    expect(mockCreateCustomer.mock.calls[0][0]).toMatchObject({
      name: "Sahara Cloud Ltd",
      engine: "b2b_market_entry",
    });
  });
  it("puts an ⓘ hint on every figure, explaining it on hover", () => {
    render(<CustomersView />);
    for (const key of HINT_KEYS) {
      const icon = screen.getByTestId(`info-hint-${key}`);
      fireEvent.mouseEnter(icon);
      expect(screen.getByTestId(`info-hint-tip-${key}`).textContent).toContain(`How ${key} is counted.`);
      fireEvent.mouseLeave(icon);
    }
  });
});
