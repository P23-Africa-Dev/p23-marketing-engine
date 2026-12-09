"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/store/auth";

function initials(name?: string | null): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "P2";
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : parts[0].slice(0, 2)).toUpperCase();
}

type MobileHeaderProps = {
  title: string;
  eyebrow?: string;
  back?: boolean | string;
  action?: React.ReactNode;
};

/** Sticky screen header: optional back button, eyebrow + title, avatar → More. */
export function MobileHeader({ title, eyebrow, back, action }: MobileHeaderProps) {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);

  return (
    <header className="p23-m-safe-top sticky top-0 z-30 bg-gradient-to-b from-[#022228] via-[#022228]/95 to-transparent px-5 pb-4">
      <div className="flex items-center gap-3">
        {back ? (
          <button
            type="button"
            onClick={() => (typeof back === "string" ? router.push(back) : router.back())}
            aria-label="Back"
            className="-ml-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white active:scale-95"
          >
            <ArrowLeft size={18} />
          </button>
        ) : null}
        <div className="min-w-0 flex-1">
          {eyebrow ? (
            <p className="truncate text-[11px] font-bold uppercase tracking-[0.16em] text-[#2ae9c9]">{eyebrow}</p>
          ) : null}
          <h1 className="truncate text-[24px] font-bold leading-tight tracking-tight">{title}</h1>
        </div>
        {action}
        {!back ? (
          <Link
            href="/more"
            aria-label="Account and more"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#2ae9c9]/40 bg-[#2ae9c9]/10 text-[13px] font-bold text-[#2ae9c9]"
          >
            {initials(user?.name)}
          </Link>
        ) : null}
      </div>
    </header>
  );
}
