"use client";

import { useRouter } from "next/navigation";
import { ChevronLeft } from "lucide-react";

type MobileHeaderProps = {
  title: string;
  /** Small mint eyebrow above the title (web dashboard style). */
  subtitle?: string;
  /** Show a back button; a string is the fallback route. */
  back?: boolean | string;
  /** Right-hand actions (e.g. Edit pill, delete button). */
  actions?: React.ReactNode;
  /** Optional content in place of the title (e.g. search bar). */
  children?: React.ReactNode;
};

/**
 * Page title row for mobile-only screens. Sits under the web navbar
 * (which carries the logo, notifications and profile) — web heading style:
 * mint uppercase eyebrow + bold white title.
 */
export function MobileHeader({ title, subtitle, back, actions, children }: MobileHeaderProps) {
  const router = useRouter();

  function goBack() {
    if (typeof back === "string" && window.history.length <= 1) {
      router.push(back);
      return;
    }
    router.back();
  }

  return (
    <header className="relative z-10 mb-4 flex items-center justify-between gap-2 px-5 pt-5">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {back ? (
          <button
            type="button"
            onClick={goBack}
            aria-label="Go back"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#294f5d] bg-[#0c2a32] text-white transition-colors hover:border-[#2ae9c9]/60 focus:outline-none"
          >
            <ChevronLeft size={18} />
          </button>
        ) : null}
        {children ?? (
          <div className="min-w-0">
            {subtitle ? (
              <p className="truncate text-[11px] font-bold uppercase tracking-[0.16em] text-[#2ae9c9]">{subtitle}</p>
            ) : null}
            <h1 className="truncate text-[24px] font-bold leading-tight tracking-tight text-white">{title}</h1>
          </div>
        )}
      </div>
      {actions}
    </header>
  );
}
