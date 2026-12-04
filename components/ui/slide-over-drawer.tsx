"use client";

import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

type SlideOverDrawerProps = {
  isOpen: boolean;
  onClose: () => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  headerActions?: ReactNode;
  widthClassName?: string;
  children: ReactNode;
};

export function SlideOverDrawer({
  isOpen,
  onClose,
  title,
  subtitle,
  headerActions,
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
      className="fixed inset-0 z-50 flex justify-end bg-[#022228]/60 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`relative flex h-full w-full ${widthClassName} flex-col bg-white text-[#070b16] shadow-2xl border-l border-[#294f5d]/20`}
        onClick={(e) => e.stopPropagation()}
      >
        {(title || headerActions) && (
          <div className="flex items-start justify-between gap-4 border-b border-gray-100 bg-[#022228] px-6 py-4 text-white shrink-0">
            <div className="min-w-0 flex-1">
              {title}
              {subtitle && <div className="mt-1 text-[12px] text-white/70">{subtitle}</div>}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {headerActions}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close drawer"
                className="rounded-full p-2 text-white/70 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
          </div>
        )}
        <div className="flex-1 overflow-hidden flex flex-col">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
