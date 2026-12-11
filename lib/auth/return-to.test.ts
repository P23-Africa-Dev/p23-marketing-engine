import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_APP_PATH, RETURN_TO_COOKIE, loginUrlWithReturn, rememberLocation, resolvePostLoginPath, safeReturnPath } from "./return-to";

function clearCookie() {
  document.cookie = `${RETURN_TO_COOKIE}=; Path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
}

describe("safeReturnPath", () => {
  it("accepts app paths with a query", () => {
    expect(safeReturnPath("/crm/leads?status=hot")).toBe("/crm/leads?status=hot");
    expect(safeReturnPath("/legacy/events")).toBe("/legacy/events");
  });

  it("drops the hash", () => {
    expect(safeReturnPath("/dashboard#revenue")).toBe("/dashboard");
  });

  it.each([
    "https://evil.test/x",
    "//evil.test/x",
    "/\\evil.test",
    "/javascript:alert(1)",
    "dashboard",
    "/",
    "/login",
    "/login?next=/dashboard",
    "/register",
    "/verify-otp",
    "/api/v1/auth/me",
    "",
    null,
    undefined,
    `/${"a".repeat(600)}`,
  ])("rejects %s", (value) => {
    expect(safeReturnPath(value as string | null | undefined)).toBeNull();
  });
});

describe("resolvePostLoginPath", () => {
  afterEach(clearCookie);

  it("defaults to the main dashboard", () => {
    expect(resolvePostLoginPath(7)).toBe(DEFAULT_APP_PATH);
  });

  it("prefers an explicit safe ?next=", () => {
    rememberLocation("/crm", 7);
    expect(resolvePostLoginPath(7, "/legacy/brn")).toBe("/legacy/brn");
  });

  it("ignores an unsafe ?next= and falls back", () => {
    expect(resolvePostLoginPath(7, "https://evil.test")).toBe(DEFAULT_APP_PATH);
  });

  it("returns the same user to the last page they were on", () => {
    rememberLocation("/crm/leads?status=hot", 7);
    expect(resolvePostLoginPath(7)).toBe("/crm/leads?status=hot");
  });

  it("does not send a different user to someone else's last page", () => {
    rememberLocation("/legacy/consultations", 7);
    expect(resolvePostLoginPath(8)).toBe(DEFAULT_APP_PATH);
  });

  it("never remembers auth pages", () => {
    rememberLocation("/crm", 7);
    rememberLocation("/login", 7);
    expect(resolvePostLoginPath(7)).toBe("/crm");
  });
});

describe("loginUrlWithReturn", () => {
  it("adds the current page as next", () => {
    window.history.replaceState(null, "", "/legacy/events?period=past");
    expect(loginUrlWithReturn()).toBe(`/login?next=${encodeURIComponent("/legacy/events?period=past")}`);
  });

  it("keeps extra params", () => {
    window.history.replaceState(null, "", "/crm");
    expect(loginUrlWithReturn("/login", new URLSearchParams({ message: "Expired" }))).toBe("/login?message=Expired&next=%2Fcrm");
  });
});
