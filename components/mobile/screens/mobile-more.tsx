"use client";

import Link from "next/link";
import { useState } from "react";
import {
  BarChart3,
  Lightbulb,
  ChevronRight,
  ClipboardCheck,
  CopyCheck,
  Download,
  History,
  KanbanSquare,
  LogOut,
  Mail,
  MessageCircle,
  Monitor,
  Radar,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  UsersRound,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useStoredUser } from "@/components/mobile/use-stored-user";
import { useCurrentUser } from "@/hooks/use-current-user";
import { resolveAvatarSrc } from "@/lib/avatar";
import { isFeatureEnabled } from "@/lib/config/feature-flags";
import { performLogout } from "@/lib/auth/logout";
import { setViewPreference } from "@/lib/pwa/view-preference";
import { usePwaInstall } from "@/hooks/use-pwa-install";
import { MobileHeader } from "@/components/mobile/mobile-header";
import { Avatar } from "@/components/mobile/states";
import { BottomSheet } from "@/components/mobile/bottom-sheet";
import { IosInstallSteps } from "@/components/pwa/ios-install-steps";

type Item = { label: string; hint?: string; icon: LucideIcon; href: string; show?: boolean };

function Row({ item }: { item: Item }) {
  const Icon = item.icon;
  return (
    <Link href={item.href} className="flex items-center gap-3 px-4 py-3 text-left text-sm text-white hover:bg-white/[0.04] focus:outline-none">
      <Icon size={18} className="shrink-0 text-[#2ae9c9]" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{item.label}</span>
        {item.hint ? <span className="block truncate text-xs text-white/50">{item.hint}</span> : null}
      </span>
      <ChevronRight size={16} className="shrink-0 text-white/30" />
    </Link>
  );
}

function Divider() {
  return <div className="mx-3 h-px bg-white/5" />;
}

