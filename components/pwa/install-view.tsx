"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Smartphone } from "lucide-react";
import { usePwaInstall } from "@/hooks/use-pwa-install";
import { isPhoneDevice } from "@/lib/pwa/device";
import { getMobileInstallUrl } from "@/lib/pwa/app-url";
import { InstallQrCode } from "@/components/pwa/install-qr-code";
import { IosInstallSteps } from "@/components/pwa/ios-install-steps";

/**
 * /install — device-aware install page.
 * Phone: native install button (Android) or Add to Home Screen steps (iOS).
 * Desktop/tablet: QR code that opens this page on a phone.
 */
export function InstallView() {
  const { ready, isInstalled, canPrompt, isIos, promptInstall } = usePwaInstall();
  const [isPhone, setIsPhone] = useState<boolean | null>(null);
  const [installUrl, setInstallUrl] = useState("");
  const [autoPrompted, setAutoPrompted] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only device info
    setIsPhone(isPhoneDevice() || isIos);
    setInstallUrl(getMobileInstallUrl());
  }, [isIos]);

  // Arriving from the landing page with ?install=true fires the native prompt right away.
  useEffect(() => {
    if (!canPrompt || autoPrompted) return;
    if (new URLSearchParams(window.location.search).get("install") !== "true") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot auto prompt
    setAutoPrompted(true);
    void promptInstall();
  }, [canPrompt, autoPrompted, promptInstall]);

  return (
    <div className="p23-mobile-canvas flex min-h-screen flex-col items-center justify-center px-6 py-12 text-white">
      <div className="w-full max-w-md text-center">
        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-[26px] border border-[#75ADAF]/30 bg-[#75ADAF]/10">
          <Image unoptimized src="/icons/icon-192.png?v=5" alt="" width={52} height={52} priority />
        </div>
        <p className="mt-6 text-[11px] font-bold uppercase tracking-[0.16em] text-[#75ADAF]">P23 Marketing Engine</p>
        <h1 className="mt-2 text-[26px] font-bold leading-tight">Take P23 with you</h1>
        <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-white/65">
          Leads, buying signals and your dashboard, full screen from your phone&apos;s home screen.
        </p>

        <div className="mt-8 rounded-3xl border border-white/10 bg-white/[0.04] p-6 text-left backdrop-blur">
          {!ready || isPhone === null ? (
            <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-[#75ADAF] border-t-transparent" />
          ) : isInstalled ? (
            <div className="flex flex-col items-center gap-4 text-center">
              <CheckCircle2 size={32} className="text-[#75ADAF]" />
              <p className="text-sm text-white/80">The app is installed on this device.</p>
              <Link href="/dashboard" className="p23-btn-teal w-full">
                Open the app <ArrowRight size={16} />
              </Link>
            </div>
          ) : isPhone ? (
            canPrompt ? (
              <div className="flex flex-col gap-3">
                <button type="button" onClick={() => void promptInstall()} className="p23-btn-teal w-full">
                  <Smartphone size={16} /> Install the app
                </button>
                <p className="text-center text-xs text-white/50">Free. No app store needed.</p>
              </div>
            ) : isIos ? (
              <div>
                <p className="mb-4 text-sm font-semibold">Install from Safari in three taps:</p>
                <IosInstallSteps />
              </div>
            ) : (
              <p className="text-sm leading-relaxed text-white/75">
                Open your browser menu (⋮) and choose <span className="font-semibold text-white">Install app</span> or{" "}
                <span className="font-semibold text-white">Add to Home screen</span>.
              </p>
            )
          ) : (
            <div className="flex flex-col items-center gap-5 text-center">
              {installUrl ? <InstallQrCode value={installUrl} /> : null}
              <div className="space-y-1.5 text-sm text-white/75">
                <p>Scan with your phone&apos;s camera,</p>
                <p>then tap <span className="font-semibold text-white">Install</span> or <span className="font-semibold text-white">Add to Home Screen</span>.</p>
              </div>
            </div>
          )}
        </div>

        <Link
          href="/dashboard"
          className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-[#75ADAF] hover:underline"
        >
          Continue in the browser <ArrowRight size={14} />
        </Link>
      </div>
    </div>
  );
}
