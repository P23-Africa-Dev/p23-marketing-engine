import { describe, expect, it } from "vitest";
import {
  CRM_LEAD_STAGES,
  getSourceLabel,
  normalizeLeadSource,
  normalizeLeadStage,
} from "./stages";
import { runClientImportPreflight } from "./import-preflight";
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
    expect(normalizeLeadSource("website_form")).toBe("website");
    expect(normalizeLeadSource("social_listening")).toBe("social_media");
    expect(normalizeLeadSource("import")).toBe("bulk_import");
    expect(getSourceLabel("referral")).toBe("Referral");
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
