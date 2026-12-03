import { Suspense } from "react";
import { CrmSubNav } from "@/components/crm/crm-sub-nav";
import { LeadProfileDrawer } from "@/components/crm/lead-profile-drawer";

export default function CrmLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col min-h-screen">
      <CrmSubNav />
      <div className="flex-1">{children}</div>
      <Suspense fallback={null}>
        <LeadProfileDrawer />
      </Suspense>
    </div>
  );
}
