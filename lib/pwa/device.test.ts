import { describe, expect, it } from "vitest";
import { classifyDevice, shouldServeMobile } from "./device";
import { hasMobileScreen, stripMobilePrefix } from "./mobile-routes";

const UA = {
  iphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  pixel:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36",
  samsungPhone:
    "Mozilla/5.0 (Linux; Android 13; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/24.0 Chrome/117.0.0.0 Mobile Safari/537.36",
  galaxyTab:
    "Mozilla/5.0 (Linux; Android 13; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  ipadLegacy:
    "Mozilla/5.0 (iPad; CPU OS 12_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1 Mobile/15E148 Safari/604.1",
  ipadModern:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
  kindle:
    "Mozilla/5.0 (Linux; Android 9; KFTRWI) AppleWebKit/537.36 (KHTML, like Gecko) Silk/124.3.1 like Chrome/124.0.0.0 Safari/537.36",
  desktopChrome:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  desktopEdge:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.0.0",
} as const;

describe("classifyDevice", () => {
  it.each([
    ["iphone", "phone"],
    ["pixel", "phone"],
    ["samsungPhone", "phone"],
    ["galaxyTab", "tablet"],
    ["ipadLegacy", "tablet"],
    ["kindle", "tablet"],
    ["ipadModern", "desktop"],
    ["desktopChrome", "desktop"],
    ["desktopEdge", "desktop"],
  ] as const)("%s → %s", (key, expected) => {
    expect(classifyDevice(UA[key])).toBe(expected);
  });

  it("trusts the Sec-CH-UA-Mobile client hint for phones", () => {
    expect(classifyDevice(UA.desktopChrome, "?1")).toBe("phone");
  });

  it("does not let ?0 turn an Android tablet into a phone", () => {
    expect(classifyDevice(UA.galaxyTab, "?0")).toBe("tablet");
  });

  it("handles a missing user agent", () => {
    expect(classifyDevice(undefined)).toBe("desktop");
  });
});

describe("shouldServeMobile", () => {
  it("serves mobile to phones only", () => {
    expect(shouldServeMobile(UA.iphone)).toBe(true);
    expect(shouldServeMobile(UA.galaxyTab)).toBe(false);
    expect(shouldServeMobile(UA.desktopChrome)).toBe(false);
  });

  it("honours the manual override cookie on phones and tablets", () => {
    expect(shouldServeMobile(UA.iphone, null, "web")).toBe(false);
    expect(shouldServeMobile(UA.galaxyTab, null, "mobile")).toBe(true);
    expect(shouldServeMobile(UA.iphone, null, "garbage")).toBe(true);
  });

  it("never serves the phone app to a wide desktop, even with a mobile override", () => {
    expect(shouldServeMobile(UA.desktopChrome, null, "mobile")).toBe(false);
    expect(shouldServeMobile(UA.desktopChrome, "?0", "mobile", "wide")).toBe(false);
    expect(shouldServeMobile(UA.ipadModern, null, "mobile")).toBe(false);
  });

  it("follows the window width on desktops and tablets", () => {
    expect(shouldServeMobile(UA.desktopChrome, null, null, "narrow")).toBe(true);
    expect(shouldServeMobile(UA.desktopChrome, null, null, "wide")).toBe(false);
    expect(shouldServeMobile(UA.galaxyTab, null, null, "narrow")).toBe(true);
    expect(shouldServeMobile(UA.galaxyTab, null, null, "wide")).toBe(false);
    // "View desktop site" wins over a narrow window.
    expect(shouldServeMobile(UA.desktopChrome, null, "web", "narrow")).toBe(false);
    // Phones get the app whatever the width.
    expect(shouldServeMobile(UA.iphone, null, null, "wide")).toBe(true);
  });
});

describe("mobile routes", () => {
  it("lists only routes that have a mobile screen", () => {
    expect(hasMobileScreen("/dashboard")).toBe(true);
    expect(hasMobileScreen("/crm/leads")).toBe(true);
    expect(hasMobileScreen("/crm/leads/42")).toBe(true);
    expect(hasMobileScreen("/smart-leads")).toBe(true);
    expect(hasMobileScreen("/social-listening")).toBe(true);
    expect(hasMobileScreen("/crm/automation")).toBe(true);
    expect(hasMobileScreen("/legacy/events")).toBe(true);
    expect(hasMobileScreen("/customers")).toBe(true);
    expect(hasMobileScreen("/users")).toBe(false);
    expect(hasMobileScreen("/campaigns")).toBe(false);
    expect(hasMobileScreen("/reports")).toBe(false);
    expect(hasMobileScreen("/onboarding")).toBe(false);
    expect(hasMobileScreen("/login")).toBe(false);
    expect(hasMobileScreen("/")).toBe(false);
  });

  it("strips the /m prefix", () => {
    expect(stripMobilePrefix("/m/crm/leads")).toBe("/crm/leads");
    expect(stripMobilePrefix("/m")).toBe("/dashboard");
    expect(stripMobilePrefix("/media")).toBe("/media");
  });
});
