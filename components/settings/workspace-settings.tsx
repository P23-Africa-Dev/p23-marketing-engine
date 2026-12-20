"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  BarChart3,
  Building2,
  ChevronDown,
  FileText,
  Flame,
  Globe,
  HeartPulse,
  Inbox,
  KeyRound,
  Kanban,
  Layers,
  LayoutGrid,
  Lightbulb,
  Mail,
  MessageCircle,
  Send,
  ShieldAlert,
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
import { SettingsButton, SettingsDialog, UnsavedChangesContext } from "@/components/settings/settings-ui";
import { cn } from "@/lib/utils/sample";
import { isFeatureEnabled } from "@/lib/config/feature-flags";

/**
 * Business-rule groups and their nav entries: one per group id in the backend
 * SettingsRegistry (backend/app/Support/Settings/SettingsRegistry.php). A group
 * missing here has no screen, so add new groups to both.
 */
export const RULE_SECTIONS = [
  { id: "rules-hot-leads", group: "hot_leads", label: "Hot leads & scoring", icon: Flame },
  { id: "rules-intake", group: "intake", label: "Lead intake & routing", icon: Inbox },
  { id: "rules-customer-health", group: "customer_health", label: "Customer health", icon: HeartPulse },
  { id: "rules-engines", group: "engines", label: "Engines & pricing", icon: Layers },
  { id: "rules-attribution", group: "attribution", label: "Lead sources", icon: Signpost },
  { id: "rules-dashboard", group: "dashboard", label: "Dashboard & forecast", icon: TrendingUp },
  { id: "rules-website-analytics", group: "website_analytics", label: "Website analytics", icon: Globe },
  { id: "rules-traffic-sources", group: "traffic_sources", label: "Traffic sources", icon: Share2 },
  { id: "rules-social-analytics", group: "social_analytics", label: "Social account analytics", icon: BarChart3 },
  { id: "rules-insights", group: "insights", label: "Insights", icon: Lightbulb, flag: "insights" },
  { id: "rules-email-automation", group: "email_automation", label: "Email automation", icon: Mail, flag: "campaigns" },
  { id: "rules-reports", group: "reports", label: "Reports", icon: FileText, flag: "reports" },
  { id: "rules-outreach-limits", group: "outreach_limits", label: "Outreach limits", icon: Send },
] as const;

type RuleSectionId = (typeof RULE_SECTIONS)[number]["id"];

export type WorkspaceSettingsFocus = "email-accounts" | "crm" | "whatsapp" | "social-accounts" | RuleSectionId | "module-setup";

type SectionId = "profile" | "password" | "email-accounts" | "organisation" | "team" | "crm" | "whatsapp" | "social-accounts" | RuleSectionId | "module-setup";

type SectionDef = { id: SectionId; label: string; icon: LucideIcon; Panel: ComponentType };

/** `sensitive` groups are fenced off: marked in the menu and hidden from members. */
type GroupDef = { id: string; title: string; description: string; sensitive?: boolean; sections: SectionDef[] };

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
    description:
      "How P23 scores, routes and counts leads, customers and traffic. These drive points, scores and the figures on every dashboard, so they open locked: only owners can unlock and change them.",
    sensitive: true,
    sections: [
      // A module hidden by its feature flag also hides its rules screen.
      ...RULE_SECTIONS.filter((s) => !("flag" in s) || isFeatureEnabled(s.flag)).map(({ id, group, label, icon }) => {
        const Panel = () => <RuleSettingsPanel groupId={group} />;
        Panel.displayName = `RuleSettings(${group})`;
        return { id, label, icon, Panel } as SectionDef;
      }),
      { id: "module-setup", label: "Module setup", icon: LayoutGrid, Panel: ModuleLinksPanel },
    ],
  },
];

const SECTION_PARAM = "section";

function NavItem({
  section,
  active,
  sensitive,
  onSelect,
  variant,
}: {
  section: SectionDef;
  active: boolean;
  sensitive?: boolean;
  onSelect: (id: SectionId) => void;
  variant: "side" | "chip";
}) {
  const Icon = section.icon;
  return (
    <a
      href={`/settings?${SECTION_PARAM}=${section.id}`}
      aria-current={active ? "page" : undefined}
      data-section={section.id}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        onSelect(section.id);
      }}
      className={cn(
        variant === "side"
          ? "flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-[13px] font-medium transition-colors"
          : "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-2 text-[12px] font-semibold transition-colors",
        variant === "side" &&
          (active
            ? sensitive
              ? "bg-amber-600 text-white"
              : "bg-dash-dark text-white"
            : sensitive
              ? "text-amber-900/80 hover:bg-amber-50 hover:text-amber-900"
              : "text-gray-600 hover:bg-gray-50 hover:text-dash-dark"),
        variant === "chip" &&
          (active
            ? sensitive
              ? "border-transparent bg-amber-500 text-white"
              : "border-transparent bg-[#2ae9c9] text-dash-dark"
            : sensitive
              ? "border-amber-200 bg-amber-50 text-amber-900"
              : "border-black/5 bg-white text-gray-700 hover:bg-gray-50"),
      )}
    >
      <Icon size={15} className="shrink-0" />
      <span className={cn(variant === "side" && "truncate")}>{section.label}</span>
    </a>
  );
}

