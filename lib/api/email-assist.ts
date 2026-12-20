"use client";

import { apiRequest } from "./crm-module-request";

export type EmailAssistRequest = {
  mode: "enhance" | "regenerate";
  lead_id?: number | null;
  subject?: string;
  body_text?: string;
  /** Tone and what to do, in plain words. */
  user_note?: string;
};

export type EmailAssistDraft = { subject: string; body_text: string };

/** Enhance or regenerate an email draft with the Marketing Engine's AI. */
export async function assistEmailDraft(payload: EmailAssistRequest): Promise<EmailAssistDraft> {
  const res = await apiRequest<EmailAssistDraft>({ method: "POST", path: "/crm/emails/assist", body: payload });
  return res.data;
}
