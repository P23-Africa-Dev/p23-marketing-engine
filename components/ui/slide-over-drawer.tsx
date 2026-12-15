"use client";

import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

type SlideOverDrawerProps = {
  isOpen: boolean;
  onClose: () => void;
  eyebrow?: ReactNode;
  title?: ReactNode;
  subtitle?: ReactNode;
  headerActions?: ReactNode;
  subHeader?: ReactNode;
  footer?: ReactNode;
  widthClassName?: string;
  children: ReactNode;
};

export function SlideOverDrawer({
  isOpen,
  onClose,
  eyebrow,
  title,
  subtitle,
  headerActions,
  subHeader,
  footer,
  widthClassName = "max-w-[960px]",
  children,
}: SlideOverDrawerProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#021920]/65 backdrop-blur-[3px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`relative flex h-[100dvh] w-full ${widthClassName} flex-col overflow-hidden bg-[#f8fafb] text-[#09232d] shadow-[0_24px_72px_-12px_rgba(2,24,30,0.48)] sm:border-l sm:border-[#294f5d]/25`}
        onClick={(e) => e.stopPropagation()}
      >
        {(title || headerActions || eyebrow) && (
          <div
            className="relative overflow-hidden flex items-start justify-between gap-4 border-b border-white/10 px-5 sm:px-6 py-4 text-white shrink-0"
            style={{
              background:
                "radial-gradient(65% 130% at 92% 0%, rgba(42, 233, 201, 0.16) 0%, transparent 65%), linear-gradient(135deg, #071e24 0%, #09232d 58%, #123e4c 100%)",
            }}
          >
            <div className="relative z-10 min-w-0 flex-1">
              {eyebrow && (
                <div className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.15em] text-[#2ae9c9]">
                  {eyebrow}
                </div>
              )}
              {title}
              {subtitle && <div className="mt-1 text-[12px] text-white/75">{subtitle}</div>}
            </div>
            <div className="relative z-10 flex items-center gap-1.5 shrink-0">
              {headerActions}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close drawer"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white/85 hover:bg-white/20 hover:text-white transition-colors cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
          </div>
        )}

        {subHeader && (
          <div className="shrink-0 border-b border-[#09232d]/[0.08] bg-white px-5 sm:px-6 py-3 overflow-x-auto">
            {subHeader}
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-hidden flex flex-col">{children}</div>

        {footer && (
          <div className="shrink-0 border-t border-[#09232d]/[0.08] bg-white px-5 sm:px-6 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-12px_rgba(9,35,45,0.12)]">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
