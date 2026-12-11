"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useAuthStore } from "@/store/auth";
import { clearAuthSession, getAuthTokenFromDocument } from "@/lib/auth/session";
import { logoutFromSalesEngine } from "@/lib/api/sales-engine-native-auth";
import { getSalesEngineToken, clearSalesEngineSession } from "@/lib/sales-engine/session";
import { getMarketingToken, logoutFromMarketingEngine } from "@/lib/api/marketing-engine";
import { isMarketingAuth } from "@/lib/config/auth-provider";
import {
  ChevronDown,
  Menu,
  X,
  LogOut,
  Settings,
  BarChart3,
  Users,
  Search,
  Bell,
  FileSpreadsheet,
  Sparkles,
  Archive,
  Smartphone,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils/sample";
import LogoutModal from "@/components/ui/logout-modal";
import { resolveAvatarSrc } from "@/lib/avatar";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useP23Theme } from "@/components/providers/theme-provider";
import { isFeatureEnabled, type FeatureFlagKey } from "@/lib/config/feature-flags";
import { P23BrandMark } from "@/components/brand/p23-brand-mark";
import { setViewPreference } from "@/lib/pwa/view-preference";
import { classifyDevice } from "@/lib/pwa/device";

/** Phones/tablets only — the mobile drawer renders client-side, so no hydration mismatch. */
function isTouchDevice(): boolean {
  return typeof navigator !== "undefined" && classifyDevice(navigator.userAgent) !== "desktop";
}
import { NavItemIcon, type NavIconName } from "./nav-icons";
import { CommandPaletteModal } from "./command-palette";

type NavItem = {
  name: string;
  href: string;
  icon: NavIconName;
  adminOnly?: boolean;
  hasChevron?: boolean;
  featureFlag?: FeatureFlagKey;
};

const primaryNavItems: NavItem[] = [
  { name: "Dashboard", href: "/dashboard", icon: "dashboard", featureFlag: "dashboard" },
  { name: "Smart Leads", href: "/smart-leads", icon: "smartLeads", featureFlag: "smartLeads" },
  { name: "Social Listening", href: "/social-listening", icon: "socialListening", featureFlag: "socialListening" },
  { name: "CRM", href: "/crm", icon: "crm", featureFlag: "crm" },
  { name: "Customers", href: "/customers", icon: "customers", featureFlag: "customers" },
  { name: "Campaigns", href: "/campaigns", icon: "campaigns", hasChevron: true, featureFlag: "campaigns" },
  { name: "Reports", href: "/reports", icon: "reports", featureFlag: "reports" },
];

const RECENT_NOTIFICATIONS = [
  { id: "n1", title: "New opportunity created", detail: "by Amara Okafor · 3m ago", badge: "Opportunity", href: "/crm" },
  { id: "n2", title: "Deal moved to Negotiation", detail: "by Tunde Bello · 15m ago", badge: "Deal", href: "/crm" },
  { id: "n3", title: "New lead captured from Website", detail: "TechGlobal Ltd · 22m ago", badge: "Lead", href: "/crm" },
  { id: "n4", title: "Duplicate collision detected", detail: "Phone match in review queue · 1h ago", badge: "Review", href: "/duplicates" },
];

