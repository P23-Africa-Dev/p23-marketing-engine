import { describe, expect, it } from "vitest";

import { resolveWebNotificationUrl } from "./notification-panel";

describe("resolveWebNotificationUrl", () => {
  it("opens same-site app paths as given", () => {
    expect(resolveWebNotificationUrl({ action_url: "/crm/leads?leadId=12" })).toBe("/crm/leads?leadId=12");
    expect(resolveWebNotificationUrl({ action_url: "/settings/whatsapp" })).toBe("/settings/whatsapp");
  });

  it("never follows links that leave the app", () => {
    expect(resolveWebNotificationUrl({ action_url: "https://evil.example" })).toBeNull();
    expect(resolveWebNotificationUrl({ action_url: "//evil.example" })).toBeNull();
    expect(resolveWebNotificationUrl({ action_url: "/\\evil.example" })).toBeNull();
    expect(resolveWebNotificationUrl({ action_url: "javascript:alert(1)" })).toBeNull();
  });

  it("returns null when there is nowhere to go", () => {
    expect(resolveWebNotificationUrl({ action_url: null })).toBeNull();
    expect(resolveWebNotificationUrl({ action_url: "" })).toBeNull();
  });
});