/**
 * Tracks which screens have unsaved edits; asks before leaving one, and warns
 * when the tab is closed or reloaded with edits pending.
 */
function useUnsavedGuard() {
  const dirty = useRef(new Set<string>());
  const [count, setCount] = useState(0);
  const report = useCallback((key: string, isDirty: boolean) => {
    const had = dirty.current.has(key);
    if (isDirty && !had) dirty.current.add(key);
    else if (!isDirty && had) dirty.current.delete(key);
    else return;
    setCount(dirty.current.size);
  }, []);
  useEffect(() => {
    if (count === 0) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [count]);
  return { report, hasUnsaved: count > 0, clear: () => (dirty.current.clear(), setCount(0)) };
}

/** Height of the app's top bar, so the settings page can fill the rest of the window. */
function useHeaderHeight() {
  const [height, setHeight] = useState(72);
  useEffect(() => {
    const header = document.querySelector<HTMLElement>(".dashboard-shell > header");
    if (!header) return;
    const measure = () => setHeight(Math.ceil(header.getBoundingClientRect().height));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);
  return height;
}

/** The business rules, folded away FAQ-style until someone opens them. */
function SensitiveGroup({
  group,
  open,
  onToggle,
  activeId,
  onSelect,
}: {
  group: GroupDef;
  open: boolean;
  onToggle: () => void;
  activeId: SectionId;
  onSelect: (id: SectionId) => void;
}) {
  const inside = group.sections.some((section) => section.id === activeId);
  const listId = `settings-group-${group.id}`;
  return (
    <div className="-mx-1 flex flex-col rounded-xl border border-amber-200 bg-amber-50/60 p-1">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={onToggle}
        className={cn(
          "flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-amber-100/70",
          inside && !open && "bg-amber-100",
        )}
      >
        <ShieldAlert size={15} className="shrink-0 self-start text-amber-700" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-1.5">
            <span className="whitespace-nowrap text-[10px] font-bold uppercase tracking-[0.14em] text-amber-800">{group.title}</span>
            <span className="rounded-full bg-amber-200/70 px-1.5 py-px text-[9px] font-bold uppercase tracking-wider text-amber-800">Sensitive</span>
          </span>
          <span className="text-[11px] leading-snug text-amber-900/70">{open ? "Each screen opens locked" : `${group.sections.length} screens · open to view`}</span>
        </span>
        <ChevronDown size={15} className={cn("shrink-0 text-amber-700 transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <div id={listId} className="mt-1 flex flex-col gap-0.5">
          {group.sections.map((section) => (
            <NavItem key={section.id} section={section} sensitive active={activeId === section.id} onSelect={onSelect} variant="side" />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function WorkspaceSettingsScreen({ focusSection }: { focusSection?: WorkspaceSettingsFocus }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { companyId } = useSettingsAccess();
  const { isMember, user: currentUser } = useCurrentUser();
  const canManageSocial = currentUser?.can_manage_social === true;
  const guard = useUnsavedGuard();
  const [pending, setPending] = useState<SectionId | null>(null);

  // CRM needs a company. Social accounts and the business rules are for admins:
  // members don't see them at all.
  const groups = useMemo(
    () =>
      GROUPS.filter((group) => !(group.sensitive && isMember))
        .map((group) => ({
          ...group,
          sections: group.sections.filter((section) => (section.id !== "crm" || companyId != null) && (section.id !== "social-accounts" || !isMember || canManageSocial)),
        }))
        .filter((group) => group.sections.length > 0),
    [companyId, isMember, canManageSocial],
  );

  const requested = searchParams.get(SECTION_PARAM) ?? focusSection ?? "profile";
  const activeGroup = groups.find((group) => group.sections.some((section) => section.id === requested)) ?? groups[0];
  const active = activeGroup.sections.find((section) => section.id === requested) ?? activeGroup.sections[0];

  const go = useCallback(
    (id: SectionId) => {
      guard.clear();
      setPending(null);
      router.push(`/settings?${SECTION_PARAM}=${id}`, { scroll: false });
    },
    [guard, router],
  );
  const select = (id: SectionId) => {
    if (id === active.id && pathname === "/settings") return;
    if (guard.hasUnsaved) setPending(id);
    else go(id);
  };

  // The sensitive group starts folded away; it opens when one of its screens is open.
  const [sensitiveOpen, setSensitiveOpen] = useState(Boolean(activeGroup.sensitive));
  const [openedFor, setOpenedFor] = useState(active.id);
  if (openedFor !== active.id) {
    setOpenedFor(active.id);
    if (activeGroup.sensitive) setSensitiveOpen(true);
  }

  // Each screen starts at its top, and the selected chip stays in view on small screens.
  const content = useRef<HTMLElement>(null);
  useEffect(() => {
    content.current?.scrollTo?.({ top: 0 });
    document.querySelector(`[data-chip-row] [data-section="${active.id}"]`)?.scrollIntoView?.({ block: "nearest", inline: "center" });
  }, [active.id]);

  const top = useHeaderHeight();
  const Panel = active.Panel;

  return (
    <div
      className="mx-auto flex w-full max-w-[1440px] flex-col px-4 py-6 sm:px-6 lg:h-[calc(100dvh-var(--settings-top))] lg:px-8 lg:pb-6"
      style={{ ["--settings-top" as string]: `${top}px` }}
    >
      <header className="mb-5 shrink-0 px-1">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm opacity-70">Manage your account, your workspace, and the channels it uses.</p>
      </header>

      {/* Small screens: one scrollable row of sections */}
      <nav aria-label="Settings sections" data-chip-row className="-mx-4 mb-6 overflow-x-auto px-4 lg:hidden">
        <div className="flex w-max gap-2">
          {groups.flatMap((group) => {
            const chips = group.sections.map((section) => (
              <NavItem key={section.id} section={section} sensitive={group.sensitive} active={active.id === section.id} onSelect={select} variant="chip" />
            ));
            if (!group.sensitive) return chips;
            return [
              <button
                key={`${group.id}-toggle`}
                type="button"
                aria-expanded={sensitiveOpen}
                onClick={() => setSensitiveOpen((open) => !open)}
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-amber-300 bg-amber-100 px-3.5 py-2 text-[12px] font-semibold text-amber-900"
              >
                <ShieldAlert size={14} /> {group.title}
                <ChevronDown size={14} className={cn("transition-transform", sensitiveOpen && "rotate-180")} />
              </button>,
              ...(sensitiveOpen ? chips : []),
            ];
          })}
        </div>
      </nav>

      <div className="lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[17.5rem_minmax(0,1fr)] lg:gap-8">
        {/* Large screens: grouped side menu, scrolling on its own */}
        <aside className="hidden min-h-0 lg:block">
          <nav
            aria-label="Settings sections"
            className="exec-light-card-shadow settings-scroll flex h-full flex-col gap-5 overflow-y-auto overscroll-contain rounded-2xl border border-black/5 bg-white p-3"
          >
            {groups.map((group) =>
              group.sensitive ? (
                <SensitiveGroup
                  key={group.id}
                  group={group}
                  open={sensitiveOpen}
                  onToggle={() => setSensitiveOpen((open) => !open)}
                  activeId={active.id}
                  onSelect={select}
                />
              ) : (
                <div key={group.id} className="flex flex-col gap-0.5">
                  <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-gray-400">{group.title}</p>
                  {group.sections.map((section) => (
                    <NavItem key={section.id} section={section} active={active.id === section.id} onSelect={select} variant="side" />
                  ))}
                </div>
              ),
            )}
          </nav>
        </aside>

        {/* The open screen, scrolling on its own */}
        <main
          ref={content}
          className="settings-scroll flex min-w-0 flex-col gap-4 lg:h-full lg:overflow-y-auto lg:overscroll-contain lg:px-1 lg:pb-2"
          aria-labelledby="settings-screen-title"
        >
          <div className="flex flex-col gap-0.5 px-1">
            <p className={cn("text-[11px] font-bold uppercase tracking-[0.14em]", activeGroup.sensitive ? "text-amber-700" : "opacity-60")}>
              {activeGroup.title}
            </p>
            <h2 id="settings-screen-title" className="sr-only">
              {active.label}
            </h2>
            <p className="text-[13px] opacity-70">{activeGroup.description}</p>
          </div>
          <UnsavedChangesContext.Provider value={guard.report}>
            {/* Keyed so every screen starts fresh and loads only its own data. */}
            <div key={active.id} id={`settings-${active.id}`}>
              <Panel />
            </div>
          </UnsavedChangesContext.Provider>
        </main>
      </div>

      {pending ? (
        <SettingsDialog
          title="Leave without saving?"
          tone="warning"
          icon={<ShieldAlert size={18} />}
          onClose={() => setPending(null)}
          footer={
            <>
              <SettingsButton variant="secondary" onClick={() => setPending(null)}>
                Stay and keep editing
              </SettingsButton>
              <SettingsButton onClick={() => go(pending)}>Leave and discard</SettingsButton>
            </>
          }
        >
          You have changes on this screen that haven&apos;t been saved. If you leave now they&apos;re discarded.
        </SettingsDialog>
      ) : null}
    </div>
  );
}

/**
 * Settings shows one screen at a time, chosen from the side menu; the open
 * screen is in the address (`/settings?section=team`), so links and the back
 * button work. Older addresses like /settings/crm open their screen directly.
 */
export default function WorkspaceSettings({ focusSection }: { focusSection?: WorkspaceSettingsFocus } = {}) {
  return (
    <Suspense fallback={null}>
      <WorkspaceSettingsScreen focusSection={focusSection} />
    </Suspense>
  );
}
