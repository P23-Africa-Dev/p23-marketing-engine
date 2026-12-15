"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Trash2, X, XCircle } from "lucide-react";

export type ConfirmTone = "positive" | "warning" | "danger";

const TONES = {
  positive: {
    icon: CheckCircle2,
    eyebrow: "Confirm action",
    ring: "bg-[#2ae9c9]/18 border-[#2ae9c9]/35",
    iconClass: "text-[#2ae9c9]",
    button: "bg-[#2ae9c9] hover:bg-[#49f0d5] text-[#022228] shadow-[0_6px_16px_-4px_rgba(42,233,201,0.45)]",
  },
  warning: {
    icon: XCircle,
    eyebrow: "Please confirm",
    ring: "bg-amber-400/18 border-amber-300/35",
    iconClass: "text-amber-300",
    button: "bg-amber-500 hover:bg-amber-600 text-white",
  },
  danger: {
    icon: Trash2,
    eyebrow: "Destructive action",
    ring: "bg-rose-500/20 border-rose-400/35",
    iconClass: "text-rose-300",
    button: "bg-rose-600 hover:bg-rose-700 text-white",
  },
} as const;

/**
 * Confirmation dialog for Legacy actions that change the P23 Africa website.
 * Strictly fixed header & footer with scrollable middle body if needed.
 */
export function ConfirmActionModal({
  isOpen,
  tone,
  title,
  description,
  confirmLabel,
  busy = false,
  onConfirm,
  onClose,
}: {
  isOpen: boolean;
  tone: ConfirmTone;
  title: string;
  description: string;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const t = TONES[tone];
  const Icon = t.icon;

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen, busy, onClose]);

  // Portal to <body> so it always sits above SlideOverDrawer (also portaled).
  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div
          data-pwa-modal="confirm"
          className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center sm:p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-action-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !busy && onClose()}
            className="fixed inset-0 bg-[#021920]/70 backdrop-blur-[4px]"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 14 }}
            transition={{ type: "spring", duration: 0.28 }}
            className="relative z-10 flex max-h-[88dvh] w-full max-w-[440px] flex-col overflow-hidden rounded-t-[26px] sm:rounded-[26px] bg-white border border-[#09232d]/12 shadow-[0_28px_72px_-12px_rgba(2,24,30,0.48)]"
          >
            {/* Fixed Header */}
            <div
              className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 text-white border-b border-white/10"
              style={{
                background:
                  "radial-gradient(70% 130% at 90% 0%, rgba(42, 233, 201, 0.14) 0%, transparent 65%), linear-gradient(135deg, #071e24 0%, #09232d 60%, #123e4c 100%)",
              }}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border ${t.ring}`}>
                  <Icon size={18} className={t.iconClass} />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-[#2ae9c9]">
                    {t.eyebrow}
                  </p>
                  <h3 id="confirm-action-title" className="text-[15.5px] font-bold text-white leading-snug">
                    {title}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={onClose}
                aria-label="Close"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white/80 hover:bg-white/20 hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain legacy-scroll bg-[#f8fafb] px-5 py-5">
              <p className="text-[13.5px] text-[#334155] leading-relaxed">{description}</p>
            </div>

            {/* Fixed Footer */}
            <div className="shrink-0 flex items-center justify-end gap-2.5 border-t border-[#09232d]/[0.08] bg-white px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="flex-1 sm:flex-none px-4 py-2.5 rounded-full border border-[#09232d]/14 bg-white hover:bg-[#f0f6f8] text-[#09232d] text-[12.5px] font-semibold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onConfirm}
                disabled={busy}
                className={`flex-1 sm:flex-none px-5 py-2.5 rounded-full text-[12.5px] font-bold transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${t.button}`}
              >
                {busy ? "Working…" : confirmLabel}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
