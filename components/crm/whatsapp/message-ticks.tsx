"use client";

import { AlertCircle, Check, CheckCheck, Clock } from "lucide-react";
import type { WhatsAppMessageStatus } from "@/lib/api/whatsapp";

const LABELS: Record<WhatsAppMessageStatus, string> = {
  queued: "Sending",
  sending: "Sending",
  sent: "Sent",
  delivered: "Delivered",
  read: "Read",
  failed: "Not delivered",
  received: "Received",
};

/** WhatsApp-style delivery ticks for an outgoing message. */
export function MessageTicks({ status }: { status: WhatsAppMessageStatus }) {
  const label = LABELS[status];
  const common = { size: 14, "aria-label": label, role: "img" as const };

  switch (status) {
    case "queued":
    case "sending":
      return <Clock {...common} size={12} className="text-gray-400" />;
    case "sent":
      return <Check {...common} className="text-gray-400" />;
    case "delivered":
      return <CheckCheck {...common} className="text-gray-400" />;
    case "read":
      return <CheckCheck {...common} className="text-[#2E9BF0]" />;
    case "failed":
      return <AlertCircle {...common} size={13} className="text-red-500" />;
    default:
      return null;
  }
}
