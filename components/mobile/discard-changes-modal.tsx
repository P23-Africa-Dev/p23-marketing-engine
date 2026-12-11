"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle } from "lucide-react";

type DiscardChangesModalProps = {
  open: boolean;
  onKeepEditing: () => void;
  onDiscard: () => void;
};

/**
 * Confirmation modal shown in the PWA when a user tries to dismiss a form modal
 * or bottom sheet that has unsaved input. Because this is itself a confirmation
 * modal, tapping outside or pressing Escape never closes it — the user must
 * explicitly choose "Keep Editing" or "Discard & Close".
 */
export function DiscardChangesModal({ open, onKeepEditing, onDiscard }: DiscardChangesModalProps) {
  const [mounted, setMounted] = useState(false);
  const [shaking, setShaking] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- portal target exists only after mount
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        triggerShake();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);

  function triggerShake() {
    setShaking(false);
    window.requestAnimationFrame(() => setShaking(true));
  }

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {open ? (
        <div
          data-pwa-guard-modal="true"
          data-pwa-modal="confirm"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="p23-discard-title"
          aria-describedby="p23-discard-desc"
          className="fixed inset-0 z-[10090] flex items-center justify-center p-5 text-white"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={(e) => {
              e.stopPropagation();
              triggerShake();
            }}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={
              shaking
                ? { opacity: 1, scale: 1, y: 0, x: [0, -7, 7, -5, 5, 0] }
                : { opacity: 1, scale: 1, y: 0, x: 0 }
            }
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={shaking ? { duration: 0.3 } : { type: "spring", damping: 26, stiffness: 320 }}
            onAnimationComplete={() => {
              if (shaking) setShaking(false);
            }}
            className="relative z-10 flex w-full max-w-[340px] flex-col items-center rounded-[24px] border border-[#477893]/35 bg-[#081e24] p-6 text-center shadow-[0_24px_60px_-12px_rgba(0,0,0,0.85)]"
          >
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/25 bg-amber-400/15 text-amber-300">
              <AlertTriangle size={22} />
            </div>

            <h3 id="p23-discard-title" className="text-[17px] font-bold tracking-tight text-white">
              Discard unsaved changes?
            </h3>
            <p id="p23-discard-desc" className="mt-2 text-[13px] leading-relaxed text-white/65">
              You&apos;ve started filling out this form. Leaving now will clear the details you entered.
            </p>

            <div className="mt-6 flex w-full flex-col gap-2.5">
              <button
                type="button"
                onClick={onKeepEditing}
                className="h-11 w-full rounded-2xl bg-[#2ae9c9] text-[13px] font-bold text-[#022228] transition-colors hover:bg-[#4ff0d4] active:scale-[0.98]"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={onDiscard}
                className="h-11 w-full rounded-2xl border border-rose-500/30 bg-rose-500/15 text-[13px] font-semibold text-rose-300 transition-colors hover:bg-rose-500/25 active:scale-[0.98]"
              >
                Discard &amp; Close
              </button>
            </div>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
