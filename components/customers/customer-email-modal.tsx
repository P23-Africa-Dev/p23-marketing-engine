"use client";

import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { ComposeEmailPanel } from "@/components/crm/email/compose-email-panel";
import { useSendLeadEmail, useUploadEmailAttachment } from "@/hooks/use-crm-emails";
import { useEmailAccounts } from "@/hooks/use-email-accounts";

type CustomerEmailModalProps = {
  /** The customer's CRM deal the email is logged on (CRM email is deal-bound). */
  leadId: number;
  customerName: string;
  contactName: string;
  contactEmail: string;
  onClose: () => void;
  onSent: () => void;
};

/**
 * Emails a customer contact through the CRM mailbox, so the message is sent
 * from the user's connected account, threaded on the customer's deal, and
 * replies flow back into the customer's timeline and health.
 */
export function CustomerEmailModal({ leadId, customerName, contactName, contactEmail, onClose, onSent }: CustomerEmailModalProps) {
  const accounts = useEmailAccounts();
  const send = useSendLeadEmail(leadId, undefined, "/admin", { onSuccess: () => onSent() });
  const upload = useUploadEmailAttachment(leadId, undefined, "/admin");
  const active = accounts.data?.filter((a) => a.status === "active") ?? [];

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-[#041014]/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Email ${contactName}`}
      data-testid="customer-email-modal"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-[22px] bg-white border border-[#09232d]/12 shadow-2xl p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-[#070b16]">
            Email {contactName} · {customerName}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        {send.isError && (
          <p className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {send.error instanceof Error ? send.error.message : "The email could not be sent."}
          </p>
        )}
        <ComposeEmailPanel
          leadId={leadId}
          leadName={contactName}
          leadEmail={contactEmail}
          connectedAccountEmail={active.find((a) => a.is_default)?.email ?? active[0]?.email ?? null}
          emailAccounts={accounts.data}
          isSending={send.isPending}
          onSend={(payload) => send.mutate(payload)}
          onClose={onClose}
          onUploadAttachment={async (file) => upload.mutateAsync(file)}
        />
      </div>
    </div>,
    document.body
  );
}
