import { Poppins } from "next/font/google";
import { Suspense } from "react";
import { CrmSubNav } from "@/components/crm/crm-sub-nav";
import { LeadProfileDrawer } from "@/components/crm/lead-profile-drawer";

const poppins = Poppins({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--crm-font" });

export default function CrmLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${poppins.variable} flex flex-col min-h-screen`}>
      <CrmSubNav />
      <div className="flex-1">{children}</div>
      <Suspense fallback={null}>
        <LeadProfileDrawer />
      </Suspense>
    </div>
  );
}
