import { http, HttpResponse } from "msw";
import { withLatency } from "../utils/latency";

// Demo mode has no WhatsApp number: report "not connected" so the UI stays quiet.
const status = {
  configured: false,
  can_manage: true,
  number: null,
  greeting_enabled: false,
  paused: false,
  paused_reason: null,
  stats: { welcomes_today: 0, welcomes_7d: 0, replies_7d: 0 },
  unread: 0,
};

const settings = {
  configured: false,
  can_manage: true,
  greeting_enabled: false,
  greeting_template_id: null,
  greeting_variable_map: {},
  greeting_sources: ["contact_submissions"],
  notify_rep_on_reply: true,
  paused: false,
  paused_reason: null,
  starter_template_name: "p23_enquiry_received",
  templates: [],
  variable_fields: [],
  sources: [],
};

export const whatsappHandlers = [
  http.get("*/whatsapp/status", async () => {
    await withLatency();
    return HttpResponse.json({ success: true, data: status });
  }),
  http.get("*/whatsapp/settings", async () => {
    await withLatency();
    return HttpResponse.json({ success: true, data: settings });
  }),
  http.get("*/whatsapp/conversations", async () => {
    await withLatency();
    return HttpResponse.json({
      success: true,
      data: { items: [], pagination: { page: 1, has_more: false, total: 0 }, unread: 0 },
    });
  }),
  http.get("*/crm/leads/:id/whatsapp", async () => {
    await withLatency();
    return HttpResponse.json({
      success: true,
      data: { configured: false, phone: null, phone_valid: false, lead_fields: {}, thread: null },
    });
  }),
];
