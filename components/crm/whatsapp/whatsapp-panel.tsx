"use client";

import { Loader2, PhoneMissed, Unplug } from "lucide-react";
import { toast } from "sonner";
import { useLeadWhatsApp, useSendWhatsApp, useWhatsAppSettings } from "@/hooks/use-whatsapp";
import { MutedNote, StartWhatsAppChat, WhatsAppConversationView } from "./whatsapp-conversation";

/** The "WhatsApp" tab of the lead drawer. */
export function WhatsAppPanel({ leadId }: { leadId: number }) {
  const { data, isPending, isError, refetch } = useLeadWhatsApp(leadId);
  const { data: settings } = useWhatsAppSettings();
  const conversationId = data?.thread?.conversation.id ?? null;
  const send = useSendWhatsApp({ conversationId, leadId });
  const templates = settings?.templates ?? [];

  if (isPending && !isError) {
    return (
      <div className="flex flex-1 items-center justify-center py-10 text-gray-400">
        <Loader2 size={18} className="animate-spin" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <MutedNote icon={<Unplug size={14} />}>
        WhatsApp couldn&apos;t be loaded.{" "}
        <button type="button" onClick={() => void refetch()} className="font-semibold text-[#022228] underline cursor-pointer">
          Try again
        </button>
      </MutedNote>
    );
  }

  if (!data.configured) {
    return (
      <MutedNote icon={<Unplug size={14} />}>
        WhatsApp isn&apos;t connected for this workspace yet.
      </MutedNote>
    );
  }

  if (data.thread) {
    return (
      <WhatsAppConversationView
        conversation={data.thread.conversation}
        messages={data.thread.messages}
        hasMore={data.thread.has_more}
        templates={templates}
        leadFields={data.lead_fields}
        sending={send.isPending}
        onSend={(payload) => send.mutateAsync(payload)}
        className="flex-1"
      />
    );
  }

  if (!data.phone) {
    return (
      <MutedNote icon={<PhoneMissed size={14} />}>
        Add a phone number to this lead to message them on WhatsApp.
      </MutedNote>
    );
  }

  if (!data.phone_valid) {
    return (
      <MutedNote icon={<PhoneMissed size={14} />}>
        {data.phone} doesn&apos;t look like a full international number, so it can&apos;t be used on WhatsApp. Add the
        country code to the lead&apos;s phone.
      </MutedNote>
    );
  }

  return (
    <StartWhatsAppChat
      templates={templates}
      leadFields={data.lead_fields}
      sending={send.isPending}
      onStart={async (templateId, variables) => {
        await send.mutateAsync({ type: "template", template_id: templateId, variables });
        toast.success("WhatsApp message queued");
      }}
    />
  );
}
