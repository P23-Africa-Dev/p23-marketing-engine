"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import {
  Building2,
  Flame,
  Globe,
  HeartPulse,
  Inbox,
  KeyRound,
  Kanban,
  Layers,
  LayoutGrid,
  Mail,
  MessageCircle,
  Send,
  Share2,
  Signpost,
  TrendingUp,
  User,
  Users,
  type LucideIcon,
} from "lucide-react";
import { RuleSettingsPanel } from "@/components/settings/rules/rule-settings-panel";
import { ModuleLinksPanel } from "@/components/settings/rules/module-links-panel";
import { CrmSettingsPanel } from "@/components/settings/organization/crm-settings-panel";
import { OrganizationPanel } from "@/components/settings/organization/organization-panel";
import { TeamPanel } from "@/components/settings/organization/team-panel";
import { WhatsAppSettingsPanel } from "@/components/settings/organization/whatsapp-settings-panel";
import { SocialAccountsPanel } from "@/components/settings/organization/social-accounts-panel";
import { useCurrentUser } from "@/hooks/use-current-user";
import { EmailAccountsPanel } from "@/components/settings/personal/email-accounts-panel";
import { PasswordPanel } from "@/components/settings/personal/password-panel";
import { ProfilePanel } from "@/components/settings/personal/profile-panel";
import { useSettingsAccess } from "@/hooks/use-settings-access";
import { pickActiveSection } from "@/components/settings/active-section";
import { cn } from "@/lib/utils/sample";

/** Business-rule groups (backend SettingsRegistry ids) and their nav entries. */
const RULE_SECTIONS = [
  { id: "rules-hot-leads", group: "hot_leads", label: "Hot leads & scoring", icon: Flame },
  { id: "rules-intake", group: "intake", label: "Lead intake & routing", icon: Inbox },
  { id: "rules-customer-health", group: "customer_health", label: "Customer health", icon: HeartPulse },
  { id: "rules-engines", group: "engines", label: "Engines & pricing", icon: Layers },
  { id: "rules-attribution", group: "attribution", label: "Lead sources", icon: Signpost },
  { id: "rules-dashboard", group: "dashboard", label: "Dashboard & forecast", icon: TrendingUp },
  { id: "rules-website-analytics", group: "website_analytics", label: "Website analytics", icon: Globe },
  { id: "rules-traffic-sources", group: "traffic_sources", label: "Traffic sources", icon: Share2 },
  { id: "rules-outreach-limits", group: "outreach_limits", label: "Outreach limits", icon: Send },
] as const;

type RuleSectionId = (typeof RULE_SECTIONS)[number]["id"];

export type WorkspaceSettingsFocus = "email-accounts" | "crm" | "whatsapp" | "social-accounts" | RuleSectionId | "module-setup";

type SectionId = "profile" | "password" | "email-accounts" | "organisation" | "team" | "crm" | "whatsapp" | "social-accounts" | RuleSectionId | "module-setup";

type SectionDef = { id: SectionId; label: string; icon: LucideIcon; Panel: ComponentType };

type GroupDef = { id: string; title: string; description: string; sections: SectionDef[] };

const GROUPS: GroupDef[] = [
  {
    id: "account",
    title: "Your account",
    description: "Settings that apply only to you.",
    sections: [
      { id: "profile", label: "Profile", icon: User, Panel: ProfilePanel },
      { id: "password", label: "Password", icon: KeyRound, Panel: PasswordPanel },
      { id: "email-accounts", label: "Email accounts", icon: Mail, Panel: EmailAccountsPanel },
    ],
  },
  {
    id: "workspace",
    title: "Workspace",
    description: "Your organisation and the people in it.",
    sections: [
      { id: "organisation", label: "Organisation", icon: Building2, Panel: OrganizationPanel },
      { id: "team", label: "Team", icon: Users, Panel: TeamPanel },
    ],
  },
  {
    id: "channels",
    title: "CRM & channels",
    description: "How leads are organised and how you reach them.",
    sections: [
      { id: "crm", label: "CRM", icon: Kanban, Panel: CrmSettingsPanel },
      { id: "whatsapp", label: "WhatsApp", icon: MessageCircle, Panel: WhatsAppSettingsPanel },
      { id: "social-accounts", label: "Social accounts", icon: Share2, Panel: SocialAccountsPanel },
    ],
  },
  {
    id: "rules",
    title: "Business rules",
    description: "How P23 scores, routes and counts leads, customers and traffic. Point at ⓘ to see what a rule does. Only admins can change them.",
    sections: [
      ...RULE_SECTIONS.map(({ id, group, label, icon }) => {
        const Panel = () => <RuleSettingsPanel groupId={group} />;
        Panel.displayName = `RuleSettings(${group})`;
        return { id, label, icon, Panel } as SectionDef;
      }),
      { id: "module-setup", label: "Module setup", icon: LayoutGrid, Panel: ModuleLinksPanel },
    ],
  },
];

const anchorId = (id: string) => `settings-${id}`;

