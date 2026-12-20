"use client";

import { useEffect } from "react";
import "@/lib/pwa/install-prompt-store";
import { PwaInstallBanner } from "@/components/pwa/pwa-install-banner";
import { ViewportModeSync } from "@/components/pwa/viewport-mode-sync";

const MOCKING = process.env.NEXT_PUBLIC_API_MOCKING === "enabled";
const SHOULD_REGISTER =
  !MOCKING &&
  (process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_ENABLE_PWA === "true");

/**
 * Registers the service worker and renders the install banner.
 * Skipped while the MSW demo is enabled (both workers would claim scope "/").
 */
export function PwaRuntime() {
  useEffect(() => {
    if (!SHOULD_REGISTER || !("serviceWorker" in navigator)) return;

    const register = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((error) => {
        console.warn("[pwa] Service worker registration failed:", error);
      });
    };

    if (document.readyState === "complete") {
      register();
    } else {
      window.addEventListener("load", register, { once: true });
    }

    return () => {
      window.removeEventListener("load", register);
    };
  }, []);

  return (
    <>
      <ViewportModeSync />
      <PwaInstallBanner />
    </>
  );
}
