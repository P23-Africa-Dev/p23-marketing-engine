"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Smartphone, X } from "lucide-react";
import { usePwaInstall } from "@/hooks/use-pwa-install";
import { isPhoneDevice } from "@/lib/pwa/device";
import { getMobileInstallUrl } from "@/lib/pwa/app-url";
import { InstallQrCode } from "@/components/pwa/install-qr-code";

type GetAppButtonProps = {
  className?: string;
  label?: string;
  showIcon?: boolean;
};

/**
 * Landing-page "Get the app" entry.
 * Phone: native install prompt when available, otherwise /install (iOS steps).
 * Desktop/tablet: modal with a QR code to open the install page on a phone.
 * Installed: becomes "Open the app".
 */
export function GetAppButton({ className, label = "Get the app", showIcon = true }: GetAppButtonProps) {
  const router = useRouter();
  const { isInstalled, canPrompt, promptInstall } = usePwaInstall();
  const [modalOpen, setModalOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [installUrl, setInstallUrl] = useState("");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- portal + browser-only URL
    setMounted(true);
    setInstallUrl(getMobileInstallUrl());
  }, []);

  if (isInstalled) {
    return (
      <Link href="/dashboard" className={className}>
        {showIcon ? <Smartphone aria-hidden="true" /> : null}
        Open the app
      </Link>
    );
  }

  async function handleClick() {
    if (isPhoneDevice()) {
      if (canPrompt && (await promptInstall())) return;
      router.push("/install?install=true");
      return;
    }
    setModalOpen(true);
  }

  return (
    <>
      <button type="button" onClick={handleClick} className={className}>
        {showIcon ? <Smartphone aria-hidden="true" /> : null}
        {label}
      </button>
      {mounted
        ? createPortal(
            <AnimatePresence>
              {modalOpen ? (
                <motion.div
                  className="fixed inset-0 z-[10050] flex items-center justify-center bg-[#021418]/70 p-4 backdrop-blur-sm"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setModalOpen(false)}
                >
                  <motion.div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="get-app-title"
                    initial={{ opacity: 0, y: 24, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 24, scale: 0.97 }}
                    transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                    onClick={(e) => e.stopPropagation()}
                    className="p23-mobile-canvas relative w-full max-w-sm overflow-hidden rounded-3xl border border-white/10 p-7 text-center text-white shadow-2xl"
                  >
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      aria-label="Close"
                      className="absolute right-3 top-3 rounded-full p-2 text-white/50 hover:bg-white/5 hover:text-white"
                    >
                      <X size={18} />
                    </button>
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#75ADAF]/30 bg-[#75ADAF]/10">
                      <Image unoptimized src="/icons/icon-192.png?v=5" alt="" width={36} height={36} />
                    </div>
                    <h2 id="get-app-title" className="mt-4 text-xl font-bold">
                      Get the P23 app
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-white/65">
                      Scan with your phone&apos;s camera to install P23 Marketing Engine on your home screen.
                    </p>
                    <div className="mt-6 flex justify-center">
                      {installUrl ? <InstallQrCode value={installUrl} size={180} /> : null}
                    </div>
                    <p className="mt-5 text-xs text-white/45">Works on iPhone and Android. No app store needed.</p>
                  </motion.div>
                </motion.div>
              ) : null}
            </AnimatePresence>,
            document.body,
          )
        : null}
    </>
  );
}
