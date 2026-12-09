"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";
import { Smartphone, X } from "lucide-react";
import { usePwaInstall } from "@/hooks/use-pwa-install";
import { isPhoneDevice } from "@/lib/pwa/device";
import { IosInstallSteps } from "@/components/pwa/ios-install-steps";

const DISMISS_KEY = "p23-install-banner-dismissed-until";
const DISMISS_COUNT_KEY = "p23-install-banner-dismiss-count";
const SESSION_DISMISS_KEY = "p23-install-banner-dismissed";
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function isSnoozed(): boolean {
  try {
    if (sessionStorage.getItem(SESSION_DISMISS_KEY) === "1") return true;
    return Number(localStorage.getItem(DISMISS_KEY) || 0) > Date.now();
  } catch {
    return false;
  }
}

function snooze() {
  try {
    sessionStorage.setItem(SESSION_DISMISS_KEY, "1");
    const count = Number(localStorage.getItem(DISMISS_COUNT_KEY) || 0) + 1;
    localStorage.setItem(DISMISS_COUNT_KEY, String(count));
    // After the second "Maybe later", stay quiet for a week.
    if (count >= 2) localStorage.setItem(DISMISS_KEY, String(Date.now() + WEEK_MS));
  } catch {
    // ignore storage errors
  }
}

/**
 * Install prompt for phones (Factory-style bottom card, P23 colours).
 * Android/Chrome: one-tap install. iOS Safari: Add to Home Screen steps.
 */
export function PwaInstallBanner() {
  const pathname = usePathname();
  const { ready, isInstalled, canPrompt, needsIosInstructions, promptInstall } = usePwaInstall();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!ready) return;
    const eligible =
      isPhoneDevice() &&
      !isInstalled &&
      !isSnoozed() &&
      !pathname?.startsWith("/install") &&
      (canPrompt || needsIosInstructions);
    // Give the page a moment before sliding the card in.
    const timer = window.setTimeout(() => setVisible(eligible), eligible ? 1500 : 0);
    return () => window.clearTimeout(timer);
  }, [ready, isInstalled, canPrompt, needsIosInstructions, pathname]);

  function dismiss() {
    snooze();
    setVisible(false);
  }

  async function install() {
    const accepted = await promptInstall();
    if (accepted) setVisible(false);
  }

  return (
    <AnimatePresence>
      {visible ? (
        <div className="p23-install-banner pointer-events-none fixed inset-x-0 bottom-0 z-[10040] flex justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <motion.div
            role="dialog"
            aria-label="Install P23 Marketing Engine"
            initial={{ opacity: 0, y: 100, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 100, scale: 0.95 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-auto relative flex w-full max-w-md flex-col gap-4 overflow-hidden rounded-3xl border border-white/10 bg-[#022228]/95 p-5 text-white shadow-2xl backdrop-blur-xl"
          >
            <div className="pointer-events-none absolute -left-24 -top-24 h-48 w-48 rounded-full bg-[#2ae9c9]/10 blur-3xl" />
            <button
              type="button"
              onClick={dismiss}
              aria-label="Close"
              className="absolute right-3 top-3 rounded-full p-2 text-white/50 transition-colors hover:bg-white/5 hover:text-white"
            >
              <X size={16} />
            </button>

            <div className="flex items-start gap-4 pr-8">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-gradient-to-tr from-[#09353f] to-[#022228] shadow-md">
                <Image src="/brand/p23-africa-mark-v2.png" alt="" width={36} height={36} />
              </div>
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-sm font-bold leading-tight">
                  Install P23 Marketing
                  <span className="rounded-full border border-[#2ae9c9]/25 bg-[#2ae9c9]/10 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-[#2ae9c9]">
                    App
                  </span>
                </p>
                <p className="mt-1 text-xs leading-relaxed text-white/60">
                  Add P23 to your home screen for full-screen access to leads, signals and your dashboard.
                </p>
              </div>
            </div>

            <div className="border-t border-white/5" />

            {canPrompt ? (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={dismiss}
                  className="h-11 flex-1 rounded-2xl border border-white/10 text-xs font-semibold text-white/70 transition-all hover:bg-white/5 hover:text-white"
                >
                  Maybe later
                </button>
                <button
                  type="button"
                  onClick={install}
                  className="flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#2ae9c9] to-[#14b8a6] text-xs font-extrabold text-[#022228] shadow-lg shadow-[#2ae9c9]/15 transition-all active:scale-[0.98]"
                >
                  <Smartphone size={14} />
                  Install now
                </button>
              </div>
            ) : (
              <IosInstallSteps />
            )}
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
