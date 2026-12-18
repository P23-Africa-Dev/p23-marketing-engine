"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import Image from "next/image";
import { Smartphone, X } from "lucide-react";
import { usePwaInstall } from "@/hooks/use-pwa-install";
import { isPhoneDevice, MOBILE_MAX_WIDTH } from "@/lib/pwa/device";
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

const OPEN_INSTALL = "p23:open-install";
const MOBILE_MEDIA_QUERY = `(max-width: ${MOBILE_MAX_WIDTH}px)`;

function subscribeNarrowViewport(onStoreChange: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mql = window.matchMedia(MOBILE_MEDIA_QUERY);
  mql.addEventListener("change", onStoreChange);
  return () => mql.removeEventListener("change", onStoreChange);
}

function getNarrowViewportSnapshot() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(MOBILE_MEDIA_QUERY).matches;
}

function useIsNarrowViewport() {
  return useSyncExternalStore(
    subscribeNarrowViewport,
    getNarrowViewportSnapshot,
    () => false,
  );
}

export function LoginInstallButton() {
  const { ready, isInstalled, isIos, canPrompt, promptInstall } = usePwaInstall();
  const isNarrow = useIsNarrowViewport();
  if (!ready || isInstalled || !(isPhoneDevice() || isIos || isNarrow)) return null;

  return (
    <button
      type="button"
      className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#09232d] px-5 text-sm font-semibold text-white cursor-pointer hover:bg-[#0d3240] transition-colors"
      onClick={() => {
        if (canPrompt) void promptInstall();
        else window.dispatchEvent(new Event(OPEN_INSTALL));
      }}
    >
      <Smartphone size={17} aria-hidden /> Install App
    </button>
  );
}

export function PwaInstallBanner() {
  const pathname = usePathname();
  const { ready, isInstalled, isIos, canPrompt, promptInstall } = usePwaInstall();
  const isNarrow = useIsNarrowViewport();
  const isMobile = isPhoneDevice() || isIos || isNarrow;
  const dialog = useRef<HTMLDialogElement>(null);
  const [accepted, setAccepted] = useState(false);

  useEffect(() => {
    const modal = dialog.current;
    if (!modal || !ready || isInstalled || accepted || !isMobile || pathname === "/install")
      return;
    const open = () => {
      if (!modal.open) modal.showModal();
    };
    // A manual request remains available even after dismissing the automatic prompt.
    window.addEventListener(OPEN_INSTALL, open);
    const timer =
      !isSnoozed() && (pathname === "/login" || canPrompt || isIos)
        ? window.setTimeout(open, 1500)
        : undefined;
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(OPEN_INSTALL, open);
      if (modal.open) modal.close();
    };
  }, [ready, isInstalled, accepted, isMobile, canPrompt, isIos, pathname]);

  function dismiss() {
    snooze();
    dialog.current?.close();
  }

  async function install() {
    if (await promptInstall()) setAccepted(true);
    else dismiss();
  }

  return (
    <dialog
      ref={dialog}
      aria-label="Install P23 Marketing Engine"
      onCancel={dismiss}
      onClick={(e) => {
        if (e.target === dialog.current) dismiss();
      }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md rounded-3xl bg-[#09232d] text-white shadow-2xl backdrop:bg-black/50"
    >
      <div className="relative flex flex-col gap-4 p-5">
        <button
          type="button"
          onClick={dismiss}
          aria-label="Close"
          className="absolute right-2 top-2 p-3 text-white/70"
        >
          <X size={18} />
        </button>
        <div className="flex items-center gap-3 pr-6">
          <Image
            src="/icons/icon-192.png?v=5"
            unoptimized
            alt="P23 Africa"
            width={52}
            height={52}
            className="rounded-xl"
          />
          <h2 className="font-bold">Install P23 Marketing Engine</h2>
        </div>
        <p className="text-sm text-white/80">Open your dashboard and leads directly from your home screen.</p>
        {!canPrompt &&
          (isIos ? (
            <IosInstallSteps />
          ) : (
            <p className="text-sm text-white/80">
              Open your browser menu (⋮) and choose <strong>Install app</strong> or{" "}
              <strong>Add to Home screen</strong>.
            </p>
          ))}
        <div className="flex gap-3">
          <button
            type="button"
            onClick={dismiss}
            className="h-11 flex-1 rounded-full border border-white/25 text-sm font-semibold"
          >
            Maybe later
          </button>
          {canPrompt && (
            <button
              type="button"
              onClick={install}
              className="h-11 flex-1 rounded-full bg-[#2ae9c9] text-sm font-bold text-[#09232d]"
            >
              Install App
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
