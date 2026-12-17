import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SocialAccountsData } from "@/hooks/use-social-accounts";
import { SocialAccountsPanel } from "./social-accounts-panel";

const connect = vi.fn();
const sync = vi.fn();
const disconnect = vi.fn();
let data: SocialAccountsData;

vi.mock("@/hooks/use-social-accounts", () => ({
  useSocialAccounts: () => ({ data, isLoading: false, error: null }),
  useConnectSocialProvider: () => ({ mutate: connect, isPending: false }),
  useSyncSocialAccount: () => ({ mutate: sync, isPending: false }),
  useDisconnectSocialAccount: () => ({ mutate: disconnect, isPending: false }),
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
  };
});

describe("SocialAccountsPanel", () => {
  it("offers Connect only where the server has the app keys, and shows the callback URL otherwise", () => {
    render(<SocialAccountsPanel />);

    const x = screen.getByTestId("social-provider-x");
    expect(within(x).getByText("Not set up on the server")).toBeTruthy();
    expect(within(x).getByText("https://api.test/api/v1/social-accounts/oauth/x/callback")).toBeTruthy();
    expect(within(x).queryByRole("button")).toBeNull();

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

    expect(screen.getByText("Reconnect needed")).toBeTruthy();
    expect(screen.getByText("Meta: Error validating access token")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Reconnect$/ })).toBeTruthy();
    expect((screen.getByRole("button", { name: /Sync now/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows a first sync in progress", () => {
    data.accounts = [account({ lastSyncedAt: null })];
    render(<SocialAccountsPanel />);
    expect(screen.getByText("Fetching figures…")).toBeTruthy();
  });
});
