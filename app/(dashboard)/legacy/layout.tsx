import type { Metadata } from "next";
import { LegacyAccessGate } from "@/components/legacy/legacy-access";
import { LegacySubNav } from "@/components/legacy/legacy-sub-nav";

export const metadata: Metadata = {
  title: "Legacy · P23 Africa website",
};

export default function LegacyLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="se-workspace min-h-screen flex flex-col">
      <LegacyAccessGate>
        <LegacySubNav />
        <div className="flex-1 p-4 md:p-6 lg:p-8">
          <div className="max-w-350 mx-auto flex flex-col gap-5">{children}</div>
        </div>
      </LegacyAccessGate>
    </div>
  );
}
