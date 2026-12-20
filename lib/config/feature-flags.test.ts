import { describe, expect, it } from "vitest";
import { FEATURE_FLAGS, featureFlagForPath, isPathDisabled } from "./feature-flags";

describe("feature flags on routes", () => {
  it("maps a module's pages, and only its pages, to its flag", () => {
    expect(featureFlagForPath("/campaigns")).toBe("campaigns");
    expect(featureFlagForPath("/email-automation")).toBe("campaigns");
    expect(featureFlagForPath("/reports/scheduled")).toBe("reports");
    expect(featureFlagForPath("/crm/leads/12")).toBe("crm");
    expect(featureFlagForPath("/crmx")).toBeNull();
    expect(featureFlagForPath("/settings")).toBeNull();
  });

  it("closes a disabled module's URLs and leaves enabled ones open", () => {
    expect(isPathDisabled("/campaigns")).toBe(!FEATURE_FLAGS.campaigns);
    expect(isPathDisabled("/reports")).toBe(!FEATURE_FLAGS.reports);
    expect(isPathDisabled("/dashboard")).toBe(!FEATURE_FLAGS.dashboard);
    expect(isPathDisabled("/settings")).toBe(false);
  });
});
