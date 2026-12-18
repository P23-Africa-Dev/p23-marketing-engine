import { MANUAL_LEAD_SOURCES, leadChannelLabel, leadSourceLabel } from "@/lib/crm/sources";
import { describe, expect, it } from "vitest";
import {
  CRM_LEAD_STAGES,
  
  normalizeLeadSource,
  normalizeLeadStage,
} from "./stages";
import { runClientImportPreflight } from "./import-preflight";
import { queryKeys } from "@/lib/query-keys";
import {
  dummyCheckLeadDuplicate,
  dummyCompleteReminder,
  dummyCreateLeadActivityEvent,
  dummyGetAutomationDashboard,
  dummyStartLeadRecovery,
  resetCrmDummyStore,
} from "./dummy-store";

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

describe("CRM bulk import client pre-flight", () => {
  it("flags invalid emails, missing names, and intra-file duplicates", () => {
    const summary = runClientImportPreflight([
      { name: "Adaeze", email: "ada@acme.com", phone: "+2348012345678" },
      { name: "", email: "not-an-email", phone: "123" },
      { name: "Adaeze Dup", email: "ADA@ACME.COM", phone: "+2348099999999" },
    ]);

    expect(summary.totalRows).toBe(3);
    expect(summary.invalidRowCount).toBe(1);
    expect(summary.intraFileDuplicateCount).toBe(1);
    expect(summary.sampleIssues.length).toBeGreaterThan(0);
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

describe("CRM MVP dummy fallback store", () => {
  it("supports end-to-end mutations and clean reset", () => {
    resetCrmDummyStore();

    // Duplicate check matches seeded hot lead
    const dup = dummyCheckLeadDuplicate({ email: "adaeze@lagosfintech.io" });
    expect(dup.exists).toBe(true);
    expect(dup.match_field).toBe("email");

    // Scheduling a follow-up clears inactive lead & adds reminder
    const before = dummyGetAutomationDashboard();
    const inactiveId = before.inactive_leads[0].lead_id;
    dummyCreateLeadActivityEvent(inactiveId, {
      type: "follow_up",
      summary: "Re-engagement call",
      due_at: new Date(Date.now() + 3600_000).toISOString(),
    });
    const afterActivity = dummyGetAutomationDashboard();
    expect(afterActivity.inactive_leads.some((l) => l.lead_id === inactiveId)).toBe(false);
    expect(afterActivity.reminders.length).toBe(before.reminders.length + 1);

    // Completing reminder & starting recovery mutate dashboard state
    const firstRem = afterActivity.reminders[0];
    dummyCompleteReminder(firstRem.id);
    const eligibleRecovery = afterActivity.recovery_queue.find(
      (r) => r.recovery_status === "eligible",
    )!;
    dummyStartLeadRecovery(eligibleRecovery.lead_id);

    const afterActions = dummyGetAutomationDashboard();
    expect(afterActions.reminders.some((r) => r.id === firstRem.id)).toBe(false);
    expect(
      afterActions.recovery_queue.find((r) => r.lead_id === eligibleRecovery.lead_id)
        ?.recovery_status,
    ).toBe("in_progress");

    // Reset restores clean seed state
    resetCrmDummyStore();
    const resetDash = dummyGetAutomationDashboard();
    expect(resetDash.reminders.length).toBe(before.reminders.length);
  });
});
