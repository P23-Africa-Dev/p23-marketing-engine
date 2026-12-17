"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Home, LayoutGrid, Radar, Sparkles, Users, type LucideIcon } from "lucide-react";

type Tab = {
  id: string;
  label: string;
  shortLabel: string;
  href: string;
  icon: LucideIcon;
  featured?: boolean;
  match: (path: string) => boolean;
};

/**
 * 5-tab floating PWA bottom navigation.
 * Uses the curved-cradle dock + elevated center orb layout with the previous
 * bottom nav's white, lavender (#ECC3FB → #E1DAFA) and cyan (#44AFCD → #E4D5FA) wave background.
 */
export const MOBILE_TABS: Tab[] = [
  {
    id: "home",
    label: "Home",
    shortLabel: "Home",
    href: "/dashboard",
    icon: Home,
    match: (p) => p === "/dashboard" || p === "/",
  },
  {
    id: "leads",
    label: "Leads",
    shortLabel: "Leads",
    href: "/crm/leads",
    icon: Users,
    match: (p) => p.startsWith("/crm"),
  },
  {
    id: "smart",
    label: "Smart Leads",
    shortLabel: "Smart",
    href: "/smart-leads",
    icon: Sparkles,
    featured: true,
    match: (p) => p.startsWith("/smart-leads"),
  },
  {
    id: "signals",
    label: "Signals",
    shortLabel: "Signals",
    href: "/social-listening",
    icon: Radar,
    match: (p) => p.startsWith("/social-listening"),
  },
  {
    id: "more",
    label: "More",
    shortLabel: "More",
    href: "/more",
    icon: LayoutGrid,
    match: (p) => p.startsWith("/more"),
  },
];

const DOCK_HEIGHT = 68;
const CORNER_RADIUS = 26;
const DEFAULT_WIDTH = 382;

/**
 * Builds a single continuous SVG path for the floating pill dock with a
 * concentric curved cradle notch centered at `width / 2` to hug the 54px orb
 * (centered at y = 1.5px, bottom at y = 28.5px, cradle floor at y = 35.5px → uniform ~7px cushion).
 */
function buildDockPath(width: number, height: number, inset = 0): string {
  const w = Math.max(width, 260);
  const h = height;
  const i = inset;
  const r = CORNER_RADIUS - i;
  const cx = w / 2;
  const top = i;
  const bottom = h - i;
  const left = i;
  const right = w - i;
  const notchHalf = 50;
  const shoulder = 34;
  const curve = 32;
  const depth = 35.5 + i * 0.4;

  return [
    `M ${left + r} ${top}`,
    `L ${cx - notchHalf} ${top}`,
    `C ${cx - shoulder} ${top} ${cx - curve} ${depth} ${cx} ${depth}`,
    `C ${cx + curve} ${depth} ${cx + shoulder} ${top} ${cx + notchHalf} ${top}`,
    `L ${right - r} ${top}`,
    `A ${r} ${r} 0 0 1 ${right} ${top + r}`,
    `L ${right} ${bottom - r}`,
    `A ${r} ${r} 0 0 1 ${right - r} ${bottom}`,
    `L ${left + r} ${bottom}`,
    `A ${r} ${r} 0 0 1 ${left} ${bottom - r}`,
    `L ${left} ${top + r}`,
    `A ${r} ${r} 0 0 1 ${left + r} ${top}`,
    "Z",
  ].join(" ");
}

