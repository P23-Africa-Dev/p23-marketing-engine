"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ChevronRight,
  ClipboardCheck,
  Download,
  History,
  LogOut,
  Monitor,
  Send,
  Settings,
  Sparkles,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { useAuthStore } from "@/store/auth";
import { isFeatureEnabled } from "@/lib/config/feature-flags";
import { performLogout } from "@/lib/auth/logout";
import { setViewPreference } from "@/lib/pwa/view-preference";
import { usePwaInstall } from "@/hooks/use-pwa-install";
import { MobileHeader } from "@/components/mobile/mobile-header";
import { BottomSheet } from "@/components/mobile/bottom-sheet";
import { Avatar } from "@/components/mobile/states";
import { IosInstallSteps } from "@/components/pwa/ios-install-steps";

type Item = { label: string; hint?: string; icon: LucideIcon; href: string; show?: boolean };

function Row({ item }: { item: Item }) {
  const Icon = item.icon;
  return (
    <li>
      <Link href={item.href} className="flex items-center gap-3 px-4 py-3.5 active:bg-white/5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.07] text-[#2ae9c9]">
          <Icon size={18} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{item.label}</span>
          {item.hint ? <span className="block truncate text-xs text-white/50">{item.hint}</span> : null}
        </span>
        <ChevronRight size={16} className="text-white/35" />
      </Link>
    </li>
  );
}

export function MobileMore() {
  const user = useAuthStore((s) => s.user);
  const { isInstalled, canPrompt, needsIosInstructions, promptInstall } = usePwaInstall();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [iosHelp, setIosHelp] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const workspace: Item[] = [
    { label: "Smart Leads", hint: "Review generated leads", icon: Sparkles, href: "/smart-leads", show: isFeatureEnabled("smartLeads") },
    { label: "Customers", hint: "Converted accounts", icon: UsersRound, href: "/customers", show: isFeatureEnabled("customers") },
    { label: "Outreach", hint: "Sales Engine outreach activity", icon: Send, href: "/sales-engine/outreach" },
    { label: "Pending review", hint: "Leads waiting for approval", icon: ClipboardCheck, href: "/sales-engine/pending-review" },
    { label: "Legacy", hint: "P23 Africa website data", icon: History, href: "/legacy", show: isFeatureEnabled("legacy") },
    { label: "Settings", hint: "Profile, integrations, workspace", icon: Settings, href: "/settings" },
  ].filter((item) => item.show !== false);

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
      <MobileHeader title="More" eyebrow="Account" />

      <div className="flex flex-col gap-5 px-5">
        <section className="p23-m-card flex items-center gap-4 p-5">
          <Avatar name={user?.name ?? "P23 User"} src={user?.avatar} size={56} />
          <div className="min-w-0">
            <p className="truncate text-base font-bold">{user?.name ?? "Signed in"}</p>
            <p className="truncate text-xs text-white/55">{user?.email}</p>
            {user?.access_role ? (
              <span className="mt-1.5 inline-block rounded-full bg-[#2ae9c9]/12 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#2ae9c9]">
                {user.access_role}
              </span>
            ) : null}
          </div>
        </section>

        <section aria-labelledby="more-workspace">
          <h2 id="more-workspace" className="mb-2 px-1 text-xs font-bold uppercase tracking-[0.14em] text-white/45">
            Workspace
          </h2>
          <ul className="p23-m-card divide-y divide-white/5 overflow-hidden">
            {workspace.map((item) => (
              <Row key={item.href} item={item} />
            ))}
          </ul>
        </section>

        <section aria-labelledby="more-app">
          <h2 id="more-app" className="mb-2 px-1 text-xs font-bold uppercase tracking-[0.14em] text-white/45">
            App
          </h2>
          <ul className="p23-m-card divide-y divide-white/5 overflow-hidden">
            {!isInstalled && (canPrompt || needsIosInstructions) ? (
              <li>
                <button type="button" onClick={() => void handleInstall()} className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-white/5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2ae9c9] text-[#022228]">
                    <Download size={18} />
                  </span>
                  <span className="flex-1">
                    <span className="block text-sm font-semibold">Install the app</span>
                    <span className="block text-xs text-white/50">Add P23 to your home screen</span>
                  </span>
                </button>
              </li>
            ) : null}
            <li>
              <button
                type="button"
                onClick={() => setViewPreference("web", "/dashboard")}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-white/5"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.07] text-[#2ae9c9]">
                  <Monitor size={18} />
                </span>
                <span className="flex-1">
                  <span className="block text-sm font-semibold">View desktop site</span>
                  <span className="block text-xs text-white/50">Use the full web dashboard on this phone</span>
                </span>
              </button>
            </li>
            <li>
              <button type="button" onClick={() => setConfirmLogout(true)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-white/5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-300">
                  <LogOut size={18} />
                </span>
                <span className="text-sm font-semibold text-rose-200">Sign out</span>
              </button>
            </li>
          </ul>
        </section>

        <p className="pb-2 text-center text-[11px] text-white/35">P23 Marketing Engine · A P23 Africa product</p>
      </div>

      <BottomSheet
        open={confirmLogout}
        onClose={() => setConfirmLogout(false)}
        title="Sign out?"
        footer={
          <div className="flex gap-3">
            <button type="button" onClick={() => setConfirmLogout(false)} className="p23-btn-ghost flex-1">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
              className="flex min-h-[3rem] flex-1 items-center justify-center gap-2 rounded-2xl bg-rose-500 text-sm font-bold text-white disabled:opacity-60"
            >
              <LogOut size={16} /> Sign out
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
