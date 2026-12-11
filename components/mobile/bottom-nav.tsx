"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Bottom navigation — a direct port of The Factory agent PWA's BottomNavBar
 * (same SVG waves, gradients, cloud bubbles and 50px icon discs), extended
 * from four bubbles to five. Bubbles keep Factory's 63-unit spacing, centred.
 */

type Tab = { id: string; label: string; href: string; match: (path: string) => boolean };

export const MOBILE_TABS: Tab[] = [
  { id: "home", label: "Home", href: "/dashboard", match: (p) => p === "/dashboard" || p === "/" },
  { id: "leads", label: "Leads", href: "/crm/leads", match: (p) => p.startsWith("/crm") },
  { id: "signals", label: "Signals", href: "/social-listening", match: (p) => p.startsWith("/social-listening") },
  { id: "smart", label: "Smart Leads", href: "/smart-leads", match: (p) => p.startsWith("/smart-leads") },
  { id: "more", label: "More", href: "/more", match: (p) => p.startsWith("/more") },
];

/** Bubble centres in Factory's 440×140 viewBox (Factory: 125.676 … 314.676, step 63). */
const BUBBLE_CX = [94.176, 157.176, 220.176, 283.176, 346.176];
const BUBBLE_CY = 87;

const Stop = (props: React.SVGProps<SVGStopElement>) => <stop {...props} />;

export function BottomNav() {
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const path = pathname.replace(/^\/m(?=\/|$)/, "") || "/";
  // Pages outside the four main tabs are reached from More, so More stays highlighted.
  const matched = MOBILE_TABS.findIndex((tab) => tab.match(path));
  const activeIndex = matched >= 0 ? matched : MOBILE_TABS.length - 1;

  useEffect(() => {
    MOBILE_TABS.forEach((tab) => router.prefetch(tab.href));
  }, [router]);

  return (
    <nav aria-label="Main" className="fixed bottom-0 left-0 right-0 z-[45] select-none pb-[env(safe-area-inset-bottom)]">
      <div className="relative mx-auto h-[100px] w-full max-w-md">
        <svg
          className="absolute inset-0 h-full w-full"
          viewBox="0 0 440 140"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="p23NavL" x1="-7" y1="113.873" x2="256.445" y2="180.85" gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor="#ECC3FB" />
              <Stop offset="1" stopColor="#E1DAFA" />
            </linearGradient>
            <linearGradient id="p23NavR" x1="336.5" y1="74.9087" x2="161.041" y2="140.961" gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor="#44AFCD" />
              <Stop offset="1" stopColor="#E4D5FA" />
            </linearGradient>
            <clipPath id="p23WaveClip">
              <rect x="-50" y="44" width="540" height="150" />
            </clipPath>
            <clipPath id="p23RoundedNavBar">
              <rect width="440" height="140" rx="0" />
            </clipPath>
          </defs>
          <g clipPath="url(#p23RoundedNavBar)">
            <rect width="440" height="140" fill="#FFFFFF" />
            <path
              d="M-14.339 63.0683L-31.6672 72.636C-38.0421 76.1558 -42 82.8565 -42 90.1385V199.75C-42 232.804 168.667 213.522 274 199.75V91.0538C274 83.296 269.514 76.238 262.489 72.945L238.946 61.9078C233.656 59.4279 227.547 59.385 222.223 61.7902L194.825 74.1671C189.017 76.7909 182.307 76.4896 176.757 73.3558L159.184 63.4325C153.197 60.0519 145.894 59.9832 139.845 63.2506L121.213 73.3146C115.391 76.4594 108.39 76.5209 102.514 73.4791L82.1097 62.9171C76.1751 59.8452 69.0985 59.9401 63.2485 63.1702L44.9504 73.2734C39.2024 76.4471 32.2628 76.5974 26.3829 73.6755L4.2285 62.6662C-1.65144 59.7443 -8.59103 59.8946 -14.339 63.0683Z"
              fill="url(#p23NavL)"
              clipPath="url(#p23WaveClip)"
            />
            <path
              d="M210.536 87.4457L205.508 85.9473C193.976 82.5099 181.154 85.137 171.143 92.9884C159.91 101.799 153.893 115.848 155.452 129.645L166.521 227.575C169.851 257.034 337.143 213.729 445.497 180.937C464.887 175.069 477.62 155.5 475.362 135.523L468.579 75.5156C466.831 60.0484 456.358 47.6081 441.735 43.6274L437.627 42.5092C426.74 39.5455 414.817 41.6371 404.943 48.2427L395.131 54.8074C384.476 61.9361 371.465 63.7162 360.043 59.6081C347.72 55.1758 333.468 57.7299 322.481 66.1946C311.79 74.4306 298.008 77.1553 285.844 73.2995L283.734 72.6309C271.449 68.7369 257.557 71.5317 246.829 79.9456C236.289 88.2124 222.679 91.065 210.536 87.4457Z"
              fill="url(#p23NavR)"
              clipPath="url(#p23WaveClip)"
            />
            {/* Cloud bubble circles for targets */}
            {BUBBLE_CX.map((cx) => (
              <circle key={cx} cx={cx} cy={BUBBLE_CY} r="44" fill="#F1FAFD" />
            ))}
          </g>
        </svg>

        <div className="pointer-events-none absolute inset-0">
          {MOBILE_TABS.map((tab, i) => {
            const isActive = i === activeIndex;
            return (
              <Link
                key={tab.id}
                href={tab.href}
                prefetch
                aria-label={tab.label}
                aria-current={isActive ? "page" : undefined}
                className="pointer-events-auto absolute flex h-14 w-14 cursor-pointer items-center justify-center rounded-full outline-none transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-[#44AFCD] active:scale-90"
                style={{
                  left: `${((BUBBLE_CX[i] / 440) * 100).toFixed(2)}%`,
                  top: `${((BUBBLE_CY / 140) * 100).toFixed(2)}%`,
                  transform: "translate(-50%, -50%)",
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/assets/nav/${tab.id}-${isActive ? "active" : "default"}.svg`}
                  alt=""
                  className="h-12 w-12 object-contain"
                />
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
