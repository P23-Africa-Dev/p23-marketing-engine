import { afterEach, describe, expect, it, vi } from "vitest";
import { SALES_ENGINE_API_BASE_URL } from "./sales-engine";
import { loginWithSalesEngine } from "./sales-engine-native-auth";
import { getSalesEngineOrgId, getSalesEngineToken } from "@/lib/sales-engine/session";

afterEach(() => vi.unstubAllGlobals());

describe("Sales Engine login", () => {
  it("posts to the absolute API URL and persists the backend session", async () => {
    const session = {
      token: "test-session",
      token_type: "Bearer",
      user: { id: 7, name: "Test User", email: "user@example.com" },
      organization: { id: 12, name: "Test Organization" },
    };
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => session });
    vi.stubGlobal("fetch", fetch);

    await expect(loginWithSalesEngine({ email: "user@example.com", password: "test-password" }))
      .resolves.toEqual(session);

    const [url, request] = fetch.mock.calls[0];
    expect(url).toBe(`${SALES_ENGINE_API_BASE_URL}/auth/login`);
    expect(new URL(url).pathname).toMatch(/\/auth\/login$/);
    expect(request.method).toBe("POST");
    expect(JSON.parse(request.body)).toEqual({ email: "user@example.com", password: "test-password" });
    expect(getSalesEngineToken()).toBe("test-session");
    expect(getSalesEngineOrgId()).toBe("12");
  });
});
