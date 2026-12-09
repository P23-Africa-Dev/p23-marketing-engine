import { Suspense } from "react";
import { MobileLeads } from "@/components/mobile/screens/mobile-leads";

export default function MobileCrmPage() {
  return (
    <Suspense fallback={null}>
      <MobileLeads />
    </Suspense>
  );
}