/** Keeps a deep-linked section in view while the panels above it load and push it down. */
function useFocusSection(focusSection?: string) {
  useEffect(() => {
    if (!focusSection) return;
    // Stop as soon as the person scrolls themselves, and after a few seconds at most.
    let settled = false;
    const scroll = () => {
      if (!settled) document.getElementById(anchorId(focusSection))?.scrollIntoView({ block: "start" });
    };
    const stop = () => {
      settled = true;
    };
    const frame = window.requestAnimationFrame(scroll);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(scroll);
    observer?.observe(document.body);
    const timeout = window.setTimeout(() => observer?.disconnect(), 4000);
    const events = ["wheel", "touchstart", "keydown", "mousedown"] as const;
    events.forEach((name) => window.addEventListener(name, stop, { passive: true }));
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
      observer?.disconnect();
      events.forEach((name) => window.removeEventListener(name, stop));
    };
  }, [focusSection]);
}

function useActiveSection(ids: SectionId[], initial: SectionId) {
  const [active, setActive] = useState<SectionId>(initial);
  // After a nav click, keep that item lit while the page scrolls to it.
  const pinnedUntil = useRef(0);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      if (Date.now() < pinnedUntil.current) return;
      const sections = ids.flatMap((id) => {
        const element = document.getElementById(anchorId(id));
        return element ? [{ id, top: element.getBoundingClientRect().top }] : [];
      });
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      // A section counts as being read once its top is in the upper part of the window.
      const next = pickActiveSection(sections, atBottom, Math.max(120, window.innerHeight * 0.3));
      if (next) setActive(next);
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [ids]);
  const pin = useCallback((id: SectionId) => {
    pinnedUntil.current = Date.now() + 1000;
    setActive(id);
  }, []);
  return [active, pin] as const;
}

function GroupHeading({ title, description }: { title: string; description: string }) {
  return (
    <div className="flex flex-col gap-0.5 px-1">
      <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] opacity-60">{title}</h2>
      <p className="text-[13px] opacity-70">{description}</p>
    </div>
  );
}

function NavLink({
  section,
  active,
  onSelect,
  children,
  className,
}: {
  section: SectionDef;
  active: boolean;
  onSelect: (id: SectionId) => void;
  children?: ReactNode;
  className: string;
}) {
  const Icon = section.icon;
  return (
    <a
      href={`#${anchorId(section.id)}`}
      aria-current={active ? "true" : undefined}
      onClick={(event) => {
        event.preventDefault();
        onSelect(section.id);
      }}
      className={className}
    >
      <Icon size={15} className="shrink-0" />
      {section.label}
      {children}
    </a>
  );
}

export default function WorkspaceSettings({ focusSection }: { focusSection?: WorkspaceSettingsFocus } = {}) {
  useFocusSection(focusSection);
  const { companyId } = useSettingsAccess();
  const { isMember } = useCurrentUser();

  // The CRM panel needs a company; leave it out of the page and the nav without one.
  // Connected social accounts are managed by admins only.
  const groups = useMemo(
    () =>
      GROUPS.map((group) => ({
        ...group,
        sections: group.sections.filter(
          (section) => (section.id !== "crm" || companyId != null) && (section.id !== "social-accounts" || !isMember),
        ),
      })).filter((group) => group.sections.length > 0),
    [companyId, isMember],
  );
  const sectionIds = useMemo(() => groups.flatMap((group) => group.sections.map((section) => section.id)), [groups]);
  const [active, pinActive] = useActiveSection(sectionIds, focusSection ?? "profile");

  const select = (id: SectionId) => {
    pinActive(id);
    document.getElementById(anchorId(id))?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <header className="mb-6 px-1">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm opacity-70">Manage your account, your workspace, and the channels it uses.</p>
      </header>

      {/* Small screens: one scrollable row of sections */}
      <nav aria-label="Settings sections" className="-mx-4 mb-6 overflow-x-auto px-4 lg:hidden">
        <div className="flex w-max gap-2">
          {groups.flatMap((group) => group.sections).map((section) => (
            <NavLink
              key={section.id}
              section={section}
              active={active === section.id}
              onSelect={select}
              className={cn(
                "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-2 text-[12px] font-semibold transition-colors",
                active === section.id
                  ? "border-transparent bg-[#2ae9c9] text-dash-dark"
                  : "border-black/5 bg-white text-gray-700 hover:bg-gray-50",
              )}
            />
          ))}
        </div>
      </nav>

      <div className="lg:grid lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:gap-8">
        {/* Large screens: grouped, sticky side nav */}
        <aside className="hidden lg:block">
          <nav
            aria-label="Settings sections"
            className="exec-light-card-shadow sticky top-24 flex flex-col gap-5 rounded-2xl border border-black/5 bg-white p-3"
          >
            {groups.map((group) => (
              <div key={group.id} className="flex flex-col gap-0.5">
                <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-gray-400">{group.title}</p>
                {group.sections.map((section) => (
                  <NavLink
                    key={section.id}
                    section={section}
                    active={active === section.id}
                    onSelect={select}
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors",
                      active === section.id
                        ? "bg-dash-dark text-white"
                        : "text-gray-600 hover:bg-gray-50 hover:text-dash-dark",
                    )}
                  />
                ))}
              </div>
            ))}
          </nav>
        </aside>

        <div className="flex min-w-0 flex-col gap-10">
          {groups.map((group) => (
            <section key={group.id} aria-labelledby={`settings-group-${group.id}`} className="flex flex-col gap-4">
              <div id={`settings-group-${group.id}`}>
                <GroupHeading title={group.title} description={group.description} />
              </div>
              {group.sections.map(({ id, Panel }) => (
                <div key={id} id={anchorId(id)} className="scroll-mt-24">
                  <Panel />
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
