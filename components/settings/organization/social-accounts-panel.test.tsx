import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SocialAccountsData } from "@/hooks/use-social-accounts";
import { SocialAccountsPanel } from "./social-accounts-panel";

const connect = vi.fn();
const sync = vi.fn();
const disconnect = vi.fn();
const setTracked = vi.fn();
const assign = vi.fn();
const unassign = vi.fn();
let data: SocialAccountsData;
let assignees: { assignees: { userId: number; name: string; email: string; note: null; assignedBy: string; assignedAt: string }[]; candidates: { userId: number; name: string; email: string }[] };

vi.mock("@/hooks/use-social-accounts", () => ({
  useSocialAccounts: () => ({ data, isLoading: false, error: null }),
  useConnectSocialProvider: () => ({ mutate: connect, isPending: false }),
  useSyncSocialAccount: () => ({ mutate: sync, isPending: false }),
  useDisconnectSocialAccount: () => ({ mutate: disconnect, isPending: false }),
  useSetSocialAccountTracked: () => ({ mutate: setTracked, isPending: false }),
  useSocialSetupAssignees: () => ({ data: assignees, isLoading: false }),
  useAssignSocialSetup: () => ({ mutate: assign, isPending: false }),
  useUnassignSocialSetup: () => ({ mutate: unassign, isPending: false }),
  useSaveSocialApp: () => ({ mutate: vi.fn(), isPending: false }),
  useRemoveSocialApp: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock("@/components/settings/settings-section-card", () => ({
  SettingsSectionCard: ({ children, title }: { children: React.ReactNode; title: string }) => (
    <section aria-label={title}>{children}</section>
  ),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const account = (overrides: Partial<SocialAccountsData["accounts"][number]> = {}) => ({
  id: 5,
  provider: "meta" as const,
  platform: "instagram",
  name: "P23 Africa",
  handle: "@p23africa",
  url: "https://instagram.com/p23africa",
  status: "connected" as const,
  lastSyncedAt: new Date(Date.now() - 3_600_000).toISOString(),
  lastError: null,
  tokenExpiresAt: null,
  connectedBy: "Ada",
  connectedAt: null,
  tracked: true,
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  data = {
    providers: [
      { key: "meta", label: "Meta (Facebook Page & Instagram)", platforms: ["facebook", "instagram"], configured: true, callbackUrl: "https://api.test/meta" },
      { key: "x", label: "X (Twitter)", platforms: ["x"], configured: false, callbackUrl: "https://api.test/api/v1/social-accounts/oauth/x/callback" },
    ],
    accounts: [account()],
    canAssign: true,
    assignedToMe: null,
  };
  assignees = { assignees: [], candidates: [{ userId: 9, name: "Sam", email: "sam@p23.test" }] };
});

describe("SocialAccountsPanel", () => {
  it("offers Set up where there are no keys, and opens the guided pop-up", () => {
    render(<SocialAccountsPanel />);

    const x = screen.getByTestId("social-provider-x");
    expect(within(x).getByTestId("provider-status").textContent).toBe("Not set up");
    expect(within(x).queryByRole("button", { name: /Connect/ })).toBeNull();
    fireEvent.click(within(x).getByRole("button", { name: /Set up/ }));
    const modal = screen.getByTestId("social-setup-x");
    expect(within(modal).getByText("Set up X")).toBeTruthy();
    // Starts at "Before you start" for a platform with no keys.
    expect(within(modal).getByText("What Analytics will show")).toBeTruthy();

    expect(within(screen.getByTestId("social-provider-meta")).getByTestId("provider-status").textContent).toBe("Connected");

    fireEvent.click(within(screen.getByTestId("social-provider-meta")).getByRole("button", { name: /Connect again/ }));
    expect(connect).toHaveBeenCalledWith("meta", expect.anything());
  });

  it("lists connected accounts with their status, and disconnects only after confirming", () => {
    render(<SocialAccountsPanel />);
    const row = screen.getByTestId("social-account-5");
    expect(within(row).getByText("Connected")).toBeTruthy();
    expect(within(row).getByText(/Last synced about 1 hour ago · connected by Ada/)).toBeTruthy();

    fireEvent.click(within(row).getByRole("button", { name: /Sync now/ }));
    expect(sync).toHaveBeenCalledWith(5, expect.anything());

    fireEvent.click(within(row).getByRole("button", { name: /^Disconnect$/ }));
    expect(disconnect).not.toHaveBeenCalled();
    fireEvent.click(within(row).getByRole("button", { name: /Disconnect and remove its figures/ }));
    expect(disconnect).toHaveBeenCalledWith(5, expect.anything());
  });

  it("asks for a reconnect when the token expired, and explains skipped metrics", () => {
    data.accounts = [account({ status: "reconnect", lastError: "Meta: Error validating access token" })];
    render(<SocialAccountsPanel />);

    expect(screen.getAllByText("Reconnect needed")).toHaveLength(2);
    expect(screen.getByText("Meta: Error validating access token")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Reconnect$/ })).toBeTruthy();
    expect((screen.getByRole("button", { name: /Sync now/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("asks which Pages belong to P23 when one sign-in shared several, and saves the choice", () => {
    data.accounts = [
      account({ id: 5, platform: "facebook", name: "P23 Africa", tracked: false }),
      account({ id: 6, platform: "facebook", name: "Deen's Time", tracked: false }),
    ];
    render(<SocialAccountsPanel />);

    expect(screen.getByTestId("choose-accounts-meta").textContent).toContain("Which Pages (and their Instagram accounts) belong to P23?");
    const toggle = screen.getByTestId("track-account-5") as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    fireEvent.click(toggle);
    expect(setTracked).toHaveBeenCalledWith({ id: 5, tracked: true }, expect.anything());
  });

  it("explains a quiet account as true zeros, not a failure", () => {
    data.accounts = [
      account({
        activity: { quiet: true, days: 90, posts: 0, views: 0, lastPostAt: "2025-07-28T14:13:08Z",
          message: "No posts since 28 Jul 2025: Facebook reports 0 views. These are true zeros, not a sync problem." },
      }),
    ];
    render(<SocialAccountsPanel />);
    const row = screen.getByTestId("social-account-5");
    expect(within(row).getByTestId("account-quiet-5").textContent).toContain("true zeros");
    expect(within(row).getByText("Connected")).toBeTruthy();
  });

  it("shows a first sync in progress", () => {
    data.accounts = [account({ lastSyncedAt: null })];
    render(<SocialAccountsPanel />);
    expect(screen.getByText("Fetching figures…")).toBeTruthy();
  });

  it("lets admins assign a team member with a note, and remove them", () => {
    render(<SocialAccountsPanel />);
    const card = screen.getByTestId("social-setup-assign");
    const submit = within(card).getByRole("button", { name: /Assign and email/ }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(within(card).getByLabelText("Team member"), { target: { value: "9" } });
    fireEvent.change(within(card).getByPlaceholderText(/Optional note/), { target: { value: "Connect our pages" } });
    fireEvent.click(submit);
    expect(assign).toHaveBeenCalledWith({ user_id: 9, note: "Connect our pages" }, expect.anything());
  });

  it("lists assignees for admins to remove", () => {
    assignees = { assignees: [{ userId: 9, name: "Sam", email: "sam@p23.test", note: null, assignedBy: "Ada", assignedAt: new Date().toISOString() }], candidates: [] };
    render(<SocialAccountsPanel />);
    fireEvent.click(within(screen.getByTestId("social-assignee-9")).getByRole("button", { name: "Remove" }));
    expect(unassign).toHaveBeenCalledWith(9, expect.anything());
  });

  it("tells an assigned member who asked them, without the assign card", () => {
    data.canAssign = false;
    data.assignedToMe = { by: "Ada", note: "Please do this week", at: null };
    render(<SocialAccountsPanel />);
    expect(screen.getByTestId("assigned-to-me").textContent).toContain("Ada asked you to set up P23's social media. Their note: “Please do this week”");
    expect(screen.queryByTestId("social-setup-assign")).toBeNull();
  });
});