export function MobileMore() {
  const user = useStoredUser();
  const { isInstalled, canPrompt, needsIosInstructions, promptInstall } = usePwaInstall();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [iosHelp, setIosHelp] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const { isAdminOrOwner } = useCurrentUser();

  // Same destinations as the web navbar + profile menu, grouped for thumbs.
  const sections: Array<{ title: string; items: Item[] }> = [
    {
      title: "Growth & Outreach",
      items: [
        { label: "Smart Leads", hint: "Generate and review AI-sourced leads", icon: Sparkles, href: "/smart-leads", show: isFeatureEnabled("smartLeads") },
        { label: "Social Listening", hint: "Buying signals and ICP profiles", icon: Radar, href: "/social-listening", show: isFeatureEnabled("socialListening") },
        { label: "Outreach", hint: "Emails, SMS and activity", icon: Send, href: "/sales-engine/outreach" },
        { label: "Pending review", hint: "Leads waiting for approval", icon: ClipboardCheck, href: "/sales-engine/pending-review" },
      ],
    },
    {
      title: "CRM",
      items: [
        { label: "Pipeline", hint: "Stages board", icon: KanbanSquare, href: "/crm", show: isFeatureEnabled("crm") },
        { label: "Automation", hint: "Reminders, hot leads, recovery", icon: Zap, href: "/crm/automation", show: isFeatureEnabled("crm") },
        { label: "WhatsApp", hint: "Chats with leads", icon: MessageCircle, href: "/crm/whatsapp", show: isFeatureEnabled("crm") },
        { label: "CRM Analytics", hint: "Conversion and pipeline reports", icon: BarChart3, href: "/crm/analytics", show: isFeatureEnabled("crm") },
        { label: "Customers", hint: "Converted accounts", icon: UsersRound, href: "/customers", show: isFeatureEnabled("customers") },
      ],
    },
    {
      title: "Marketing",
      items: [
        { label: "Email Automation", hint: "Sequences and email performance", icon: Mail, href: "/email-automation", show: isFeatureEnabled("campaigns") },
        { label: "Back Office", hint: "P23 Africa website data", icon: History, href: "/legacy", show: isFeatureEnabled("legacy") },
      ],
    },
    {
      title: "Admin",
      items: [
        { label: "Insights", hint: "What changed, response times, demand", icon: Lightbulb, href: "/insights", show: isAdminOrOwner && isFeatureEnabled("insights") },
        { label: "Analytics", hint: "Website and social media analytics", icon: BarChart3, href: "/analytics", show: isAdminOrOwner && isFeatureEnabled("analytics") },
        { label: "Users", hint: "Team members and invitations", icon: ShieldCheck, href: "/settings?section=team", show: isAdminOrOwner },
        { label: "Duplicates", hint: "Duplicate review queue", icon: CopyCheck, href: "/duplicates", show: isAdminOrOwner },
        { label: "Settings", hint: "Profile, password, organisation", icon: Settings, href: "/settings" },
      ],
    },
  ]
    .map((section) => ({ ...section, items: section.items.filter((item) => item.show !== false) }))
    .filter((section) => section.items.length > 0);

  async function handleInstall() {
    if (canPrompt) {
      await promptInstall();
    } else if (needsIosInstructions) {
      setIosHelp(true);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    await performLogout();
  }

  return (
    <>
      <MobileHeader title="More" />

      <div className="flex flex-col gap-4 px-5 pb-6">
        {/* Profile — Factory home top-bar identity, inside a card */}
        <div className="p23-m-card flex items-center gap-3 p-5">
          <div className="relative h-14 w-14 shrink-0">
            <Avatar name={user?.name ?? "P23"} src={user?.avatar ? resolveAvatarSrc(user.avatar) : null} size={56} />
            <span className="absolute bottom-0.5 right-0.5 h-3 w-3 rounded-full border-2 border-[#041014] bg-[#22C55E]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-lg font-bold tracking-tight text-white">{user?.name ?? "Signed in"}</span>
              {user?.access_role ? (
                <span className="shrink-0 rounded-full border border-[#2ae9c9]/40 bg-[#2ae9c9]/20 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-[#2ae9c9]">
                  {user.access_role}
                </span>
              ) : null}
            </div>
            <p className="truncate text-xs text-white/50">{user?.email}</p>
          </div>
        </div>

        {sections.map((section) => (
          <div key={section.title} className="p23-m-card overflow-hidden py-1.5">
            <p className="p23-m-label px-4 pb-1 pt-3">{section.title}</p>
            {section.items.map((item, i) => (
              <div key={item.href}>
                {i > 0 ? <Divider /> : null}
                <Row item={item} />
              </div>
            ))}
          </div>
        ))}

        <div className="p23-m-card overflow-hidden py-1.5">
          <p className="p23-m-label px-4 pb-1 pt-3">App</p>
          {!isInstalled && (canPrompt || needsIosInstructions) ? (
            <>
              <button type="button" onClick={() => void handleInstall()} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm text-white hover:bg-white/[0.04]">
                <Download size={18} className="shrink-0 text-[#2ae9c9]" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">Install the app</span>
                  <span className="block text-xs text-white/50">Add P23 to your home screen</span>
                </span>
              </button>
              <Divider />
            </>
          ) : null}
          <button
            type="button"
            onClick={() => setViewPreference("web", "/dashboard")}
            className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm text-white hover:bg-white/[0.04]"
          >
            <Monitor size={18} className="shrink-0 text-[#2ae9c9]" />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">View desktop site</span>
              <span className="block text-xs text-white/50">Use the full web dashboard on this phone</span>
            </span>
          </button>
          <Divider />
          <button
            type="button"
            onClick={() => setConfirmLogout(true)}
            className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-semibold text-[#EF4444] hover:bg-white/[0.04]"
          >
            <LogOut size={18} className="shrink-0" />
            Sign out
          </button>
        </div>

        <p className="text-center text-[10px] text-white/30">P23 Marketing Engine · A P23 Africa product</p>
      </div>

      <BottomSheet
        open={confirmLogout}
        onClose={() => setConfirmLogout(false)}
        title="Sign out?"
        variant="confirm"
        footer={
          <div className="flex gap-3">
            <button type="button" onClick={() => setConfirmLogout(false)} className="p23-btn-ghost flex-1">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
              className="p23-btn-primary flex-1 !bg-[#f87171] !text-white"
            >
              {loggingOut ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" /> : "Sign out"}
            </button>
          </div>
        }
      >
        <p className="text-sm leading-relaxed text-white/70">You&apos;ll need to sign in again to use P23 on this device.</p>
      </BottomSheet>

      <BottomSheet open={iosHelp} onClose={() => setIosHelp(false)} title="Install on iPhone">
        <IosInstallSteps />
      </BottomSheet>
    </>
  );
}
