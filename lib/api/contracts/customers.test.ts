import { describe, expect, it } from "vitest";
import {
  avatarColors,
  formatDeltaPercent,
  initialsOf,
  relativeTime,
  toCustomerRecord,
  type ApiCustomer,
} from "./customers";

const NOW = new Date("2026-12-10T12:00:00Z");

function apiCustomer(overrides: Partial<ApiCustomer> = {}): ApiCustomer {
  return {
    id: 7,
    name: "TechGlobal Ltd",
    industry: "Fintech",
    city: "Lagos",
    country: "Nigeria",
    website: "https://techglobal.ng",
    domain: "techglobal.ng",
    email: null,
    phone: null,
    primary_engine: "b2b_market_entry",
    engines: ["b2b_market_entry", "membership"],
    lifetime_value_usd: 48600,
    ltv_90d_usd: 12400,
    health_score: 92,
    status: "renewal_due",
    status_label: "Renewal due",
    pinned_status: null,
    pinned_status_reason: null,
    owner: { id: 3, name: "Adeze Okafor", email: "adeze@p23.africa", avatar_url: null },
    customer_since: "2025-03-04T00:00:00Z",
    last_activity_at: "2026-12-10T10:00:00Z",
    deals_won: 6,
    open_opps: 2,
    next_renewal_at: "2027-01-05T00:00:00Z",
    source_crm_lead_id: 12,
    created_at: null,
    updated_at: null,
    ...overrides,
  };
}

describe("customers contract helpers", () => {
  it("maps an API customer to the view model", () => {
    const record = toCustomerRecord(
      apiCustomer({
        contacts: [{ id: 1, name: "Folake Adeyemi", email: "f@techglobal.ng", phone: null, role: "CFO", is_primary: true, email_opt_out: false, source: "crm" }],
        email_lead_id: 44,
      }),
      [{ id: "customer-1", kind: "customer", type: "renewal", title: "Membership renewed", subtitle: null, happened_at: "2026-12-03T12:00:00Z", actor: "Adeze Okafor", source: "manual", meta: null }],
      NOW,
    );

    expect(record.initials).toBe("TL");
    expect(record.primaryEngine).toBe("B2B Market Entry");
    expect(record.engines).toEqual(["B2B Market Entry", "Membership"]);
    expect(record.lifetimeValueFormatted).toBe("$48,600");
    expect(record.ltvDelta90dFormatted).toBe("+$12,400 in the last 90 days");
    expect(record.status).toBe("Renewal due");
    expect(record.owner.initials).toBe("AO");
    expect(record.lastActivity).toBe("2h ago");
    expect(record.sinceLabel).toBe("Mar 2025");
    expect(record.contacts[0].role).toBe("CFO · Primary");
    expect(record.timeline[0]).toMatchObject({ title: "Membership renewed", subtitle: "Logged by Adeze Okafor", relativeTime: "1w" });
    expect(record.emailLeadId).toBe(44);
  });

  it("handles customers with no owner, engine or recent revenue", () => {
    const record = toCustomerRecord(apiCustomer({ owner: null, primary_engine: null, engines: [], ltv_90d_usd: 0, last_activity_at: null }), [], NOW);
    expect(record.owner.name).toBe("Unassigned");
    expect(record.primaryEngine).toBeNull();
    expect(record.ltvDelta90dFormatted).toBe("No new revenue in the last 90 days");
    expect(record.lastActivity).toBe("No activity");
  });

  it("formats relative times and deltas", () => {
    expect(relativeTime("2026-12-10T11:59:40Z", false, NOW)).toBe("Just now");
    expect(relativeTime("2026-12-07T12:00:00Z", true, NOW)).toBe("3d");
    expect(formatDeltaPercent(9.6)).toEqual({ arrow: "↑", text: "9.6%" });
    expect(formatDeltaPercent(-2)).toEqual({ arrow: "↓", text: "2%" });
    expect(formatDeltaPercent(null)).toEqual({ arrow: "", text: "—" });
  });

  it("derives stable initials and avatar colours", () => {
    expect(initialsOf("Kora")).toBe("KO");
    expect(avatarColors(7)).toEqual(avatarColors(7));
  });
});
