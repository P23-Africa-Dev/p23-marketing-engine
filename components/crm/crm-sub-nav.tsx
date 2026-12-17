"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { BarChart3, Database, KanbanSquare, ListFilter, MessageCircle, RotateCcw, Zap } from "lucide-react";
import { toast } from "sonner";
import { useCrmAutomationDashboard } from "@/hooks/use-crm-automation";
import { useWhatsAppStatus } from "@/hooks/use-whatsapp";
import { queryKeys } from "@/lib/query-keys";
import {
  isCrmFallbackActive,
  resetCrmDummyStore,
  subscribeCrmFallback,
} from "@/lib/crm/dummy-store";

const CRM_NAV_ITEMS = [
  { href: "/crm", label: "Pipeline", icon: KanbanSquare, exact: true },
  { href: "/crm/leads", label: "All Leads", icon: ListFilter, exact: false },
  { href: "/crm/automation", label: "Automation", icon: Zap, exact: false },
  { href: "/crm/whatsapp", label: "WhatsApp", icon: MessageCircle, exact: false },
  { href: "/crm/analytics", label: "Analytics", icon: BarChart3, exact: false },
];

export function CrmSubNav() {
  const rawPathname = usePathname();
  const pathname = rawPathname.replace(/^\/m(?=\/|$)/, "") || "/";
  const queryClient = useQueryClient();
  const { data: automation } = useCrmAutomationDashboard();
  const { data: whatsapp } = useWhatsAppStatus({ poll: true });
  const whatsappUnread = whatsapp?.unread ?? 0;
  const isFallback = useSyncExternalStore(
    subscribeCrmFallback,
    isCrmFallbackActive,
    () => false,
  );

  const alertCount =
    (automation?.counts.overdue_reminders ?? 0) + (automation?.counts.hot_leads ?? 0);

  function handleResetDemoData() {
    resetCrmDummyStore();
    void queryClient.invalidateQueries({ queryKey: queryKeys.crm.all });
    toast.success("CRM preview data reset to initial state");
  }

  return (
    <div className="w-full bg-[linear-gradient(0deg,#103f4c_0%,#17586a_100%)] border-b border-[#294f5d]/40">
      <div className="max-w-350 mx-auto px-4 md:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="no-scrollbar flex min-w-0 max-w-full items-center gap-1.5 bg-[#022228] border border-[#294f5d] p-1 rounded-full overflow-x-auto">
          {CRM_NAV_ITEMS.filter((item) => item.href !== "/crm/whatsapp" || whatsapp?.configured !== false).map((item) => {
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
                {item.href === "/crm/whatsapp" && whatsappUnread > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                      isActive ? "bg-[#022228] text-[#2ae9c9]" : "bg-[#16A34A] text-white"
                    }`}
                  >
                    {whatsappUnread}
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
