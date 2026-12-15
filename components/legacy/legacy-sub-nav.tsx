"use client";

import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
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
  return (
    <nav aria-label="Legacy sections" className="legacy-nav">
      <div className="legacy-width">
        <select aria-label="Legacy section" className="legacy-select" value={pathname}
          onChange={event => router.push(event.target.value)}>
          {items.map(item => <option key={item.href} value={item.href}>{item.label}</option>)}
        </select>
        <div className="legacy-links">
          {items.map(({ href, icon: Icon, label }) => (
            <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>
              <Icon size={15} strokeWidth={1.7} aria-hidden />{label}
            </Link>
          ))}
        </div>
      </div>
    </nav>
  );
}
