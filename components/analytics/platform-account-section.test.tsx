import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlatformAccountSection as Section, PlatformAccountCard as AccountCardData, SocialPlatformSlug } from "@/lib/api/contracts/social-platform-analytics";
import { PlatformAccountCard, PlatformAccountDetails } from "./platform-account-section";

/** The page renders both parts: the card near the top and the details further down. */
function PlatformAccountSection({ section }: { section: Section }) {
  return (
    <>
      <PlatformAccountCard section={section} />
      <PlatformAccountDetails section={section} />
    </>
  );
}

const connect = vi.fn();
let canManageSocial = true;

vi.mock("@/hooks/use-social-accounts", () => ({
  useConnectSocialProvider: () => ({ mutate: connect, isPending: false }),
}));
vi.mock("@/hooks/use-current-user", () => ({
  useCurrentUser: () => ({ user: { can_manage_social: canManageSocial } }),
}));
vi.mock("@/components/dashboard/executive/widgets/info-hint", () => ({ InfoHint: () => null }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const PLATFORMS: Record<SocialPlatformSlug, { name: string; provider: string; views: string; extra: AccountCardData["key"][] }> = {
  facebook: { name: "Facebook", provider: "meta", views: "Views", extra: [] },
  instagram: { name: "Instagram", provider: "meta", views: "Views", extra: ["link_clicks"] },
  linkedin: { name: "LinkedIn", provider: "linkedin", views: "Impressions", extra: ["link_clicks"] },
  youtube: { name: "YouTube", provider: "google", views: "Video views", extra: ["watch_time"] },
  x: { name: "X (Twitter)", provider: "x", views: "Impressions", extra: [] },
  tiktok: { name: "TikTok", provider: "tiktok", views: "Video views", extra: [] },
};

function section(platform: SocialPlatformSlug, state: Section["state"]): Section {
  const p = PLATFORMS[platform];
  const locked = state === "not_connected";
  const keys: AccountCardData["key"][] = ["followers", "views", "engagement", "posts", ...p.extra];
  const label = { followers: platform === "youtube" ? "Subscribers" : "Followers", views: p.views, engagement: "Engagement rate", posts: "Posts", watch_time: "Watch time", link_clicks: "Link clicks" };
  return {
    state,
    platform,
    platformName: p.name,
    provider: p.provider,
    title: `From your ${p.name} account`,
    subtitle: locked ? `Connect P23's ${p.name} account once and everyone in the workspace sees these figures.` : `Figures ${p.name} reports for this period.`,
    accounts: locked ? [] : [{ platform, name: "P23 Africa", handle: null, status: state === "reconnect" ? "reconnect" : "connected", lastSyncedAt: "2026-12-19T04:20:00Z", connectedBy: "Deen", connectedAt: "2026-12-18T18:06:02Z" }],
    cards: keys.map((key) => ({
      key,
      label: label[key],
      valueFormatted: locked ? "—" : state === "no_activity" && key !== "followers" ? (key === "engagement" ? "—" : "0") : "1,200",
      subValue: locked ? "connect to see" : "reported",
      deltaPct: null,
    })),
    lastPostAt: state === "no_activity" ? "2025-07-28T14:13:08Z" : null,
    note:
      state === "no_activity"
        ? `No posts since 28 Jul 2025: ${p.name} reports 0 ${p.views.toLowerCase()}. These are true zeros, not a sync problem. Is this the right account?`
        : state === "reconnect"
          ? `${p.name} stopped sharing figures with P23. Reconnect it in Settings → Social accounts.`
          : null,
    unlocks: [`${label.followers} and their growth`, p.views, "Engagement rate", "Which posts brought website visits, leads and pipeline (tracked links)"],
    topPosts: {
      title: `Top ${p.name} Posts`,
      subtitle: "Published in this period",
      items:
        state === "connected"
          ? [
              {
                id: "tp-0", title: "Kenya playbook", meta: "Post · 14 Dec 2026", primaryMetric: "2,000 views", secondaryMetric: "60 engagements", url: "https://example.test/p",
                attribution: ["instagram", "tiktok"].includes(platform)
                  ? { status: "no_post_links", visits: 0, leads: 0, pipelineFormatted: "£0", label: "Posts can't carry links here: tag your bio link instead" }
                  : { status: "tracked", visits: 96, leads: 3, pipelineFormatted: "£22,000", label: "96 visits · 3 leads · £22,000" },
              },
              {
                id: "tp-1", title: "Founder panel", meta: "Video · 12 Dec 2026", primaryMetric: "900 views", secondaryMetric: "40 engagements",
                attribution: { status: "untagged", visits: 0, leads: 0, pipelineFormatted: "£0", label: "No tracked link: visits can't be credited to this post" },
              },
            ]
          : [],
    },
    linkBuilder: { utmSource: platform === "instagram" ? "ig" : platform, perPost: !["instagram", "tiktok"].includes(platform), siteUrl: "https://p23africa.com/" },
    insights: locked
      ? null
      : state === "connected"
        ? {
            ready: true, posts: 12, minPosts: 10, message: null,
            basis: `Average engagements per post across the 12 posts synced from ${p.name}, as ${p.name} reports them. Days and times in UTC.`,
            best: "Video posts average 30 engagements. Posts on Monday and at 06:00–09:00 UTC have done best so far.",
            byFormat: [{ label: "Video", posts: 5, avg: 30, avgFormatted: "30", share: 100 }, { label: "Image", posts: 7, avg: 10, avgFormatted: "10", share: 33 }],
            byWeekday: [{ label: "Monday", posts: 5, avg: 30, avgFormatted: "30", share: 100 }, { label: "Tuesday", posts: 0, avg: null, avgFormatted: "—", share: 0 }],
            byTime: [{ label: "06:00–09:00", posts: 5, avg: 30, avgFormatted: "30", share: 100 }],
          }
        : { ready: false, posts: 2, minPosts: 10, message: "Not enough posts yet: 2 of 10 synced. Insights appear once there are enough posts to compare.", basis: "", best: null, byFormat: [], byWeekday: [], byTime: [] },
    taggedVisits: ["instagram", "tiktok"].includes(platform) && !locked ? { label: "Visits from tagged links", valueFormatted: "41", subValue: "2 leads" } : null,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  canManageSocial = true;
});

describe.each(Object.keys(PLATFORMS) as SocialPlatformSlug[])("PlatformAccountSection on %s", (platform) => {
  const p = PLATFORMS[platform];

  it("is locked with what connecting adds and a Connect button, until connected", () => {
    render(<PlatformAccountSection section={section(platform, "not_connected")} />);
    const root = screen.getByTestId("platform-account-section");
    expect(root.getAttribute("data-state")).toBe("not_connected");
    expect(within(root).getByText(`See your ${p.name} performance`)).toBeTruthy();
    expect(within(root).getByTestId("account-state-badge").textContent).toBe("Not connected");
    expect(within(root).getByTestId("account-card-views").textContent).toContain(p.views);
    expect(within(root).getByTestId("account-card-views").textContent).toContain("—");
    for (const extra of p.extra) expect(within(root).getByTestId(`account-card-${extra}`)).toBeTruthy();
    expect(within(root).getByTestId("account-unlocks").textContent).toContain("Which posts brought website visits");
    expect(screen.queryByTestId("content-insights")).toBeNull();
    expect(screen.getByTestId("platform-account-frame").getAttribute("data-emphasis")).toBe("action");
    expect(screen.queryByTestId("account-details-link")).toBeNull();
    expect(screen.getByTestId("platform-account-details").textContent).toContain(`${p.name} posts & links`);
    expect(screen.getByTestId("tracked-link-builder")).toBeTruthy();

    expect(within(root).getByTestId("account-connect").className).toContain("w-full");
    fireEvent.click(within(root).getByTestId("account-connect"));
    expect(connect).toHaveBeenCalledWith(p.provider, expect.anything());
  });

  it("asks people who can't manage social to ask an admin", () => {
    canManageSocial = false;
    render(<PlatformAccountSection section={section(platform, "not_connected")} />);
    expect(screen.queryByTestId("account-connect")).toBeNull();
    expect(screen.getByTestId("account-ask-admin").textContent).toContain(`connect ${p.name}`);
  });

  it("shows the account's figures, who connected it and its top posts once connected", () => {
    render(<PlatformAccountSection section={section(platform, "connected")} />);
    expect(screen.getByTestId("account-state-badge").textContent).toBe("Connected");
    expect(screen.queryByTestId("account-connect")).toBeNull();
    expect(screen.getByTestId("account-subtitle").textContent).toContain("connected by Deen on 18 Dec 2026");
    expect(screen.getByTestId("account-card-followers").textContent).toContain("1,200");
    expect(within(screen.getByTestId("account-top-posts")).getByText("Kenya playbook")).toBeTruthy();
    const noLinks = ["instagram", "tiktok"].includes(platform);
    expect(screen.getByTestId("post-attribution-tp-0").textContent).toBe(noLinks ? "Posts can't carry links here: tag your bio link instead" : "96 visits · 3 leads · £22,000");
    expect(screen.getByTestId("post-attribution-tp-1").textContent).toBe("No tracked link: visits can't be credited to this post");
    expect(screen.queryByTestId("account-tagged-visits") !== null).toBe(noLinks);
    expect(within(screen.getByTestId("tracked-link-builder")).getByText(noLinks ? "Build your bio link" : "Copy tracked link")).toBeTruthy();
    expect(screen.getByTestId("content-insights").textContent).toContain(`What works on ${p.name}`);
    expect(screen.getByTestId("insights-best").textContent).toContain("Video posts average 30 engagements");
    expect(within(screen.getByTestId("insights-weekday")).getByText("—")).toBeTruthy();
    expect(screen.queryByTestId("account-note")).toBeNull();
    expect(screen.queryByTestId("account-unlocks")).toBeNull();
    expect(screen.getByTestId("platform-account-frame").getAttribute("data-emphasis")).toBe("quiet");
    expect(screen.getByTestId("account-details-link").getAttribute("href")).toBe("#platform-account-details");
  });

  it("explains a quiet account's true zeros and links to choosing accounts", () => {
    render(<PlatformAccountSection section={section(platform, "no_activity")} />);
    expect(screen.getByTestId("account-state-badge").textContent).toBe("Connected · no activity");
    const note = screen.getByTestId("account-note");
    expect(note.textContent).toContain(`${p.name} reports 0 ${p.views.toLowerCase()}`);
    expect(within(note).getByRole("link", { name: "Choose accounts to track" }).getAttribute("href")).toBe("/settings/social-accounts");
    expect(screen.getByTestId("account-no-posts").textContent).toContain("last post 28 Jul 2025");
    expect(screen.getByTestId("insights-not-ready").textContent).toBe("Not enough posts yet: 2 of 10 synced. Insights appear once there are enough posts to compare.");
  });

  it("asks for a reconnect when the sign-in stopped working", () => {
    render(<PlatformAccountSection section={section(platform, "reconnect")} />);
    expect(screen.getByTestId("account-state-badge").textContent).toBe("Reconnect needed");
    const note = screen.getByTestId("account-note");
    expect(within(note).getByRole("link", { name: "Reconnect in Settings" })).toBeTruthy();
    expect(screen.getByTestId("platform-account-frame").getAttribute("data-emphasis")).toBe("action");
    fireEvent.click(within(note).getByTestId("account-connect"));
    expect(connect).toHaveBeenCalledWith(p.provider, expect.anything());
    expect(within(note).getByTestId("account-connect").textContent).toBe(`Reconnect ${p.name}`);
    // Inline beside "Reconnect in Settings": compact, not the full-width connect call to action.
    expect(within(note).getByTestId("account-connect").className).not.toContain("w-full");
  });
});