export function Navbar({ inMobileApp = false }: { inMobileApp?: boolean } = {}) {
  const pathname = usePathname();
  const router = useRouter();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);

  const profileRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  const user = useAuthStore((s) => s.user);
  const clearUser = useAuthStore((s) => s.clearUser);
  const { isAdminOrOwner } = useCurrentUser();
  const { theme } = useP23Theme();

  const visibleNavItems = primaryNavItems.filter(
    (item) =>
      (!item.featureFlag || isFeatureEnabled(item.featureFlag)) &&
      (!item.adminOnly || isAdminOrOwner)
  );

  // Global ⌘K / Ctrl+K shortcut for Command Palette
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsSearchOpen((v) => !v);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  async function handleLogout() {
    try {
      if (isMarketingAuth) {
        await logoutFromMarketingEngine(getMarketingToken() ?? getAuthTokenFromDocument());
      } else {
        const token = getSalesEngineToken() ?? getAuthTokenFromDocument();
        if (token) {
          await logoutFromSalesEngine(token);
        }
        // Also revoke a Legacy workspace token, if one was connected.
        await logoutFromMarketingEngine();
      }
    } catch {
      // Continue local logout cleanup
    }

    clearAuthSession();
    clearSalesEngineSession();
    clearUser();
    if (typeof window !== "undefined") {
      window.location.href = "/login";
    } else {
      router.push("/login");
    }
  }

  const userInitials = (() => {
    const name = user?.name?.trim();
    if (!name) return "EN";
    const parts = name.split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  })();

  const isLight = theme === "light";

  return (
    <>
      <header
        className={`sticky top-0 z-50 w-full backdrop-blur-md transition-colors bg-[#081e24]/95 border-b border-white/[0.08] ${
          inMobileApp ? "pt-[env(safe-area-inset-top)]" : ""
        }`}
      >
      <nav
        className="w-full max-w-[1640px] mx-auto px-4 sm:px-6 lg:px-10 py-3.5 flex items-center justify-between gap-4 relative"
        data-testid="p23-navbar"
      >
        {/* Left: Official P23 Africa Wordmark */}
        <Link
          href="/dashboard"
          aria-label="P23 Africa Dashboard"
          className="flex items-center shrink-0 group"
        >
          <P23BrandMark
            height={32}
            className="transition-opacity duration-200 group-hover:opacity-90"
          />
        </Link>

        {/* Center: Primary Navigation Links (Factory-style hairline left icons, no outer dock) */}
        <div className="hidden xl:flex items-center gap-1.5 2xl:gap-2">
          {visibleNavItems.map((item) => {
            const isActive =
              item.href === "/dashboard"
                ? pathname === "/dashboard"
                : item.href === "/crm"
                ? pathname.startsWith("/crm") || pathname.startsWith("/duplicates")
                : item.href === "/campaigns"
                ? pathname.startsWith("/campaigns") || pathname.startsWith("/email-automation")
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.name}
                href={item.href}
                className={cn(
                  "group px-3.5 py-1.5 rounded-full text-[13px] font-medium transition-all duration-200 flex items-center gap-2 whitespace-nowrap",
                  isActive
                    ? "bg-[#2ae9c9] text-[#022228] font-semibold shadow-xs"
                    : "text-white/60 hover:text-white hover:bg-white/[0.06]"
                )}
              >
                <NavItemIcon
                  name={item.icon}
                  size={18}
                  strokeWidth={isActive ? 1.25 : 0.85}
                  className={cn(
                    "shrink-0 transition-opacity duration-200",
                    isActive
                      ? "opacity-100"
                      : "opacity-65 group-hover:opacity-100"
                  )}
                />
                <span>{item.name}</span>
                {item.hasChevron && (
                  <ChevronDown
                    size={12}
                    className={cn("opacity-60", isActive && "opacity-90")}
                  />
                )}
              </Link>
            );
          })}
        </div>

        {/* Right Side Controls: Search (⌘K), Notifications, Profile Avatar */}
        <div className="flex items-center gap-2.5 sm:gap-3">
          {/* Search Trigger Pill */}
          <button
            type="button"
            onClick={() => setIsSearchOpen(true)}
            aria-label="Search leads, companies, or screens"
            data-testid="navbar-search-trigger"
            className="hidden md:flex items-center justify-between gap-4 px-3.5 py-2 rounded-full border border-[#294f5d]/70 bg-[#0c2a32]/85 text-white/70 hover:text-white hover:border-[#2ae9c9]/60 text-xs transition-all cursor-pointer min-w-[210px] lg:min-w-[245px]"
          >
            <span className="flex items-center gap-2 truncate">
              <Search size={13.5} className="opacity-75 shrink-0" />
              <span className="truncate">Search leads, companies...</span>
            </span>
            <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded border border-white/15 bg-white/[0.07] text-white/80 shrink-0">
              ⌘K
            </kbd>
          </button>

          {/* Notification Bell + Dropdown */}
          <div ref={notifRef} className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              aria-label="Notifications"
              className="w-9 h-9 rounded-full border border-[#294f5d]/70 bg-[#0c2a32]/85 text-white/85 hover:text-white hover:border-[#2ae9c9]/60 flex items-center justify-center transition-all cursor-pointer relative"
            >
              <Bell size={15} />
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-[#081e24]" />
            </button>

            <AnimatePresence>
              {notifOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.96 }}
                  transition={{ duration: 0.14 }}
                  className="fixed inset-x-4 top-[72px] w-auto sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2.5 sm:w-80 rounded-2xl border border-[#294f5d]/70 bg-[#081e24] text-white shadow-2xl overflow-hidden z-[70]"
                >
                  <div className="px-4 py-3 border-b border-current/10 flex items-center justify-between">
                    <span className="text-xs font-bold">Live Activity Feed</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 font-semibold">
                      4 New
                    </span>
                  </div>
                  <div className="divide-y divide-current/5 max-h-72 overflow-y-auto">
                    {RECENT_NOTIFICATIONS.map((item) => (
                      <Link
                        key={item.id}
                        href={item.href}
                        onClick={() => setNotifOpen(false)}
                        className="block px-4 py-3 hover:bg-current/5 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold truncate">{item.title}</p>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-400 font-medium shrink-0">
                            {item.badge}
                          </span>
                        </div>
                        <p className="text-[11px] opacity-60 mt-0.5">{item.detail}</p>
                      </Link>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* User Avatar Pill ("EN") & Profile Dropdown */}
          <div ref={profileRef} className="relative">
            <button
              type="button"
              aria-label="Profile menu"
              aria-expanded={profileOpen}
              onClick={() => setProfileOpen((v) => !v)}
              className="flex items-center gap-1.5 p-1 pr-2.5 rounded-full border border-[#294f5d]/70 bg-[#0c2a32]/85 text-white/85 hover:text-white hover:border-[#2ae9c9]/60 transition-all focus:outline-none group cursor-pointer"
            >
              <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold tracking-tight transition-transform group-hover:scale-105 shadow-sm bg-[#2ae9c9] text-[#022228]">
                {userInitials}
              </div>
              <ChevronDown
                size={14}
                className={cn(
                  "opacity-70 group-hover:opacity-100 transition-transform duration-200 shrink-0",
                  profileOpen && "rotate-180"
                )}
              />
            </button>

            <AnimatePresence>
              {profileOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.96 }}
                  transition={{ duration: 0.15, ease: "easeOut" }}
                  className={cn(
                    "absolute right-0 top-full mt-3 w-60 border rounded-2xl shadow-2xl overflow-hidden z-50",
                    isLight
                      ? "bg-white border-slate-200 text-[#022228]"
                      : "bg-[#13131f] border-white/10 text-white"
                  )}
                >
                  <div className="px-4 py-3.5 border-b border-current/10 flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-purple-500/20 border border-purple-400/30 flex items-center justify-center shrink-0 text-xs font-bold text-purple-300 overflow-hidden">
                      {user?.avatar ? (
                        <Image
                          src={resolveAvatarSrc(user.avatar)}
                          alt="Profile"
                          width={36}
                          height={36}
                          className="w-full h-full object-cover rounded-full"
                          unoptimized
                        />
                      ) : (
                        userInitials
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">
                        {user?.name ?? "Emmanuel Nwachukwu"}
                      </p>
                      <p className="text-[11px] opacity-60 truncate">
                        {user?.email ?? "emmanuel@p23africa.com"}
                      </p>
                    </div>
                  </div>

                  <div className="p-1.5">
                    {isFeatureEnabled("websiteEnquiryDemo") && (
                      <Link
                        href="/demo/enquiry"
                        onClick={() => setProfileOpen(false)}
                        className="w-full flex items-center gap-3 px-3 py-2 rounded-xl opacity-85 hover:opacity-100 hover:bg-current/5 transition-colors text-xs font-medium"
                      >
                        <FileSpreadsheet size={14} className="text-emerald-400" />
                        Website Enquiry Demo
                      </Link>
                    )}
                    {isFeatureEnabled("outreachWorkspace") && (
                      <Link
                        href="/sales-engine/outreach"
                        onClick={() => setProfileOpen(false)}
                        className="w-full flex items-center gap-3 px-3 py-2 rounded-xl opacity-85 hover:opacity-100 hover:bg-current/5 transition-colors text-xs font-medium"
                      >
                        <Sparkles size={14} className="text-purple-400" />
                        Outreach Workspace
                      </Link>
                    )}
                    {isAdminOrOwner && (
                      <>
                        {isFeatureEnabled("analytics") && (
                          <Link
                            href="/analytics"
                            onClick={() => setProfileOpen(false)}
                            className={cn(
                              "w-full flex items-center gap-3 px-3 py-2 rounded-xl transition-colors text-xs font-medium",
                              pathname.startsWith("/analytics")
                                ? "bg-[#2ae9c9]/15 text-[#2ae9c9] font-semibold"
                                : "opacity-85 hover:opacity-100 hover:bg-current/5"
                            )}
                          >
                            <BarChart3 size={14} className="text-[#2ae9c9]" />
                            Analytics
                          </Link>
                        )}
                        {isFeatureEnabled("userManagement") && (
                          <Link
                            href="/users"
                            onClick={() => setProfileOpen(false)}
                            className="w-full flex items-center gap-3 px-3 py-2 rounded-xl opacity-85 hover:opacity-100 hover:bg-current/5 transition-colors text-xs font-medium"
                          >
                            <Users size={14} />
                            User Management
                          </Link>
                        )}
                      </>
                    )}
                    {(isFeatureEnabled("websiteEnquiryDemo") ||
                      isFeatureEnabled("outreachWorkspace") ||
                      (isAdminOrOwner &&
                        (isFeatureEnabled("analytics") ||
                          isFeatureEnabled("userManagement")))) && (
                      <div className="my-1 border-t border-current/10" />
                    )}
                    {isFeatureEnabled("legacy") && (
                      <Link
                        href="/legacy"
                        onClick={() => setProfileOpen(false)}
                        className="w-full flex items-center gap-3 px-3 py-2 rounded-xl opacity-85 hover:opacity-100 hover:bg-current/5 transition-colors text-xs font-medium"
                      >
                        <Archive size={14} className="text-[#2ae9c9]" />
                        <span className="flex-1">Legacy</span>
                        <span className="text-[10px] opacity-50">P23 website</span>
                      </Link>
                    )}
                    <Link
                      href="/settings"
                      onClick={() => setProfileOpen(false)}
                      className="w-full flex items-center gap-3 px-3 py-2 rounded-xl opacity-85 hover:opacity-100 hover:bg-current/5 transition-colors text-xs font-medium"
                    >
                      <Settings size={14} />
                      Settings
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        setIsLogoutModalOpen(true);
                      }}
                      className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-red-400 hover:text-red-300 hover:bg-red-500/10 transition-colors text-xs font-medium cursor-pointer"
                    >
                      <LogOut size={14} />
                      Log out
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Mobile Hamburger Button */}
          <button
            type="button"
            className="xl:hidden p-2 rounded-xl transition-colors text-white/85 hover:text-white hover:bg-white/10"
            aria-label="Navigation menu"
            aria-expanded={isMobileMenuOpen}
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
          >
            {isMobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>
      </nav>
      </header>

      {/* Mobile Drawer (rendered outside sticky backdrop-blur header so fixed spans full viewport) */}
      <AnimatePresence>
          {isMobileMenuOpen && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setIsMobileMenuOpen(false)}
                className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[99] xl:hidden"
              />
              <motion.div
                initial={{ x: "100%" }}
                animate={{ x: 0 }}
                exit={{ x: "100%" }}
                transition={{ type: "spring", damping: 25, stiffness: 200 }}
                className="fixed top-0 right-0 bottom-0 w-[82%] max-w-sm border-l border-white/10 bg-[#081e24] text-white z-[100] xl:hidden p-6 flex flex-col gap-6 shadow-2xl overflow-y-auto"
              >
                <div className="flex justify-between items-center">
                  <Link
                    href="/dashboard"
                    aria-label="P23 Africa Dashboard"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="flex items-center"
                  >
                    <P23BrandMark height={28} />
                  </Link>
                  <button
                    type="button"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="p-2 opacity-60 hover:opacity-100"
                  >
                    <X size={24} />
                  </button>
                </div>

                {/* Mobile Search Trigger */}
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    setIsSearchOpen(true);
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border border-current/15 text-xs opacity-75"
                >
                  <Search size={14} />
                  <span>Search leads, companies...</span>
                </button>

                <div className="space-y-1">
                  {visibleNavItems.map((item) => {
                    const isActive =
                      item.href === "/dashboard"
                        ? pathname === "/dashboard"
                        : item.href === "/crm"
                        ? pathname.startsWith("/crm") || pathname.startsWith("/duplicates")
                        : item.href === "/campaigns"
                        ? pathname.startsWith("/campaigns") || pathname.startsWith("/email-automation")
                        : pathname.startsWith(item.href);
                    return (
                      <Link
                        key={item.name}
                        href={item.href}
                        onClick={() => setIsMobileMenuOpen(false)}
                        className={cn(
                          "group flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold transition-all",
                          isActive
                            ? "bg-[#2ae9c9] text-[#022228]"
                            : "text-white/70 hover:text-white hover:bg-white/[0.06]"
                        )}
                      >
                        <NavItemIcon
                          name={item.icon}
                          size={18}
                          strokeWidth={isActive ? 1.25 : 0.85}
                          className={cn(
                            "shrink-0 transition-opacity duration-200",
                            isActive
                              ? "opacity-100"
                              : "opacity-65 group-hover:opacity-100"
                          )}
                        />
                        <span>{item.name}</span>
                      </Link>
                    );
                  })}
                </div>

                <div className="mt-auto pt-4 border-t border-current/10 space-y-2">
                  {isAdminOrOwner && isFeatureEnabled("analytics") && (
                    <Link
                      href="/analytics"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className={cn(
                        "w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors",
                        pathname.startsWith("/analytics")
                          ? "bg-[#2ae9c9]/15 text-[#2ae9c9]"
                          : "opacity-80 hover:opacity-100 hover:bg-current/5"
                      )}
                    >
                      <BarChart3 size={15} className="text-[#2ae9c9]" />
                      <span>Analytics</span>
                    </Link>
                  )}
                  {isAdminOrOwner && isFeatureEnabled("userManagement") && (
                    <Link
                      href="/users"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-semibold opacity-80 hover:opacity-100 hover:bg-current/5 transition-colors"
                    >
                      <Users size={15} />
                      <span>User Management</span>
                    </Link>
                  )}
                  {isFeatureEnabled("legacy") && (
                    <Link
                      href="/legacy"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-semibold opacity-80 hover:opacity-100 hover:bg-current/5 transition-colors"
                    >
                      <Archive size={15} />
                      <span>Legacy</span>
                    </Link>
                  )}
                  <Link
                    href="/settings"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-semibold opacity-80 hover:opacity-100 hover:bg-current/5 transition-colors"
                  >
                    <Settings size={15} />
                    <span>Settings</span>
                  </Link>
                  {/* Phones only: switch back to the mobile app after "View desktop site". */}
                  {!inMobileApp && isTouchDevice() ? (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      setViewPreference("mobile");
                    }}
                    className="sm:hidden w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-semibold opacity-80 hover:opacity-100 hover:bg-current/5 transition-colors"
                  >
                    <Smartphone size={15} />
                    <span>Open mobile app</span>
                  </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      setIsLogoutModalOpen(true);
                    }}
                    className="w-full bg-red-500/10 p-3 rounded-xl flex items-center justify-center gap-2 text-red-400 text-xs font-bold cursor-pointer"
                  >
                    <LogOut size={16} />
                    <span>Log out</span>
                  </button>
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>

      <LogoutModal
        isOpen={isLogoutModalOpen}
        onClose={() => setIsLogoutModalOpen(false)}
        onConfirm={handleLogout}
      />

      <CommandPaletteModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
      />
    </>
  );
}
