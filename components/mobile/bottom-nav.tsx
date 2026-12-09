"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { Home, LayoutGrid, Radar, Sparkles, Users, type LucideIcon } from "lucide-react";

type Tab = { id: string; label: string; href: string; icon: LucideIcon; match: (path: string) => boolean };

export const MOBILE_TABS: Tab[] = [
  { id: "home", label: "Home", href: "/dashboard", icon: Home, match: (p) => p === "/dashboard" || p === "/" },
  { id: "leads", label: "Leads", href: "/crm/leads", icon: Users, match: (p) => p.startsWith("/crm") },
  { id: "signals", label: "Signals", href: "/social-listening", icon: Radar, match: (p) => p.startsWith("/social-listening") },
  { id: "smart", label: "Smart Leads", href: "/smart-leads", icon: Sparkles, match: (p) => p.startsWith("/smart-leads") },
  { id: "more", label: "More", href: "/more", icon: LayoutGrid, match: (p) => p.startsWith("/more") },
];

/**
 * Factory-style wavy bottom navigation, re-drawn in P23 colours with five tabs.
 * The URL stays un-prefixed (proxy.ts rewrites to /m/*), so matching uses the real path.
 */
export function BottomNav() {
  const pathname = usePathname() ?? "";
  const router = useRouter();
  const path = pathname.replace(/^\/m(?=\/|$)/, "") || "/";
  const activeIndex = Math.max(0, MOBILE_TABS.findIndex((tab) => tab.match(path)));

  useEffect(() => {
    MOBILE_TABS.forEach((tab) => router.prefetch(tab.href));
  }, [router]);

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-[9999] select-none pb-[env(safe-area-inset-bottom)]"
    >
      <div className="relative mx-auto h-[92px] w-full max-w-md">
        <svg
          className="absolute inset-0 h-full w-full"
          viewBox="0 0 440 110"
          preserveAspectRatio="none"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="p23NavBase" x1="0" y1="0" x2="0" y2="110" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#0b3a44" />
              <stop offset="1" stopColor="#022228" />
            </linearGradient>
            <linearGradient id="p23NavWaveL" x1="0" y1="40" x2="260" y2="110" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#2ae9c9" stopOpacity="0.55" />
              <stop offset="1" stopColor="#14b8a6" stopOpacity="0.15" />
            </linearGradient>
            <linearGradient id="p23NavWaveR" x1="440" y1="30" x2="180" y2="110" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#0d9488" stopOpacity="0.6" />
              <stop offset="1" stopColor="#143028" stopOpacity="0.2" />
            </linearGradient>
          </defs>
          <rect y="18" width="440" height="92" fill="url(#p23NavBase)" />
          <path
            d="M0 30C40 18 70 40 110 32C150 24 175 12 220 22C265 32 290 44 330 34C370 24 405 14 440 26V110H0Z"
            fill="url(#p23NavWaveL)"
          />
          <path
            d="M0 44C50 34 95 52 150 44C205 36 240 28 290 38C340 48 390 46 440 36V110H0Z"
            fill="url(#p23NavWaveR)"
          />
          <path d="M0 30C40 18 70 40 110 32C150 24 175 12 220 22C265 32 290 44 330 34C370 24 405 14 440 26" stroke="#2ae9c9" strokeOpacity="0.35" strokeWidth="1.2" />
        </svg>

        <ul className="absolute inset-0 grid grid-cols-5">
          {MOBILE_TABS.map((tab, i) => {
            const active = i === activeIndex;
            const Icon = tab.icon;
            return (
              <li key={tab.id} className="relative">
                <Link
                  href={tab.href}
                  prefetch
                  aria-label={tab.label}
                  aria-current={active ? "page" : undefined}
                  className="group absolute inset-0 flex flex-col items-center justify-start gap-1 pt-[18px] outline-none transition-transform active:scale-90"
                >
                  <span
                    className={`flex h-12 w-12 items-center justify-center rounded-full transition-all duration-200 group-focus-visible:ring-2 group-focus-visible:ring-white ${
                      active
                        ? "bg-[#2ae9c9] shadow-[0_8px_20px_-6px_rgba(42,233,201,0.7)]"
                        : "bg-white/[0.07]"
                    }`}
                  >
                    <Icon size={22} strokeWidth={active ? 2.4 : 1.9} className={active ? "text-[#022228]" : "text-white/75"} />
                  </span>
                  <span className={`text-[10px] font-semibold tracking-wide ${active ? "text-[#2ae9c9]" : "text-white/55"}`}>
                    {tab.label}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}
