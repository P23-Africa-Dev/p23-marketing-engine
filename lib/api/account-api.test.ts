import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Settings › Profile, Password, Organisation and Team must call the backend
 * that owns sign-in. With NEXT_PUBLIC_AUTH_PROVIDER=marketing that is the
 * Marketing Engine API, with its token (the Sales Engine answers 401).
 */

const MARKETING_URL = "https://marketing.test/api/v1";
const SALES_ENGINE_URL = "https://salesengine.test/api/v1";

async function loadClient(provider: "marketing" | "sales-engine") {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_AUTH_PROVIDER", provider);
  vi.stubEnv("NEXT_PUBLIC_MARKETING_API_URL", MARKETING_URL);
  vi.stubEnv("NEXT_PUBLIC_SALES_ENGINE_API_URL", SALES_ENGINE_URL);
  return import("./sales-engine-native-auth");
}

function stubFetch(body: unknown = {}) {
  const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("marketing_engine_token", "marketing-token");
  localStorage.setItem("sales_engine_token", "stale-sales-engine-token");
  localStorage.setItem("sales_engine_org_id", "42");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("account API with Marketing Engine sign-in", () => {
  it("uses the Marketing Engine URL and token, without an organization header", async () => {
    const client = await loadClient("marketing");
    expect(client.ACCOUNT_API_BASE_URL).toBe(MARKETING_URL);
    expect(client.getAccountToken()).toBe("marketing-token");

    const fetch = stubFetch({ user: { id: 1, name: "Ada", email: "ada@p23africa.com" }, organizations: [], current_organization: null });
    await client.fetchSalesEngineAccount(client.getAccountToken()!);

    const [url, request] = fetch.mock.calls[0];
    expect(url).toBe(`${MARKETING_URL}/auth/me`);
    expect(request.headers.Authorization).toBe("Bearer marketing-token");
    expect(request.headers["X-Organization-Id"]).toBeUndefined();
  });

  it("sends profile updates as multipart POST (PHP ignores multipart PATCH bodies)", async () => {
    const client = await loadClient("marketing");
    const fetch = stubFetch({ user: { id: 1, name: "Ada Lovelace", email: "ada@p23africa.com" } });

    const user = await client.updateSalesEngineProfile("marketing-token", { name: "Ada Lovelace" });

    const [url, request] = fetch.mock.calls[0];
    expect(url).toBe(`${MARKETING_URL}/auth/me`);
    expect(request.method).toBe("POST");
    expect((request.body as FormData).get("name")).toBe("Ada Lovelace");
    expect(user.name).toBe("Ada Lovelace");
  });

  it("routes password, organisation, team and invitation calls to the Marketing Engine", async () => {
    const client = await loadClient("marketing");
    const fetch = stubFetch({ message: "ok", data: [] });
    const token = "marketing-token";

    await client.changeSalesEnginePassword(token, { current_password: "a", password: "b1234567", password_confirmation: "b1234567" });
    await client.updateCurrentOrganization(token, { name: "P23" });
    await client.listOrganizationMembers(token);
    await client.updateOrganizationMember(token, 5, "admin");
    await client.removeOrganizationMember(token, 5);
    await client.listOrganizationInvitations(token);
    await client.inviteOrganizationMember(token, { email: "x@example.com", role: "member" });
    await client.resendOrganizationInvitation(token, 9);
    await client.revokeOrganizationInvitation(token, 9);
    await client.previewSalesEngineInvitation("invite-token");

    const calls = fetch.mock.calls.map(([url, request]) => `${request.method} ${url}`);
    expect(calls).toEqual([
      `PUT ${MARKETING_URL}/auth/password`,
      `PATCH ${MARKETING_URL}/organizations/current`,
      `GET ${MARKETING_URL}/organizations/current/members`,
      `PATCH ${MARKETING_URL}/organizations/current/members/5`,
      `DELETE ${MARKETING_URL}/organizations/current/members/5`,
      `GET ${MARKETING_URL}/organizations/current/invitations`,
      `POST ${MARKETING_URL}/organizations/current/invitations`,
      `POST ${MARKETING_URL}/organizations/current/invitations/9/resend`,
      `DELETE ${MARKETING_URL}/organizations/current/invitations/9`,
      `POST ${MARKETING_URL}/invitations/preview`,
    ]);
  });

  it("stores the Marketing Engine session after accepting an invitation", async () => {
    const client = await loadClient("marketing");
    localStorage.clear();
    const session = { token: "new-token", token_type: "Bearer", user: { id: 3, name: "New", email: "new@example.com" }, organization: { id: 1, name: "P23" } };
    const fetch = stubFetch(session);

    await client.acceptSalesEngineInvitation({ token: "t", name: "New", password: "secret123", password_confirmation: "secret123" });

    expect(fetch.mock.calls[0][0]).toBe(`${MARKETING_URL}/invitations/accept`);
    expect(localStorage.getItem("marketing_engine_token")).toBe("new-token");
    expect(localStorage.getItem("sales_engine_token")).toBeNull();
    expect(document.cookie).toContain("factory_auth_token=new-token");
  });
});

describe("account API with Sales Engine sign-in", () => {
  it("keeps using the Sales Engine with its token, organization header and PATCH", async () => {
    const client = await loadClient("sales-engine");
    expect(client.ACCOUNT_API_BASE_URL).toBe(SALES_ENGINE_URL);
    expect(client.getAccountToken()).toBe("stale-sales-engine-token");

    const fetch = stubFetch({ user: { id: 1, name: "Ada", email: "ada@p23africa.com" } });
    await client.updateSalesEngineProfile("se-token", { name: "Ada" });

    const [url, request] = fetch.mock.calls[0];
    expect(url).toBe(`${SALES_ENGINE_URL}/auth/me`);
    expect(request.method).toBe("PATCH");
    expect(request.headers["X-Organization-Id"]).toBe("42");
  });
});
