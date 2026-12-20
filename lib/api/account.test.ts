import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Settings › Profile, Password, Organisation and Team, and invitation
 * acceptance, call the Marketing Engine API with its token.
 */

const MARKETING_URL = "https://marketing.test/api/v1";

async function loadClient() {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_MARKETING_API_URL", MARKETING_URL);
  return import("./account");
}

function stubFetch(body: unknown = {}) {
  const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("marketing_engine_token", "marketing-token");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("account API", () => {
  it("uses the Marketing Engine URL and token, without an organization header", async () => {
    const client = await loadClient();
    expect(client.getAccountToken()).toBe("marketing-token");

    const fetch = stubFetch({ user: { id: 1, name: "Ada", email: "ada@p23africa.com" }, organizations: [], current_organization: null });
    await client.fetchAccount(client.getAccountToken()!);

    const [url, request] = fetch.mock.calls[0];
    expect(url).toBe(`${MARKETING_URL}/auth/me`);
    expect(request.headers.Authorization).toBe("Bearer marketing-token");
    expect(request.headers["X-Organization-Id"]).toBeUndefined();
  });

  it("sends profile updates as multipart POST (PHP ignores multipart PATCH bodies)", async () => {
    const client = await loadClient();
    const fetch = stubFetch({ user: { id: 1, name: "Ada Lovelace", email: "ada@p23africa.com" } });

    const user = await client.updateProfile("marketing-token", { name: "Ada Lovelace" });

    const [url, request] = fetch.mock.calls[0];
    expect(url).toBe(`${MARKETING_URL}/auth/me`);
    expect(request.method).toBe("POST");
    expect((request.body as FormData).get("name")).toBe("Ada Lovelace");
    expect(user.name).toBe("Ada Lovelace");
  });

  it("routes password, organisation, team and invitation calls to the Marketing Engine", async () => {
    const client = await loadClient();
    const fetch = stubFetch({ message: "ok", data: [] });
    const token = "marketing-token";

    await client.changePassword(token, { current_password: "a", password: "b1234567", password_confirmation: "b1234567" });
    await client.updateCurrentOrganization(token, { name: "P23" });
    await client.listOrganizationMembers(token);
    await client.updateOrganizationMember(token, 5, "admin");
    await client.removeOrganizationMember(token, 5);
    await client.listOrganizationInvitations(token);
    await client.inviteOrganizationMember(token, { email: "x@example.com", role: "member" });
    await client.resendOrganizationInvitation(token, 9);
    await client.revokeOrganizationInvitation(token, 9);
    await client.previewInvitation("invite-token");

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
    const client = await loadClient();
    localStorage.clear();
    const session = { token: "new-token", token_type: "Bearer", user: { id: 3, name: "New", email: "new@example.com" }, organization: { id: 1, name: "P23" } };
    const fetch = stubFetch(session);

    await client.acceptInvitation({ token: "t", name: "New", password: "secret123", password_confirmation: "secret123" });

    expect(fetch.mock.calls[0][0]).toBe(`${MARKETING_URL}/invitations/accept`);
    expect(localStorage.getItem("marketing_engine_token")).toBe("new-token");
    expect(document.cookie).toContain("factory_auth_token=new-token");
  });
});
