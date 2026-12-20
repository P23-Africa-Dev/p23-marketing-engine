import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime, formatElapsed, formatGbp, formatCompactNumber } from "./format";

describe("shared formatting", () => {
  it("formats dates and falls back for missing or invalid values", () => {
    expect(formatDate("2026-12-05T10:00:00Z")).toMatch(/5.*Dec.*2026|Dec.*5.*2026/);
    expect(formatDate(null)).toBe("—");
    expect(formatDate("not a date")).toBe("—");
    expect(formatDate(undefined, null)).toBeNull();
    expect(formatDateTime("2026-12-05T10:00:00Z")).toMatch(/2026/);
    expect(formatDateTime("", "")).toBe("");
  });

  it("formats durations and amounts", () => {
    expect(formatElapsed(42_000)).toBe("42s");
    expect(formatElapsed(185_000)).toBe("3m 5s");
    expect(formatElapsed(-5)).toBe("0s");
    expect(formatGbp(1234.6)).toBe("£1,235");
    expect(formatCompactNumber(12480)).toBe("12,480");
  });
});
