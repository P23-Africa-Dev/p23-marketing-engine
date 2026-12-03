"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, KanbanSquare, ListFilter, Zap } from "lucide-react";
import { useCrmAutomationDashboard } from "@/hooks/use-crm-automation";

const CRM_NAV_ITEMS = [
  { href: "/crm", label: "Pipeline", icon: KanbanSquare, exact: true },
  { href: "/crm/leads", label: "All Leads", icon: ListFilter, exact: false },
  { href: "/crm/automation", label: "Automation", icon: Zap, exact: false },
  { href: "/crm/analytics", label: "Analytics", icon: BarChart3, exact: false },
];

export function CrmSubNav() {
  const pathname = usePathname();
  const { data: automation } = useCrmAutomationDashboard();
  const alertCount =
    (automation?.counts.overdue_reminders ?? 0) + (automation?.counts.hot_leads ?? 0);

  return (
    <div className="w-full bg-[#041014] border-b border-[#294f5d]/40">
      <div className="max-w-350 mx-auto px-4 md:px-6 lg:px-8 py-3 flex items-center justify-between gap-4 overflow-x-auto">
        <div className="flex items-center gap-1.5 bg-[#022228] border border-[#294f5d] p-1 rounded-full shrink-0">
          {CRM_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.exact
              ? pathname === item.href
              : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[12px] font-semibold transition-all whitespace-nowrap ${
                  isActive
                    ? "se-primary"
                    : "text-white/75 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon size={14} />
                <span>{item.label}</span>
                {item.href === "/crm/automation" && alertCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                      isActive
                        ? "bg-[#022228] text-[#2ae9c9]"
                        : "bg-red-500 text-white"
                    }`}
                  >
                    {alertCount}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
