import "./legacy.css";
import type { Metadata } from "next";
import { LegacyAccessGate } from "@/components/legacy/legacy-access";
import { LegacySubNav } from "@/components/legacy/legacy-sub-nav";

export const metadata: Metadata = {
  title: "Back Office · P23 Africa website",
};

export default function LegacyLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="legacy-workspace min-h-[calc(100vh-76px)]">
      <LegacyAccessGate>
        <LegacySubNav />
        <div className="legacy-content flex flex-col gap-4 md:gap-5">{children}</div>
      </LegacyAccessGate>
    </div>
  );
}
