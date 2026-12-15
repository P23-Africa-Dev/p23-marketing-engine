import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LeadWhatsApp, WhatsAppConversation, WhatsAppMessage, WhatsAppTemplate } from "@/lib/api/whatsapp";
import { renderTemplate } from "@/lib/api/whatsapp";
import { WhatsAppPanel } from "./whatsapp-panel";
import { hoursLeft } from "./whatsapp-conversation";
import { prefillVariables } from "./template-picker";

const mutateAsync = vi.fn();
const markRead = vi.fn();
let leadData: LeadWhatsApp | undefined;

const template: WhatsAppTemplate = {
  id: 7,
  name: "p23_enquiry_received",
  language: "en",
  category: "UTILITY",
  status: "APPROVED",
  body: "Hi {{1}}, thanks for contacting P23 Africa about {{2}}.",
  buttons: ["Yes, chat here", "Book a call"],
  variable_count: 2,
  sendable: true,
  rejected_reason: null,
};

vi.mock("@/hooks/use-whatsapp", () => ({
  useLeadWhatsApp: () => ({ data: leadData, isPending: false, isError: false, refetch: vi.fn() }),
  useWhatsAppSettings: () => ({ data: { templates: [template] } }),
  useSendWhatsApp: () => ({ mutateAsync, isPending: false }),
  useMarkWhatsAppRead: () => ({ mutate: markRead }),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function conversation(overrides: Partial<WhatsAppConversation> = {}): WhatsAppConversation {
  return {
    id: 3,
    wa_id: "2348012345678",
    phone: "+2348012345678",
    name: "Ama Mensah",
    profile_name: "Ama",
    lead: { id: 11, name: "Ama Mensah", company_name: null, status: "new" },
    assigned_user_id: null,
    assignee_name: null,
    reachability: "reachable",
    opted_out: false,
    opt_in_source: "website_form",
    window_open: false,
    window_closes_at: null,
    last_message_preview: "Hello",
    last_message_at: "2026-12-15T10:00:00Z",
    unread_count: 0,
    status: "open",
    ...overrides,
  };
}

const inbound: WhatsAppMessage = {
  id: 1,
  direction: "in",
  type: "text",
  body: "Yes, I'd like to know more",
  template_name: null,
  status: "received",
  error_message: null,
  trigger: null,
  sender_name: null,
  media: null,
  created_at: "2026-12-15T10:00:00Z",
  sent_at: "2026-12-15T10:00:00Z",
  delivered_at: null,
  read_at: null,
};

function withThread(conv: WhatsAppConversation, messages: WhatsAppMessage[] = [inbound]): LeadWhatsApp {
  return {
    configured: true,
    phone: conv.phone,
    phone_valid: true,
    lead_fields: { first_name: "Ama", enquiry_topic: "Market entry" },
    thread: { conversation: conv, messages, has_more: false },
  };
}

describe("WhatsAppPanel", () => {
  beforeEach(() => {
    mutateAsync.mockReset();
    mutateAsync.mockResolvedValue({});
    markRead.mockReset();
  });

  it("shows the reply box while the 24-hour window is open", async () => {
    leadData = withThread(
      conversation({ window_open: true, window_closes_at: new Date(Date.now() + 5 * 3_600_000).toISOString() }),
    );
    render(<WhatsAppPanel leadId={11} />);

    expect(screen.getByText("Yes, I'd like to know more")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("WhatsApp message"), { target: { value: "Happy to help!" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith({ type: "text", body: "Happy to help!" }));
    expect(screen.getByText(/reply freely for 5 more hours/)).toBeTruthy();
  });

  it("offers only an approved template once the window has closed", async () => {
    leadData = withThread(conversation({ window_open: false }));
    render(<WhatsAppPanel leadId={11} />);

    expect(screen.queryByLabelText("WhatsApp message")).toBeNull();
    expect(screen.getByText(/only allows an approved template/)).toBeTruthy();
    // Lead values are filled in and shown in the preview.
    expect(screen.getByText(/Hi Ama, thanks for contacting P23 Africa about Market entry\./)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Send template/ }));
    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith({ type: "template", template_id: 7, variables: ["Ama", "Market entry"] }),
    );
  });

  it("explains when the number is not on WhatsApp and hides every send control", () => {
    leadData = withThread(conversation({ reachability: "not_on_whatsapp" }));
    render(<WhatsAppPanel leadId={11} />);

    expect(screen.getByText(/isn't on WhatsApp/)).toBeTruthy();
    expect(screen.queryByLabelText("WhatsApp message")).toBeNull();
    expect(screen.queryByRole("button", { name: /Send template/ })).toBeNull();
  });

  it("respects an opt-out", () => {
    leadData = withThread(conversation({ opted_out: true, window_open: true }));
    render(<WhatsAppPanel leadId={11} />);

    expect(screen.getByText(/asked not to be messaged/)).toBeTruthy();
    expect(screen.queryByLabelText("WhatsApp message")).toBeNull();
  });

  it("starts a chat with a template when there is none yet", async () => {
    leadData = {
      configured: true,
      phone: "+2348012345678",
      phone_valid: true,
      lead_fields: { first_name: "Ama", enquiry_topic: "your enquiry" },
      thread: null,
    };
    render(<WhatsAppPanel leadId={11} />);

    fireEvent.click(screen.getByRole("button", { name: "Start WhatsApp chat" }));
    fireEvent.click(screen.getByRole("button", { name: /Start chat/ }));
    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith({ type: "template", template_id: 7, variables: ["Ama", "your enquiry"] }),
    );
  });

  it("asks for a phone number when the lead has none", () => {
    leadData = { configured: true, phone: null, phone_valid: false, lead_fields: {}, thread: null };
    render(<WhatsAppPanel leadId={11} />);
    expect(screen.getByText(/Add a phone number/)).toBeTruthy();
  });

  it("says so when WhatsApp isn't connected", () => {
    leadData = { configured: false, phone: null, phone_valid: false, lead_fields: {}, thread: null };
    render(<WhatsAppPanel leadId={11} />);
    expect(screen.getByText(/isn't connected/)).toBeTruthy();
  });

  it("marks unread messages as read when the chat is shown", () => {
    leadData = withThread(conversation({ unread_count: 2 }));
    render(<WhatsAppPanel leadId={11} />);
    expect(markRead).toHaveBeenCalledWith(3);
  });
});

describe("WhatsApp helpers", () => {
  it("fills template variables and leaves missing ones visible", () => {
    expect(renderTemplate("Hi {{1}}, about {{2}}", ["Ama", "Market entry"])).toBe("Hi Ama, about Market entry");
    expect(renderTemplate("Hi {{1}}, about {{ 2 }}", ["Ama", ""])).toBe("Hi Ama, about {{ 2 }}");
  });

  it("prefills the first two variables from the lead", () => {
    expect(prefillVariables(3, { first_name: "Ama", enquiry_topic: "Training" })).toEqual(["Ama", "Training", ""]);
    expect(prefillVariables(0, undefined)).toEqual([]);
  });

  it("counts the hours left in the reply window", () => {
    const now = Date.UTC(2026, 11, 15, 10);
    expect(hoursLeft(new Date(now + 90 * 60_000).toISOString(), now)).toBe(2);
    expect(hoursLeft(new Date(now + 10 * 60_000).toISOString(), now)).toBe(1);
    expect(hoursLeft(new Date(now - 1).toISOString(), now)).toBeNull();
    expect(hoursLeft(null, now)).toBeNull();
  });
});
