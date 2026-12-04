import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createSignalOutreach,
  fetchSocialSignals,
  isStructuredRunSummary,
  setSignalReminder,
  syncSignalToCrm,
  triggerSocialListeningRun,
  updateSocialListeningSettings,
} from "./sales-engine";

vi.mock("@/lib/sales-engine/session", () => ({
  getSalesEngineOrgId: () => "7",
  getSalesEngineToken: () => "native-token",
  clearSalesEngineSession: vi.fn(),
  setSalesEngineSession: vi.fn(),
}));

afterEach(() => vi.unstubAllGlobals());

function respond(data: unknown, meta?: unknown) {
  const fetch = vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ data, ...(meta ? { meta } : {}) }),
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

describe("Social Listening backend contracts", () => {
  it("keeps pagination and filters and sends the native organization session", async () => {
    const meta = { current_page: 2, last_page: 3, per_page: 10, total: 25 };
    const fetch = respond([{ id: 14, company: "Example" }], meta);
    const result = await fetchSocialSignals({ page: 2, per_page: 10, search: "CRM & sales", source: "all", signal_type: "vendor_switch", buying_stage: "Decision" });

    expect(result).toEqual({ items: [{ id: 14, company: "Example" }], meta });
    const [url, init] = fetch.mock.calls[0];
    const query = new URL(url).searchParams;
    expect(query.get("search")).toBe("CRM & sales");
    expect(query.get("page")).toBe("2");
    expect(query.get("signal_type")).toBe("vendor_switch");
    expect(query.get("buying_stage")).toBe("Decision");
    expect(query.has("source")).toBe(false);
    expect(init.headers).toMatchObject({ Authorization: "Bearer native-token", "X-Organization-Id": "7" });
  });

  it("persists listening settings and starts a forced scan with the backend payload", async () => {
    const fetch = respond({ id: 22, status: "queued" });
    const settings = { freshness_window_days: 14 as const, enabled_sources: ["reddit", "linkedin_public"] };
    await updateSocialListeningSettings(settings);
    await triggerSocialListeningRun(true);
    expect(fetch.mock.calls[0][0]).toMatch(/\/social-listening\/settings$/);
    expect(fetch.mock.calls[0][1].method).toBe("PUT");
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual(settings);
    expect(fetch.mock.calls[1][0]).toMatch(/\/social-listening\/runs$/);
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ force: true });
  });

  it("saves a signal into the selected native CRM pipeline", async () => {
    const fetch = respond({ synced: [{ lead_id: 30, signal_id: 14 }], errors: [] });
    await expect(syncSignalToCrm(14, { pipeline_id: 8 })).resolves.toEqual({ lead_id: 30, signal_id: 14 });
    expect(fetch.mock.calls[0][0]).toMatch(/\/crm\/leads\/from-social-signal$/);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ signal_ids: [14], pipeline_id: 8 });
  });

  it("sends outreach and reminder actions to the selected signal", async () => {
    const fetch = respond({ id: 40 });
    await createSignalOutreach(14, { channel: "email" });
    await setSignalReminder(14, { remind_at: "2026-12-05T09:00:00Z", note: "Follow up" });
    expect(fetch.mock.calls[0][0]).toMatch(/\/signals\/14\/outreach$/);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ channel: "email" });
    expect(fetch.mock.calls[1][0]).toMatch(/\/signals\/14\/reminder$/);
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ remind_at: "2026-12-05T09:00:00Z", note: "Follow up" });
  });

  it("accepts scan summaries without server-only rejection diagnostics", () => {
    expect(isStructuredRunSummary({ totalChecked: 20, qualified: 2 })).toBe(true);
    expect(isStructuredRunSummary(null)).toBe(false);
  });
});
