"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, type PanInfo } from "framer-motion";
import { X } from "lucide-react";
import { DiscardChangesModal } from "@/components/mobile/discard-changes-modal";

type BottomSheetProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /**
   * "confirm" locks backdrop clicks, Escape, and swipe-down dismissal so the
   * user must explicitly tap Cancel or Confirm.
   */
  variant?: "default" | "confirm";
  /**
   * Explicitly mark whether a form inside this sheet has unsaved edits.
   * When omitted, BottomSheet automatically tracks input/change events inside
   * its body and prompts before closing on backdrop click / Escape / swipe / X.
   */
  dirty?: boolean;
};

/**
 * Bottom sheet (PWA swipe-up modal pattern): slides up from the bottom,
 * rounded-t-3xl, top grab handle with drag-down to close, close X button,
 * and unsaved-changes / confirmation-lock guards.
 */
export function BottomSheet({
  open,
  onClose,
  title,
  children,
  footer,
  variant = "default",
  dirty,
}: BottomSheetProps) {
  const [mounted, setMounted] = useState(false);
  const [autoDirty, setAutoDirty] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [shaking, setShaking] = useState(false);

  const isConfirm = variant === "confirm";
  const isDirty = dirty ?? autoDirty;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- portal target exists only after mount
    setMounted(true);
  }, []);

  // Reset internal dirty/discard state whenever the sheet opens or closes
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset transient sheet state on open toggle
    setAutoDirty(false);
    setConfirmDiscardOpen(false);
    setShaking(false);
  }, [open]);

  const triggerShake = useCallback(() => {
    setShaking(false);
    window.requestAnimationFrame(() => setShaking(true));
  }, []);

  const requestDismiss = useCallback(() => {
    if (isConfirm) {
      triggerShake();
      return;
    }
    if (isDirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    onClose();
  }, [isConfirm, isDirty, onClose, triggerShake]);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (confirmDiscardOpen) return;
        event.preventDefault();
        requestDismiss();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, confirmDiscardOpen, requestDismiss]);

  function handleDragEnd(_: unknown, info: PanInfo) {
    if (isConfirm) return;
    if (info.offset.y > 100 || info.velocity.y > 500) {
      requestDismiss();
    }
  }

  function handleContentInput(event: React.FormEvent<HTMLDivElement>) {
    if (dirty !== undefined) return;
    const target = event.target;
    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement
    ) {
      setAutoDirty(true);
    }
  }

  if (!mounted) return null;

  return createPortal(
    <>
      <AnimatePresence>
        {open ? (
          <div
            data-pwa-sheet="true"
            data-pwa-modal={isConfirm ? "confirm" : undefined}
            className="fixed inset-0 z-[10060] flex items-end justify-center text-white"
          >
            <motion.div
              className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={requestDismiss}
            />
            <motion.div
              role={isConfirm ? "alertdialog" : "dialog"}
              aria-modal="true"
              aria-label={title}
              className="relative z-10 flex max-h-[90dvh] w-full max-w-md flex-col rounded-t-3xl border-t border-white/10 bg-[#081e24] px-6 pt-3 shadow-[0_-16px_48px_-12px_rgba(0,0,0,0.75)]"
              initial={{ y: "100%" }}
              animate={shaking ? { y: [0, -6, 0, -4, 0] } : { y: 0 }}
              exit={{ y: "100%" }}
              transition={shaking ? { duration: 0.28 } : { type: "spring", damping: 32, stiffness: 320 }}
              onAnimationComplete={() => {
                if (shaking) setShaking(false);
              }}
              drag={isConfirm ? false : "y"}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0, bottom: 0.6 }}
              onDragEnd={handleDragEnd}
            >
              {isConfirm ? (
                <div className="mb-3" />
              ) : (
                <div className="mx-auto mb-3.5 h-1.5 w-11 shrink-0 cursor-grab rounded-full bg-white/25 active:cursor-grabbing" />
              )}

              <div className="mb-4 flex items-center justify-between gap-3">
                <h3 className="min-w-0 truncate text-lg font-bold text-white">{title}</h3>
                {!isConfirm ? (
                  <button
                    type="button"
                    onClick={requestDismiss}
                    aria-label="Close modal"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-white/75 transition hover:bg-white/15 hover:text-white cursor-pointer"
                  >
                    <X size={15} />
                  </button>
                ) : null}
              </div>

              <div
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4"
                onPointerDownCapture={(e) => e.stopPropagation()}
                onInputCapture={handleContentInput}
                onChangeCapture={handleContentInput}
              >
                {children}
              </div>

              {footer ? (
                <div className="pb-[max(1.75rem,env(safe-area-inset-bottom))] pt-3">{footer}</div>
              ) : (
                <div className="pb-[max(1.5rem,env(safe-area-inset-bottom))]" />
              )}
            </motion.div>
          </div>
        ) : null}
      </AnimatePresence>

      <DiscardChangesModal
        open={confirmDiscardOpen}
        onKeepEditing={() => setConfirmDiscardOpen(false)}
        onDiscard={() => {
          setConfirmDiscardOpen(false);
          setAutoDirty(false);
          onClose();
        }}
      />
    </>,
    document.body,
  );
}
