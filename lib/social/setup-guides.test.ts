import { describe, it, expect } from "vitest";
import { appDomain, fillCopy } from "./setup-guides";

describe("setup guide copy values", () => {
  const cb = "https://api.marketing.p23africa.com/api/v1/social-accounts/oauth/meta/callback";

  it("gives Meta the engine's domain for App Domains and the Site URL", () => {
    expect(appDomain(cb)).toBe("marketing.p23africa.com");
    expect(fillCopy("{app_domain}", cb, [])).toBe("marketing.p23africa.com");
    expect(fillCopy("{site_url}", cb, [])).toBe("https://marketing.p23africa.com");
    expect(appDomain("http://localhost:8002/api/v1/x")).toBe("localhost");
  });

  it("fills the callback and scopes", () => {
    expect(fillCopy("{callback}", cb, [])).toBe(cb);
    expect(fillCopy("{scopes}", cb, ["a", "b"])).toBe("a b");
  });
});
