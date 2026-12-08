"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  CalendarDays,
  Download,
  Globe2,
  Inbox,
  LayoutGrid,
  MessagesSquare,
  MousePointerClick,
  Network,
  type LucideIcon,
} from "lucide-react";
import { useLegacySyncStatus } from "@/hooks/use-legacy";
import { useLegacyAccess } from "./legacy-access";
import { timeAgo } from "./legacy-ui";

/** Who may open a section — same rules as the old dashboard. */
type Access = "all" | "reviewers" | "admin";
type NavItem = { href: string; label: string; icon: LucideIcon; exact?: boolean; soon?: boolean; access?: Access };

const GROUPS: Array<{ label: string | null; items: NavItem[] }> = [
  { label: null, items: [{ href: "/legacy", label: "Overview", icon: LayoutGrid, exact: true }] },
  {
    label: "Content",
    items: [
      { href: "/legacy/events", label: "Events", icon: CalendarDays },
      { href: "/legacy/resource-hub", label: "Resource Hub", icon: BookOpen },
      { href: "/legacy/ebooks", label: "Ebooks", icon: Download },
      { href: "/legacy/contacts", label: "Contacts", icon: Inbox, access: "reviewers" },
    ],
  },
  {
    label: "Applications",
    items: [
      { href: "/legacy/consultations", label: "Consultations", icon: MessagesSquare, access: "reviewers" },
      { href: "/legacy/brn", label: "BRN", icon: Network, access: "reviewers" },
      { href: "/legacy/clicks", label: "Click Reports", icon: MousePointerClick },
      { href: "/legacy/expansion", label: "Expansion Guide", icon: Globe2, access: "admin" },
    ],
  },
];

export function LegacySubNav() {
  const pathname = usePathname();
  const { isAdmin, canReviewApplications } = useLegacyAccess();
  const { data: sync, isError } = useLegacySyncStatus();
  const allowed = (item: NavItem) =>
    item.access === "admin" ? isAdmin : item.access === "reviewers" ? canReviewApplications : true;

  const tone = isError || sync?.has_errors ? "bg-amber-400" : sync?.last_synced_at ? "bg-[#2ae9c9]" : "bg-white/40";
  const label = isError
    ? "Sync status unavailable"
    : sync?.has_errors
      ? `Sync issue · last ${timeAgo(sync.last_synced_at)}`
      : `Synced ${timeAgo(sync?.last_synced_at)}`;

  return (
    <div className="w-full bg-[linear-gradient(0deg,#103f4c_0%,#17586a_100%)] border-b border-[#294f5d]/40">
      <div className="max-w-350 mx-auto px-4 md:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Legacy sections" className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {GROUPS.map((group) => (
            <div key={group.label ?? "root"} className="flex items-center gap-1.5 min-w-0 max-w-full">
              {group.label && (
                <span className="hidden sm:inline text-[10px] font-bold uppercase tracking-widest text-white/45 pl-1 shrink-0">{group.label}</span>
              )}
              <div className="flex flex-wrap items-center gap-1 bg-[#022228] border border-[#294f5d] p-1 rounded-[20px]">
                {group.items.filter(allowed).map((item) => {
                  const Icon = item.icon;
                  const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);

                  if (item.soon) {
                    return (
                      <span
                        key={item.href}
                        title="Coming soon"
                        className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold whitespace-nowrap text-white/35 cursor-not-allowed"
                      >
                        <Icon size={13} />
                        {item.label}
                      </span>
                    );
                  }

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold transition-all whitespace-nowrap ${
                        active ? "bg-[#2ae9c9] text-[#022228]" : "text-white/80 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      <Icon size={13} />
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div
          className="inline-flex items-center gap-2 rounded-full bg-[#022228] border border-[#294f5d] px-3 py-1.5 text-[11px] font-semibold text-white/80"
          title="Data mirrored from the P23 Africa website"
        >
          <span className={`h-2 w-2 rounded-full ${tone}`} />
          {label}
        </div>
      </div>
    </div>
  );
}
