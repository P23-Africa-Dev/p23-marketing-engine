import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { BottomNav, MOBILE_TABS } from "./bottom-nav";

const prefetchMock = vi.fn();
let mockPathname = "/m/dashboard";

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ prefetch: prefetchMock }),
}));

describe("BottomNav", () => {
  it("renders all 5 tabs with Smart Leads as the center featured orb and prefetches routes", () => {
    mockPathname = "/m/dashboard";
    prefetchMock.mockClear();

    render(<BottomNav />);

    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(nav).toBeTruthy();

    for (const tab of MOBILE_TABS) {
      expect(screen.getByRole("link", { name: tab.label })).toBeTruthy();
      expect(prefetchMock).toHaveBeenCalledWith(tab.href);
    }

    expect(screen.getByRole("link", { name: "Home" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Smart Leads" }).getAttribute("aria-current")).toBeNull();
  });

  it("highlights the center Smart Leads orb on /m/smart-leads", () => {
    mockPathname = "/m/smart-leads";
    render(<BottomNav />);

    expect(screen.getByRole("link", { name: "Smart Leads" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Home" }).getAttribute("aria-current")).toBeNull();
  });

  it("falls back to highlighting More for secondary routes reached from More", () => {
    mockPathname = "/m/legacy/events";
    render(<BottomNav />);

    expect(screen.getByRole("link", { name: "More" }).getAttribute("aria-current")).toBe("page");
  });
});
