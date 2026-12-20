import type { Metadata } from "next";
import { Suspense } from "react";
import { EmailAutomationView } from "@/components/email-automation/email-automation-view";

export const metadata: Metadata = {
  title: "Email Automation | P23 Marketing Engine",
  description:
    "Sequences of follow-up emails sent from your own mailbox to CRM leads, stopped by a reply, an unsubscribe or a lost deal.",
};

export default function EmailAutomationPage() {
  return (
    <Suspense>
      <EmailAutomationView />
    </Suspense>
  );
}
