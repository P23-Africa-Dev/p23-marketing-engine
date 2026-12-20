import { MANUAL_LEAD_SOURCES, leadChannelLabel, leadSourceLabel } from "@/lib/crm/sources";
import { describe, expect, it } from "vitest";
import {
  CRM_LEAD_STAGES,
  
  normalizeLeadSource,
  normalizeLeadStage,
} from "./stages";
import { queryKeys } from "@/lib/query-keys";

describe("CRM MVP canonical stages & sources", () => {
  it("defines exactly 6 fixed MVP stages", () => {
    expect(CRM_LEAD_STAGES.map((s) => s.id)).toEqual([
      "new",
      "contacted",
      "qualified",
      "proposal_sent",
      "converted",
      "lost",
    ]);
  });

  it("normalizes legacy backend stage slugs cleanly", () => {
    expect(normalizeLeadStage("newly_lead")).toBe("new");
    expect(normalizeLeadStage("engaged")).toBe("proposal_sent");
    expect(normalizeLeadStage("won")).toBe("converted");
    expect(normalizeLeadStage("closed_lost")).toBe("lost");
    expect(normalizeLeadStage(null)).toBe("new");
  });

  it("normalizes sources and formats labels", () => {
    // The backend sends origin/origin_label; the label falls back to the shared list.
    expect(leadSourceLabel({ origin: "noel54", origin_label: "NOEL54 / BRN application" })).toBe("NOEL54 / BRN application");
    expect(leadSourceLabel({ origin: "website_contact" })).toBe("Website · Contact form");
    expect(leadSourceLabel({ origin: null })).toBe("Added manually");
    expect(normalizeLeadSource("referral")).toBe("referral");
    expect(normalizeLeadSource("Trade Event")).toBe("manual");
    expect(leadChannelLabel(null)).toBe("Not recorded");
    expect(leadChannelLabel("linkedin")).toBe("LinkedIn");
    // Only these can be picked by hand; website, BRN, event... sources are recorded automatically.
    expect(MANUAL_LEAD_SOURCES.map((s) => s.key)).toEqual(["website_other", "referral", "cold_outreach", "manual"]);
  });
});

describe("Unified CRM query keys", () => {
  it("builds stable keys for timeline, automation, and analytics", () => {
    expect(queryKeys.crm.timeline(42)).toEqual(["crm", "timeline", "42"]);
    expect(queryKeys.crm.automation.dashboard()).toEqual(["crm", "automation", "dashboard"]);
    expect(queryKeys.crm.analytics({ preset: "30d" })).toEqual([
      "crm",
      "analytics",
      { preset: "30d" },
    ]);
  });
});