export function BottomNav() {
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const path = pathname.replace(/^\/m(?=\/|$)/, "") || "/";
  // Pages outside the main tabs are reached from More, so More stays highlighted.
  const matched = MOBILE_TABS.findIndex((tab) => tab.match(path));
  const activeIndex = matched >= 0 ? matched : MOBILE_TABS.length - 1;

  const dockRef = useRef<HTMLDivElement>(null);
  const [dockWidth, setDockWidth] = useState(DEFAULT_WIDTH);
  const uid = useId().replace(/:/g, "");

  useEffect(() => {
    MOBILE_TABS.forEach((tab) => router.prefetch(tab.href));
  }, [router]);

  useEffect(() => {
    const el = dockRef.current;
    if (!el) return;

    const measure = () => {
      const next = Math.round(el.getBoundingClientRect().width);
      if (next > 0) setDockWidth(next);
    };

    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const fillPath = buildDockPath(dockWidth, DOCK_HEIGHT, 0);
  const strokePath = buildDockPath(dockWidth, DOCK_HEIGHT, 0.75);
  const dockClipId = `p23DockClip-${uid}`;
  const navLeftGradId = `p23NavL-${uid}`;
  const navRightGradId = `p23NavR-${uid}`;
  const strokeGradId = `p23DockStroke-${uid}`;

  return (
    <nav
      aria-label="Main"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-[35] select-none px-3.5 pb-[max(10px,env(safe-area-inset-bottom))] pt-8"
    >
      <div
        ref={dockRef}
        className="pointer-events-auto relative mx-auto h-[68px] w-full max-w-[420px]"
      >
        {/* Continuous curved-cradle dock clipped around the previous pastel wave background */}
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          viewBox={`0 0 ${dockWidth} ${DOCK_HEIGHT}`}
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          style={{
            filter:
              "drop-shadow(0 14px 28px rgba(2, 16, 22, 0.34)) drop-shadow(0 3px 10px rgba(68, 175, 205, 0.18))",
          }}
        >
          <defs>
            <clipPath id={dockClipId}>
              <path d={fillPath} />
            </clipPath>
            <linearGradient
              id={navLeftGradId}
              x1="-7"
              y1="113.873"
              x2="256.445"
              y2="180.85"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0" stopColor="#ECC3FB" />
              <stop offset="1" stopColor="#E1DAFA" />
            </linearGradient>
            <linearGradient
              id={navRightGradId}
              x1="336.5"
              y1="74.9087"
              x2="161.041"
              y2="140.961"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0" stopColor="#44AFCD" />
              <stop offset="1" stopColor="#E4D5FA" />
            </linearGradient>
            <linearGradient id={strokeGradId} x1="0" y1="0" x2="0" y2={DOCK_HEIGHT} gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#44AFCD" stopOpacity="0.32" />
            </linearGradient>
          </defs>

          <g clipPath={`url(#${dockClipId})`}>
            <rect width={dockWidth} height={DOCK_HEIGHT} fill="#FFFFFF" />
            <svg
              x="0"
              y="0"
              width={dockWidth}
              height={DOCK_HEIGHT}
              viewBox="0 16 440 96"
              preserveAspectRatio="none"
            >
              <path
                d="M-14.339 63.0683L-31.6672 72.636C-38.0421 76.1558 -42 82.8565 -42 90.1385V199.75C-42 232.804 168.667 213.522 274 199.75V91.0538C274 83.296 269.514 76.238 262.489 72.945L238.946 61.9078C233.656 59.4279 227.547 59.385 222.223 61.7902L194.825 74.1671C189.017 76.7909 182.307 76.4896 176.757 73.3558L159.184 63.4325C153.197 60.0519 145.894 59.9832 139.845 63.2506L121.213 73.3146C115.391 76.4594 108.39 76.5209 102.514 73.4791L82.1097 62.9171C76.1751 59.8452 69.0985 59.9401 63.2485 63.1702L44.9504 73.2734C39.2024 76.4471 32.2628 76.5974 26.3829 73.6755L4.2285 62.6662C-1.65144 59.7443 -8.59103 59.8946 -14.339 63.0683Z"
                fill={`url(#${navLeftGradId})`}
              />
              <path
                d="M210.536 87.4457L205.508 85.9473C193.976 82.5099 181.154 85.137 171.143 92.9884C159.91 101.799 153.893 115.848 155.452 129.645L166.521 227.575C169.851 257.034 337.143 213.729 445.497 180.937C464.887 175.069 477.62 155.5 475.362 135.523L468.579 75.5156C466.831 60.0484 456.358 47.6081 441.735 43.6274L437.627 42.5092C426.74 39.5455 414.817 41.6371 404.943 48.2427L395.131 54.8074C384.476 61.9361 371.465 63.7162 360.043 59.6081C347.72 55.1758 333.468 57.7299 322.481 66.1946C311.79 74.4306 298.008 77.1553 285.844 73.2995L283.734 72.6309C271.449 68.7369 257.557 71.5317 246.829 79.9456C236.289 88.2124 222.679 91.065 210.536 87.4457Z"
                fill={`url(#${navRightGradId})`}
              />
            </svg>
          </g>

          <path d={strokePath} stroke={`url(#${strokeGradId})`} strokeWidth="1.25" />
        </svg>

        {/* 5 interactive targets aligned across the dock */}
        <div className="relative z-10 grid h-full grid-cols-5 px-1.5">
          {MOBILE_TABS.map((tab, i) => {
            const isActive = i === activeIndex;
            const Icon = tab.icon;

            if (tab.featured) {
              return (
                <Link
                  key={tab.id}
                  href={tab.href}
                  prefetch
                  aria-label={tab.label}
                  aria-current={isActive ? "page" : undefined}
                  className="group relative flex h-full w-full flex-col items-center justify-end pb-[11px] outline-none focus-visible:ring-2 focus-visible:ring-[#022228] rounded-2xl"
                >
                  {/* Floating mint-lime orb nested cleanly in the curved cradle notch */}
                  <span
                    className={`absolute left-1/2 -top-[25.5px] -translate-x-1/2 flex h-[54px] w-[54px] items-center justify-center rounded-full text-[#022228] transition-all duration-200 group-active:scale-90 ${
                      isActive
                        ? "scale-[1.04] ring-[3px] ring-[#022228]/25"
                        : "hover:scale-[1.03]"
                    }`}
                    style={{
                      background:
                        "linear-gradient(135deg, #2ae9c9 0%, #6ef3b8 54%, #c4f88c 100%)",
                      boxShadow: isActive
                        ? "0 10px 26px -4px rgba(42, 233, 201, 0.72), 0 4px 12px rgba(2, 18, 24, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.7)"
                        : "0 8px 22px -4px rgba(42, 233, 201, 0.55), 0 4px 10px rgba(2, 18, 24, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.6)",
                    }}
                  >
                    <Icon size={23} strokeWidth={2.2} aria-hidden="true" />
                  </span>

                  <span
                    className={`text-[10px] leading-none tracking-[0.01em] transition-colors ${
                      isActive ? "font-bold text-[#022228]" : "font-semibold text-[#022228]/70 group-hover:text-[#022228]"
                    }`}
                  >
                    {tab.shortLabel}
                  </span>

                  <span
                    aria-hidden="true"
                    className={`absolute bottom-[5px] h-[3px] rounded-full transition-all duration-200 ${
                      isActive
                        ? "w-4 bg-[#022228] opacity-100"
                        : "w-0 bg-transparent opacity-0"
                    }`}
                  />
                </Link>
              );
            }

            return (
              <Link
                key={tab.id}
                href={tab.href}
                prefetch
                aria-label={tab.label}
                aria-current={isActive ? "page" : undefined}
                className="group relative flex h-full w-full flex-col items-center justify-end pb-[11px] rounded-2xl outline-none transition-transform active:scale-90 focus-visible:ring-2 focus-visible:ring-[#022228]"
              >
                <span
                  className={`mb-[5px] flex h-8 w-11 items-center justify-center rounded-full transition-all duration-200 ${
                    isActive
                      ? "bg-[#022228] text-[#2ae9c9] shadow-[0_4px_12px_-2px_rgba(2,34,40,0.38)]"
                      : "text-[#022228]/70 group-hover:bg-white/60 group-hover:text-[#022228]"
                  }`}
                >
                  <Icon size={19} strokeWidth={isActive ? 2.2 : 1.85} aria-hidden="true" />
                </span>
                <span
                  className={`text-[10px] leading-none tracking-[0.01em] transition-colors ${
                    isActive ? "font-bold text-[#022228]" : "font-semibold text-[#022228]/65 group-hover:text-[#022228]"
                  }`}
                >
                  {tab.shortLabel}
                </span>
                <span
                  aria-hidden="true"
                  className={`absolute bottom-[5px] h-[3px] rounded-full transition-all duration-200 ${
                    isActive
                      ? "w-4 bg-[#022228] opacity-100"
                      : "w-0 bg-transparent opacity-0"
                  }`}
                />
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
