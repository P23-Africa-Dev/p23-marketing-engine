"use client";

import { useEffect } from "react";
import { BottomNav } from "@/components/mobile/bottom-nav";

/**
 * App shell for the phone PWA — Factory agent shell: flat #0A1D25 canvas,
 * full-height column, pb-[100px] so content clears the bottom nav.
 */
export function MobileShell({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("p23-has-bottom-nav");
    return () => html.classList.remove("p23-has-bottom-nav");
  }, []);

  return (
    <div className="p23-mobile-canvas flex min-h-[100dvh] flex-col select-none">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col pb-[calc(112px+env(safe-area-inset-bottom))]">
        {children}
      </div>
      <BottomNav />
    </div>
  );
}
