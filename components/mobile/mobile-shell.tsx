"use client";

import { useEffect } from "react";
import { BottomNav } from "@/components/mobile/bottom-nav";

/**
 * App shell for the phone PWA: dark P23 gradient canvas, centred max-w-md
 * column, safe areas, and the bottom navigation (Factory layout pattern).
 */
export function MobileShell({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("p23-has-bottom-nav");
    return () => html.classList.remove("p23-has-bottom-nav");
  }, []);

  return (
    <div className="p23-mobile-canvas flex min-h-[100dvh] flex-col">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col pb-[calc(104px+env(safe-area-inset-bottom))]">
        {children}
      </div>
      <BottomNav />
    </div>
  );
}
