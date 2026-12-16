"use client";

import { useEffect } from "react";
import { BottomNav } from "@/components/mobile/bottom-nav";
import { MobileTopBar } from "@/components/mobile/mobile-top-bar";
import { PwaModalGuard } from "@/components/mobile/pwa-modal-guard";
import { PwaTableEnhancer } from "@/components/mobile/pwa-table-enhancer";

/**
 * Phone PWA shell: the web dashboard surface (.dashboard-shell tokens + the
 * dark workspace gradient set in p23-mobile.css), a slim top bar (back +
 * notifications) instead of the web navbar, and the P23 floating curved-cradle
 * bottom nav. The bottom nav lives inside the shell so web modals (z-50+)
 * stack above it.
 */
export function MobileShell({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("p23-has-bottom-nav");
    return () => html.classList.remove("p23-has-bottom-nav");
  }, []);

  return (
    <div className="dashboard-shell p23-mobile-app flex min-h-[100dvh] flex-col">
      <MobileTopBar />
      <main className="w-full min-w-0 flex-1 pb-[calc(108px+env(safe-area-inset-bottom))]">
        {children}
      </main>
      <BottomNav />
      <PwaModalGuard />
      <PwaTableEnhancer />
    </div>
  );
}
