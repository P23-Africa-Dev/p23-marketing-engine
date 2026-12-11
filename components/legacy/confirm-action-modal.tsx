"use client";

import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Trash2, XCircle } from "lucide-react";

export type ConfirmTone = "positive" | "warning" | "danger";

const TONES = {
  positive: { icon: CheckCircle2, ring: "bg-[#e6fbf7]", iconClass: "text-[#0b6b5c]", button: "bg-[#2ae9c9] hover:brightness-95 text-[#022228]" },
  warning: { icon: XCircle, ring: "bg-amber-50", iconClass: "text-amber-600", button: "bg-amber-500 hover:bg-amber-600 text-white" },
  danger: { icon: Trash2, ring: "bg-red-50", iconClass: "text-red-500", button: "bg-red-500 hover:bg-red-600 text-white" },
} as const;

/**
 * Confirmation dialog for Legacy actions that change the P23 Africa website.
 * The caller closes it after the async action succeeds.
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

  // Portal to <body> so it always sits above SlideOverDrawer (also portaled).
  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div data-pwa-modal="confirm" className="fixed inset-0 z-[9999] flex items-center justify-center p-4" role="alertdialog" aria-modal="true" aria-labelledby="confirm-action-title">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !busy && onClose()}
            className="fixed inset-0 bg-black/50 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={{ type: "spring", duration: 0.28 }}
            className="relative bg-white border border-gray-100 rounded-3xl p-6 sm:p-8 max-w-[400px] w-full shadow-2xl flex flex-col items-center text-center z-10"
          >
            <div className={`w-14 h-14 rounded-full ${t.ring} flex items-center justify-center mb-5 shrink-0`}>
              <Icon size={24} className={t.iconClass} />
            </div>
            <h3 id="confirm-action-title" className="text-[17px] font-bold text-[#0B1215] mb-2">{title}</h3>
            <p className="text-[13px] text-gray-500 leading-relaxed mb-6">{description}</p>
            <div className="flex gap-3 w-full">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="flex-1 py-3 bg-gray-100 hover:bg-gray-200 text-[#0B1215] rounded-xl text-[13px] font-semibold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onConfirm}
                disabled={busy}
                className={`flex-1 py-3 rounded-xl text-[13px] font-bold shadow-sm transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${t.button}`}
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
