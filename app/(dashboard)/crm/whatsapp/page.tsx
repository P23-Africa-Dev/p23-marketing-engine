import { Suspense } from "react";
import { WhatsAppInbox } from "@/components/crm/whatsapp/whatsapp-inbox";

export default function CrmWhatsAppPage() {
  return (
    <Suspense fallback={null}>
      <WhatsAppInbox />
    </Suspense>
  );
}
