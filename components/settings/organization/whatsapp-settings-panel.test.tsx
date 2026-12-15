import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WhatsAppSettings, WhatsAppStatus } from "@/lib/api/whatsapp";
import { mappedField, previewGreeting, WhatsAppSettingsPanel } from "./whatsapp-settings-panel";

const mutate = vi.fn();
let settings: WhatsAppSettings;
let status: WhatsAppStatus;

vi.mock("@/hooks/use-whatsapp", () => ({
  useWhatsAppStatus: () => ({ data: status }),
  useWhatsAppSettings: () => ({ data: settings, isLoading: false }),
  useUpdateWhatsAppSettings: () => ({ mutate, isPending: false }),
  useWhatsAppTemplateActions: () => ({
    sync: { mutate: vi.fn(), isPending: false },
    createStarter: { mutate: vi.fn(), isPending: false },
  }),
}));

vi.mock("@/components/settings/settings-section-card", () => ({
  SettingsSectionCard: ({ children, title }: { children: React.ReactNode; title: string }) => (
    <section aria-label={title}>{children}</section>
  ),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function baseSettings(overrides: Partial<WhatsAppSettings> = {}): WhatsAppSettings {
  return {
    configured: true,
    can_manage: true,
    greeting_enabled: false,
    greeting_template_id: 7,
    greeting_variable_map: {},
    greeting_sources: ["contact_submissions"],
    notify_rep_on_reply: true,
    paused: false,
    paused_reason: null,
    starter_template_name: "p23_enquiry_received",
    templates: [
      {
        id: 7,
        name: "p23_enquiry_received",
        language: "en",
        category: "UTILITY",
        status: "APPROVED",
        body: "Hi {{1}}, thanks for contacting P23 Africa about {{2}}.",
        buttons: ["Yes, chat here"],
        variable_count: 2,
        sendable: true,
        rejected_reason: null,
      },
    ],
    variable_fields: [
      { key: "first_name", label: "First name", sample: "Ama" },
      { key: "company", label: "Company", sample: "Acme Ltd" },
      { key: "enquiry_topic", label: "What they asked about", sample: "market entry" },
    ],
    sources: [{ key: "contact_submissions", label: "Contact form" }],
    ...overrides,
  };
}

describe("WhatsAppSettingsPanel", () => {
  beforeEach(() => {
    mutate.mockReset();
    settings = baseSettings();
    status = {
      configured: true,
      can_manage: true,
      number: {
        display_phone_number: "+234 800 000 0000",
        verified_name: "P23 Africa",
        quality_rating: "GREEN",
        messaging_limit_tier: "TIER_1K",
        error: null,
      },
      greeting_enabled: false,
      paused: false,
      paused_reason: null,
      stats: { welcomes_today: 3, welcomes_7d: 12, replies_7d: 1 },
      unread: 0,
    };
  });

  it("shows the number, a live preview and the stats", () => {
    render(<WhatsAppSettingsPanel />);
    expect(screen.getByText("+234 800 000 0000")).toBeTruthy();
    expect(screen.getByText("Quality green")).toBeTruthy();
    expect(screen.getByText(/Hi Ama, thanks for contacting P23 Africa about market entry\./)).toBeTruthy();
    expect(screen.getByText(/3 welcomes sent today · 12 this week · 1 reply this week/)).toBeTruthy();
  });

  it("turns the welcome on with one switch", () => {
    render(<WhatsAppSettingsPanel />);
    fireEvent.click(screen.getByRole("switch", { name: "Message new website enquiries on WhatsApp" }));
    expect(mutate).toHaveBeenCalledWith({ greeting_enabled: true }, expect.anything());
  });

  it("shows a paused banner with Resume", () => {
    settings = baseSettings({ paused: true, paused_reason: "Meta lowered the number's quality rating" });
    render(<WhatsAppSettingsPanel />);
    expect(screen.getByText(/paused: Meta lowered/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    expect(mutate).toHaveBeenCalledWith({ resume: true }, expect.anything());
  });

  it("is read-only for people who can't manage it", () => {
    settings = baseSettings({ can_manage: false });
    render(<WhatsAppSettingsPanel />);
    const toggle = screen.getByRole("switch", { name: "Message new website enquiries on WhatsApp" }) as HTMLButtonElement;
    expect(toggle.disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Create P23 starter template" })).toBeNull();
  });

  it("offers the starter template when it doesn't exist yet", () => {
    settings = baseSettings({ templates: [], greeting_template_id: null });
    render(<WhatsAppSettingsPanel />);
    expect(screen.getByRole("button", { name: "Create P23 starter template" })).toBeTruthy();
  });

  it("explains how to connect when WhatsApp isn't set up", () => {
    settings = baseSettings({ configured: false });
    render(<WhatsAppSettingsPanel />);
    expect(screen.getByText(/WhatsApp isn't connected/)).toBeTruthy();
  });
});

describe("previewGreeting", () => {
  it("uses the saved field per variable, defaulting to first name then the enquiry", () => {
    expect(mappedField({}, 1)).toBe("first_name");
    expect(mappedField({}, 2)).toBe("enquiry_topic");
    const s = baseSettings({ greeting_variable_map: { "1": "company" } });
    expect(previewGreeting(s, 7)).toBe("Hi Acme Ltd, thanks for contacting P23 Africa about market entry.");
    expect(previewGreeting(s, 999)).toBeNull();
  });
});
