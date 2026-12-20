import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useReportUnsaved } from "@/components/settings/settings-ui";
import WorkspaceSettings from "./workspace-settings";

const push = vi.fn();
let params = new URLSearchParams();
let isMember = false;
let profileDirty = false;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => "/settings",
  useSearchParams: () => params,
}));
vi.mock("@/hooks/use-current-user", () => ({ useCurrentUser: () => ({ isMember }) }));
vi.mock("@/hooks/use-settings-access", () => ({ useSettingsAccess: () => ({ companyId: 1 }) }));

const { stub } = vi.hoisted(() => ({ stub: (name: string) => () => name + " screen" }));

function DirtyProfile() {
  useReportUnsaved("profile", profileDirty);
  return <p>Profile screen</p>;
}
vi.mock("@/components/settings/personal/profile-panel", () => ({ ProfilePanel: () => <DirtyProfile /> }));
vi.mock("@/components/settings/personal/password-panel", () => ({ PasswordPanel: stub("Password") }));
vi.mock("@/components/settings/personal/email-accounts-panel", () => ({ EmailAccountsPanel: stub("Email accounts") }));
vi.mock("@/components/settings/organization/organization-panel", () => ({ OrganizationPanel: stub("Organisation") }));
vi.mock("@/components/settings/organization/team-panel", () => ({ TeamPanel: stub("Team") }));
vi.mock("@/components/settings/organization/crm-settings-panel", () => ({ CrmSettingsPanel: stub("CRM") }));
vi.mock("@/components/settings/organization/whatsapp-settings-panel", () => ({ WhatsAppSettingsPanel: stub("WhatsApp") }));
vi.mock("@/components/settings/organization/social-accounts-panel", () => ({ SocialAccountsPanel: stub("Social accounts") }));
vi.mock("@/components/settings/rules/module-links-panel", () => ({ ModuleLinksPanel: stub("Module setup") }));
vi.mock("@/components/settings/rules/rule-settings-panel", () => ({
  RuleSettingsPanel: ({ groupId }: { groupId: string }) => <p>Rules {groupId} screen</p>,
}));

const sideNav = () => screen.getAllByRole("navigation", { name: "Settings sections" })[1];

beforeEach(() => {
  vi.clearAllMocks();
  params = new URLSearchParams();
  isMember = false;
  profileDirty = false;
});

describe("WorkspaceSettings", () => {
  it("shows only the selected screen, profile by default", () => {
    render(<WorkspaceSettings />);
    expect(screen.getByText("Profile screen")).toBeTruthy();
    expect(screen.queryByText("Team screen")).toBeNull();
    expect(screen.queryByText("Password screen")).toBeNull();
  });

  it("opens the screen named in the address, or the page's own section", () => {
    params = new URLSearchParams("section=team");
    const { unmount } = render(<WorkspaceSettings />);
    expect(screen.getByText("Team screen")).toBeTruthy();
    expect(screen.queryByText("Profile screen")).toBeNull();
    unmount();

    params = new URLSearchParams();
    render(<WorkspaceSettings focusSection="rules-hot-leads" />);
    expect(screen.getByText("Rules hot_leads screen")).toBeTruthy();
  });

  it("switches screens from the menu", () => {
    render(<WorkspaceSettings />);
    fireEvent.click(within(sideNav()).getByText("Password"));
    expect(push).toHaveBeenCalledWith("/settings?section=password", { scroll: false });
  });

  it("folds the business rules away until opened, and hides them from members", () => {
    const { unmount } = render(<WorkspaceSettings />);
    const toggle = within(sideNav()).getByRole("button", { name: /Business rules/ });
    expect(within(sideNav()).getByText("Sensitive")).toBeTruthy();
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(within(sideNav()).queryByText("Hot leads & scoring")).toBeNull();
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(within(sideNav()).getByText("Hot leads & scoring")).toBeTruthy();
    fireEvent.click(toggle);
    expect(within(sideNav()).queryByText("Hot leads & scoring")).toBeNull();
    unmount();

    isMember = true;
    params = new URLSearchParams("section=rules-hot-leads");
    render(<WorkspaceSettings />);
    expect(within(sideNav()).queryByRole("button", { name: /Business rules/ })).toBeNull();
    expect(screen.queryByText("Rules hot_leads screen")).toBeNull();
    expect(screen.getByText("Profile screen")).toBeTruthy();
  });

  it("opens the business rules group when one of its screens is open", () => {
    params = new URLSearchParams("section=rules-intake");
    render(<WorkspaceSettings />);
    expect(
      within(sideNav())
        .getByRole("button", { name: /Business rules/ })
        .getAttribute("aria-expanded"),
    ).toBe("true");
    expect(within(sideNav()).getByText("Lead intake & routing").closest("a")?.getAttribute("aria-current")).toBe("page");
  });

  it("asks before leaving a screen with unsaved changes", () => {
    profileDirty = true;
    render(<WorkspaceSettings />);
    fireEvent.click(within(sideNav()).getByText("Team"));
    expect(push).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Stay and keep editing" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(push).not.toHaveBeenCalled();

    fireEvent.click(within(sideNav()).getByText("Team"));
    act(() => {
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Leave and discard" }));
    });
    expect(push).toHaveBeenCalledWith("/settings?section=team", { scroll: false });
  });
});

describe("business rule screens", () => {
  it("has a screen for every group in the backend settings registry", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { RULE_SECTIONS } = await import("./workspace-settings");
    const php = readFileSync(join(process.cwd(), "backend/app/Support/Settings/SettingsRegistry.php"), "utf8");
    const groups = [...php.matchAll(/^ {16}'id' => '([a-z_]+)',/gm)].map((m) => m[1]);

    expect(groups.length).toBeGreaterThan(5);
    expect(groups.filter((g) => !RULE_SECTIONS.some((s) => s.group === g))).toEqual([]);
  });
});
