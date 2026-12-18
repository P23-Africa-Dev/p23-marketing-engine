import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SocialProvider } from "@/hooks/use-social-accounts";
import { SocialSetupModal } from "./social-setup-modal";

const save = vi.fn();
const remove = vi.fn();
const connect = vi.fn();

vi.mock("@/hooks/use-social-accounts", () => ({
  useSaveSocialApp: () => ({ mutate: save, isPending: false }),
  useRemoveSocialApp: () => ({ mutate: remove, isPending: false }),
  useConnectSocialProvider: () => ({ mutate: connect, isPending: false }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const CALLBACK = "https://api.test/api/v1/social-accounts/oauth/google/callback";
const provider = (o: Partial<SocialProvider> = {}): SocialProvider => ({
  key: "google",
  label: "YouTube",
  platforms: ["youtube"],
  configured: false,
  callbackUrl: CALLBACK,
  source: "none",
  clientId: null,
  hasSecret: false,
  options: {},
  defaults: {},
  check: null,
  scopes: ["https://www.googleapis.com/auth/youtube.readonly", "https://www.googleapis.com/auth/yt-analytics.readonly"],
  ...o,
});

const writeText = vi.fn(() => Promise.resolve());
beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(navigator, { clipboard: { writeText } });
});

describe("SocialSetupModal", () => {
  it("walks through the steps with copyable callback URL and scopes", async () => {
    render(<SocialSetupModal provider={provider()} connectedCount={0} onClose={vi.fn()} />);
    expect(screen.getByText("What Analytics will show")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Next/ }));
    expect(screen.getAllByTestId("setup-step").length).toBeGreaterThanOrEqual(5);
    expect(screen.getByText(CALLBACK)).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Copy Callback (redirect) URL" })[0]);
    expect(writeText).toHaveBeenCalledWith(CALLBACK);
    fireEvent.click(screen.getByRole("button", { name: "Copy Permissions (scopes)" }));
    expect(writeText).toHaveBeenCalledWith(
      "https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/yt-analytics.readonly",
    );

    fireEvent.click(screen.getByRole("button", { name: /Next/ }));
    expect(screen.getByPlaceholderText("Paste the Client ID")).toBeTruthy();
    // Connect waits until keys are saved.
    fireEvent.click(screen.getByRole("button", { name: /Skip for now/ }));
    expect(screen.getByText(/Save the app keys first/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Connect with YouTube/ })).toBeNull();
  });

  it("saves the keys, shows the platform's verdict, then offers Connect", () => {
    save.mockImplementation((_input, opts) => opts.onSuccess({ check: { status: "ok", message: "YouTube accepted the keys." }, message: "YouTube accepted the keys.", reconnect: 0 }));
    render(<SocialSetupModal provider={provider()} connectedCount={0} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /3\. Paste the keys|Paste the keys/ }));

    const submit = screen.getByRole("button", { name: "Save and check" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText("Paste the Client ID"), { target: { value: " 123.apps.googleusercontent.com " } });
    fireEvent.change(screen.getByPlaceholderText("Paste the Client secret"), { target: { value: "GOCSPX-abc" } });
    fireEvent.click(submit);
    expect(save).toHaveBeenCalledWith(
      { provider: "google", client_id: "123.apps.googleusercontent.com", client_secret: "GOCSPX-abc", options: {} },
      expect.anything(),
    );
    expect(screen.getByRole("status").textContent).toContain("YouTube accepted the keys.");

    fireEvent.click(screen.getByRole("button", { name: /Next/ }));
    fireEvent.click(screen.getByRole("button", { name: /Connect with YouTube/ }));
    expect(connect).toHaveBeenCalledWith("google", expect.anything());
  });

  it("shows a refusal in plain words", () => {
    save.mockImplementation((_input, opts) => opts.onError(new Error("YouTube did not recognise these keys.")));
    render(<SocialSetupModal provider={provider()} connectedCount={0} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Paste the keys/ }));
    fireEvent.change(screen.getByPlaceholderText("Paste the Client ID"), { target: { value: "bad" } });
    fireEvent.change(screen.getByPlaceholderText("Paste the Client secret"), { target: { value: "bad" } });
    fireEvent.click(screen.getByRole("button", { name: "Save and check" }));
    expect(screen.getByRole("status").textContent).toContain("did not recognise these keys");
  });

  it("opens saved keys masked, keeps the secret when left blank, warns about reconnects and can remove them", () => {
    render(
      <SocialSetupModal
        provider={provider({ configured: true, source: "settings", clientId: "1234….com", hasSecret: true, updatedBy: "Ada" })}
        connectedCount={2}
        onClose={vi.fn()}
      />,
    );
    // Opens on the key form.
    const saved = screen.getByTestId("saved-keys");
    expect(saved.textContent).toContain("1234….com");
    expect(saved.textContent).toContain("by Ada");
    expect(screen.getByPlaceholderText("Saved: leave blank to keep it")).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText(/Leave blank to keep/), { target: { value: "new-app.apps.googleusercontent.com" } });
    expect(screen.getByText(/2 connected account\(s\) will need Reconnect/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save and check" }));
    expect(save).toHaveBeenCalledWith({ provider: "google", client_id: "new-app.apps.googleusercontent.com", options: {} }, expect.anything());

    fireEvent.click(screen.getByRole("button", { name: /Remove saved keys/ }));
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Remove the saved keys" }));
    expect(remove).toHaveBeenCalledWith("google", expect.anything());
  });

  it("has a guide for every platform, with platform wording for the keys", () => {
    for (const [key, id] of [["meta", "App ID"], ["linkedin", "Client ID"], ["x", "OAuth 2.0 Client ID"], ["tiktok", "Client key"]] as const) {
      const { unmount } = render(<SocialSetupModal provider={provider({ key, label: key })} connectedCount={0} onClose={vi.fn()} />);
      fireEvent.click(screen.getByRole("button", { name: /Paste the keys/ }));
      expect(within(screen.getByRole("dialog")).getByPlaceholderText(`Paste the ${id}`)).toBeTruthy();
      unmount();
    }
  });
});
