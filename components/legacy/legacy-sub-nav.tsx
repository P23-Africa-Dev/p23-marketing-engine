"use client";

import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import {
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  Download,
  Globe2,
  Inbox,
  LayoutGrid,
  MessagesSquare,
  MousePointerClick,
  Network,
  type LucideIcon,
} from "lucide-react";

import { SearchableSelect } from "@/components/ui/searchable-select";
import { useLegacyAccess } from "./legacy-access";

/** Who may open a section — same rules as the old dashboard. */
type Access = "all" | "reviewers" | "admin";
type NavItem = { href: string; label: string; icon: LucideIcon; access?: Access };

const SECTIONS: NavItem[] = [
  { href: "/legacy", label: "Overview", icon: LayoutGrid },
  { href: "/legacy/events", label: "Events", icon: CalendarDays },
  { href: "/legacy/resource-hub", label: "Resource Hub", icon: BookOpen },
  { href: "/legacy/ebooks", label: "Ebooks", icon: Download },
  { href: "/legacy/contacts", label: "Contacts", icon: Inbox, access: "reviewers" },
  { href: "/legacy/consultations", label: "Consultations", icon: MessagesSquare, access: "reviewers" },
  { href: "/legacy/brn", label: "BRN", icon: Network, access: "reviewers" },
  { href: "/legacy/assessments", label: "Assessments", icon: ClipboardCheck, access: "reviewers" },
  { href: "/legacy/clicks", label: "Click Reports", icon: MousePointerClick },
  { href: "/legacy/expansion", label: "Expansion Guide", icon: Globe2, access: "admin" },
];

export function LegacySubNav() {
  const pathname = usePathname().replace(/^\/m\//, "/");
  const router = useRouter();
  const { isAdmin, canReviewApplications } = useLegacyAccess();
  const allowed = (item: NavItem) =>
    item.access === "admin" ? isAdmin : item.access === "reviewers" ? canReviewApplications : true;

  const items = SECTIONS.filter(allowed);
  const current = items.find((item) => item.href === pathname) ?? items[0];
  const CurrentIcon = current?.icon ?? LayoutGrid;

  return (
    <nav aria-label="Back Office sections" className="legacy-nav">
      <div className="legacy-width">
        <div className="legacy-select-wrap">
          <CurrentIcon size={15} className="text-[#2ae9c9] shrink-0" aria-hidden />
          <SearchableSelect
            aria-label="Back Office section"
            variant="enterprise"
            className="legacy-select min-w-0"
            value={pathname}
            onChange={(value) => router.push(value)}
            options={items.map((item) => ({ value: item.href, label: item.label }))}
          />
        </div>

        <div className="legacy-nav-dock">
          {items.map(({ href, icon: Icon, label }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className="legacy-nav-link"
              >
                <Icon size={14} strokeWidth={active ? 2.1 : 1.75} aria-hidden className="shrink-0" />
                <span>{label}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
