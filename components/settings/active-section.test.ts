import { describe, expect, it } from "vitest";
import { pickActiveSection } from "./active-section";

describe("pickActiveSection", () => {
  const at = (...tops: number[]) => ["profile", "password", "email", "org", "team"].map((id, i) => ({ id, top: tops[i] }));

  it("picks the first section before anything has scrolled up", () => {
    expect(pickActiveSection(at(200, 600, 1000, 1400, 1800), false)).toBe("profile");
  });

  it("picks the section that has scrolled to just under the navbar", () => {
    // The previous section ends a few px above; the next one starts at the scroll margin.
    expect(pickActiveSection(at(-1116, -735, -362, 96, 316), false)).toBe("org");
    expect(pickActiveSection(at(-1116, -735, -362, -300, 110), false)).toBe("team");
  });

  it("picks the last section once the page is scrolled to the bottom", () => {
    expect(pickActiveSection(at(-2000, -1600, -1200, -800, 400), true)).toBe("team");
  });

  it("handles no sections", () => {
    expect(pickActiveSection([], false)).toBeUndefined();
  });
});
