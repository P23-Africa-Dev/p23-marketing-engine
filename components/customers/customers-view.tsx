"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Mail,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import {
  ENGINE_LABELS,
  ENGINE_SLUGS,
  STATUS_LABELS,
  STATUS_SLUGS,
  engineSlugFromLabel,
  formatDeltaPercent,
  formatUsd,
  toCustomerRecord,
  type CustomerEngine,
  type CustomerEngineSlug,
  type CustomerRecord,
  type CustomerStatus,
  type CustomerStatusSlug,
  type CustomersListFilters,
} from "@/lib/api/contracts/customers";
import { downloadCustomersExport } from "@/lib/api/customers";
import {
  useCreateCustomer,
  useCreateCustomerDeal,
  useCustomer,
  useCustomerOwners,
  useCustomers,
  useCustomersOverview,
  useCustomerTimeline,
  useLogCustomerActivity,
  useRenewCustomerEngagement,
} from "@/hooks/use-customers";
import { CustomerEmailModal } from "./customer-email-modal";

const PER_PAGE = 10;

const ENGINE_TABS: Array<{
  key: "All" | CustomerEngine;
  label: string;
}> = [
  { key: "All", label: "All" },
  { key: "B2B Market Entry", label: "B2B Market Entry" },
  { key: "Membership", label: "Membership" },
  { key: "Paid Programmes", label: "Paid Programmes" },
];

function EngineDot({ engine }: { engine: CustomerEngine | null }) {
  const color =
    engine === "B2B Market Entry"
      ? "#3b82f6"
      : engine === "Membership"
      ? "#8b5cf6"
      : "#10b981";
  return (
    <span
      className="w-2 h-2 rounded-full shrink-0"
      style={{ backgroundColor: color }}
    />
  );
}

function EnginePill({ engine }: { engine: CustomerEngine }) {
  const styles: Record<CustomerEngine, { bg: string; text: string }> = {
    "B2B Market Entry": { bg: "#e0f2fe", text: "#0369a1" },
    Membership: { bg: "#f3e8ff", text: "#7e22ce" },
    "Paid Programmes": { bg: "#dcfce7", text: "#15803d" },
  };
  const s = styles[engine];
  return (
    <span
      className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold"
      style={{ backgroundColor: s.bg, color: s.text }}
    >
      {engine}
    </span>
  );
}

function StatusBadge({ status, pinnedReason }: { status: CustomerStatus; pinnedReason?: string | null }) {
  const styles: Record<CustomerStatus, { bg: string; text: string }> = {
    Active: { bg: "#dcfce7", text: "#15803d" },
    "Renewal due": { bg: "#fef3c7", text: "#b45309" },
    Onboarding: { bg: "#f3e8ff", text: "#6d28d9" },
    "At risk": { bg: "#ffe4e6", text: "#be123c" },
    Churned: { bg: "#e2e8f0", text: "#475569" },
  };
  const s = styles[status];
  return (
    <span
      className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap"
      style={{ backgroundColor: s.bg, color: s.text }}
      title={pinnedReason ? `Pinned: ${pinnedReason}` : undefined}
    >
      {status}
      {pinnedReason ? " ·" : ""}
    </span>
  );
}

function HealthBar({ score }: { score: number }) {
  const gradient =
    score >= 70
      ? "linear-gradient(90deg, #34d399 0%, #a3e635 100%)"
      : score >= 50
      ? "linear-gradient(90deg, #fbbf24 0%, #f59e0b 100%)"
      : "linear-gradient(90deg, #fb7185 0%, #ef4444 100%)";

  return (
    <div className="flex items-center gap-2.5">
      <div className="w-12 h-1.5 rounded-full bg-slate-100 overflow-hidden shrink-0">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{
            width: `${Math.max(10, Math.min(100, score))}%`,
            background: gradient,
          }}
        />
      </div>
      <span className="text-[12.5px] font-semibold text-[#070b16] tabular-nums">
        {score}
      </span>
    </div>
  );
}

export function CustomersView() {
  // Deep link from notifications / reminders: /customers?customer=12
  const [pickedId, setSelectedId] = useState<number | null>(() => {
    if (typeof window === "undefined") return null;
    const fromUrl = Number(new URLSearchParams(window.location.search).get("customer"));
    return Number.isFinite(fromUrl) && fromUrl > 0 ? fromUrl : null;
  });
  const [checkedIds, setCheckedIds] = useState<Set<number>>(() => new Set());
  const [activeEngineTab, setActiveEngineTab] = useState<"All" | CustomerEngine>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | CustomerStatusSlug>("All");
  const [countryFilter, setCountryFilter] = useState<string>("All");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

  const [mobileDetailsOpen, setMobileDetailsOpen] = useState(false);
  const detailsDialogRef = useRef<HTMLDialogElement>(null);
  const swipeStartY = useRef<number | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchQuery.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  function selectCustomer(id: number) {
    setSelectedId(id);
    if (window.matchMedia("(max-width: 639px)").matches) {
      setMobileDetailsOpen(true);
    }
  }

  useEffect(() => {
    if (!mobileDetailsOpen) return;
    const dialog = detailsDialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const media = window.matchMedia("(max-width: 639px)");
    const closeOnDesktop = () => {
      if (!media.matches) setMobileDetailsOpen(false);
    };
    media.addEventListener("change", closeOnDesktop);
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
      media.removeEventListener("change", closeOnDesktop);
    };
  }, [mobileDetailsOpen]);

  // Interactive Modals & Toast
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [addCustomerOpen, setAddCustomerOpen] = useState(false);
  const [newDealOpen, setNewDealOpen] = useState(false);
  const [logActivityOpen, setLogActivityOpen] = useState(false);
  const [emailContact, setEmailContact] = useState<{ name: string; email: string } | null>(null);

  // Add Customer form state
  const [newCustName, setNewCustName] = useState("");
  const [newCustIndustry, setNewCustIndustry] = useState("");
  const [newCustCity, setNewCustCity] = useState("");
  const [newCustCountry, setNewCustCountry] = useState("");
  const [newCustEngine, setNewCustEngine] = useState<CustomerEngine>("B2B Market Entry");
  const [newCustLtv, setNewCustLtv] = useState("");
  const [newCustOwner, setNewCustOwner] = useState<string>("");
  const [newCustContactName, setNewCustContactName] = useState("");
  const [newCustContactEmail, setNewCustContactEmail] = useState("");

  // New Deal form state
  const [dealTitle, setDealTitle] = useState("");
  const [dealValue, setDealValue] = useState("");
  const [dealEngine, setDealEngine] = useState<CustomerEngineSlug | "">("");

  // Log Activity form state
  const [activityTitle, setActivityTitle] = useState("");
  const [activitySubtitle, setActivitySubtitle] = useState("");
  const [activityType, setActivityType] = useState<"note" | "call" | "meeting" | "email" | "qbr">("call");

  function showToast(msg: string) {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3400);
  }

  function errorMessage(error: unknown, fallback: string): string {
    return error instanceof Error && error.message ? error.message : fallback;
  }

  // --- Server data --------------------------------------------------------

  const listFilters = useMemo<CustomersListFilters>(() => ({
    engine: activeEngineTab === "All" ? undefined : engineSlugFromLabel(activeEngineTab),
    status: statusFilter === "All" ? undefined : statusFilter,
    include_churned: statusFilter === "churned" ? true : undefined,
    country: countryFilter === "All" ? undefined : countryFilter,
    q: debouncedQuery || undefined,
    page: currentPage,
    per_page: PER_PAGE,
  }), [activeEngineTab, statusFilter, countryFilter, debouncedQuery, currentPage]);

  const customersQuery = useCustomers(listFilters);
  const overviewQuery = useCustomersOverview(30);
  const ownersQuery = useCustomerOwners();

  const filteredCustomers = useMemo<CustomerRecord[]>(
    () => (customersQuery.data?.items ?? []).map((c) => toCustomerRecord(c)),
    [customersQuery.data],
  );
  // Until the user picks one, the first row is selected.
  const selectedId = pickedId ?? filteredCustomers[0]?.id ?? null;

  const detailQuery = useCustomer(selectedId);
  const timelineQuery = useCustomerTimeline(selectedId, 8);

  const createCustomerMutation = useCreateCustomer();
  const createDealMutation = useCreateCustomerDeal(selectedId);
  const logActivityMutation = useLogCustomerActivity(selectedId);
  const renewMutation = useRenewCustomerEngagement(selectedId);

  const facets = customersQuery.data?.facets;
  const pagination = customersQuery.data?.pagination;

  const selectedCustomer = useMemo<CustomerRecord | null>(() => {
    if (detailQuery.data && detailQuery.data.id === selectedId) {
      return toCustomerRecord(detailQuery.data, timelineQuery.data?.items ?? []);
    }
    return filteredCustomers.find((c) => c.id === selectedId) ?? null;
  }, [detailQuery.data, timelineQuery.data, filteredCustomers, selectedId]);

  const countries = useMemo(() => ["All", ...(facets?.countries ?? [])], [facets]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (statusFilter !== "All") count += 1;
    if (countryFilter !== "All") count += 1;
    return count;
  }, [statusFilter, countryFilter]);

  const allVisibleChecked =
    filteredCustomers.length > 0 &&
    filteredCustomers.every((c) => checkedIds.has(c.id));

  function toggleCheckAll() {
    if (allVisibleChecked) {
      setCheckedIds(new Set());
    } else {
      setCheckedIds(new Set(filteredCustomers.map((c) => c.id)));
    }
  }

  function toggleCheckRow(id: number) {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // Email Automation deep links carry the current audience (filters or the selected rows).
  const emailAutomationHref = useMemo(() => {
    const params = new URLSearchParams({ source: "customers" });
    if (checkedIds.size > 0) {
      params.set("customer_ids", Array.from(checkedIds).join(","));
    } else {
      if (listFilters.engine) params.set("engine", listFilters.engine);
      if (listFilters.status) params.set("segment", listFilters.status);
      if (listFilters.country) params.set("country", listFilters.country);
    }
    return `/email-automation?${params.toString()}`;
  }, [checkedIds, listFilters]);

  async function handleExportCsv() {
    try {
      const { blob, filename } = await downloadCustomersExport(listFilters);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`Exported ${(pagination?.total ?? 0).toLocaleString("en-US")} customers to CSV`);
    } catch (error) {
      showToast(errorMessage(error, "Export failed. Please try again."));
    }
  }

  function handleAddCustomer(e: React.FormEvent) {
    e.preventDefault();
    if (!newCustName.trim()) return;
    const value = newCustLtv.trim() === "" ? null : Math.max(0, Number(newCustLtv) || 0);

    createCustomerMutation.mutate(
      {
        name: newCustName.trim(),
        industry: newCustIndustry.trim() || null,
        city: newCustCity.trim() || null,
        country: newCustCountry.trim() || null,
        engine: engineSlugFromLabel(newCustEngine),
        value,
        currency: "USD",
        owner_user_id: newCustOwner ? Number(newCustOwner) : null,
        contacts: newCustContactName.trim()
          ? [{ name: newCustContactName.trim(), email: newCustContactEmail.trim() || null }]
          : [],
      },
      {
        onSuccess: ({ customer, merged }) => {
          setSelectedId(customer.id);
          setNewCustName("");
          setNewCustLtv("");
          setNewCustContactName("");
          setNewCustContactEmail("");
          setAddCustomerOpen(false);
          showToast(merged ? `${customer.name} already existed: purchase added to the account` : `Added ${customer.name} to Customers`);
        },
        onError: (error) => showToast(errorMessage(error, "Could not add the customer.")),
      },
    );
  }

  function handleCreateDeal(e: React.FormEvent) {
    e.preventDefault();
    if (!dealTitle.trim() || !selectedCustomer) return;
    const value = dealValue.trim() === "" ? null : Math.max(0, Number(dealValue) || 0);
    const title = dealTitle.trim();

    createDealMutation.mutate(
      { title, value, currency: "USD", engine: dealEngine || undefined },
      {
        onSuccess: () => {
          setDealTitle("");
          setDealValue("");
          setDealEngine("");
          setNewDealOpen(false);
          showToast(`Opportunity "${title}" created in the CRM for ${selectedCustomer.name}`);
        },
        onError: (error) => showToast(errorMessage(error, "Could not create the deal.")),
      },
    );
  }

  function handleLogActivity(e: React.FormEvent) {
    e.preventDefault();
    if (!activityTitle.trim() || !selectedCustomer) return;

    logActivityMutation.mutate(
      { type: activityType, title: activityTitle.trim(), body: activitySubtitle.trim() || null },
      {
        onSuccess: () => {
          setActivityTitle("");
          setActivitySubtitle("");
          setLogActivityOpen(false);
          showToast(`Activity logged for ${selectedCustomer.name}`);
        },
        onError: (error) => showToast(errorMessage(error, "Could not log the activity.")),
      },
    );
  }

  function handleRenew(engagementId: number, productName: string) {
    renewMutation.mutate(engagementId, {
      onSuccess: () => showToast(`${productName} renewed`),
      onError: (error) => showToast(errorMessage(error, "Could not record the renewal.")),
    });
  }

  function handleEmailContact(contact: { name: string; email: string | null; emailOptOut: boolean }) {
    if (!contact.email) {
      showToast(`${contact.name} has no email address yet`);
      return;
    }
    if (contact.emailOptOut) {
      showToast(`${contact.name} has opted out of email`);
      return;
    }
    if (selectedCustomer?.emailLeadId) {
      setMobileDetailsOpen(false);
      setEmailContact({ name: contact.name, email: contact.email });
    } else {
      window.location.assign(`mailto:${contact.email}`);
    }
  }

  const overview = overviewQuery.data;
  const engineCount = (key: "All" | CustomerEngine): number => {
    const counts = facets?.engines;
    if (!counts) return 0;
    return key === "All" ? counts.all : counts[engineSlugFromLabel(key)] ?? 0;
  };
  const totalDelta = formatDeltaPercent(overview?.total_customers.delta_percent);
  const activeDelta = formatDeltaPercent(overview?.active_accounts.delta_percent);
  const ltvDelta = formatDeltaPercent(overview?.avg_lifetime_value.delta_percent);
  const churnDelta = overview?.churn_rate.delta_points ?? 0;
  const metrics = {
    totalCustomers: {
      value: overview?.total_customers.value ?? 0,
      formatted: (overview?.total_customers.value ?? 0).toLocaleString("en-US"),
      subtext: `+${(overview?.total_customers.new_this_period ?? 0).toLocaleString("en-US")} converted in the last 30 days`,
    },
    activeAccounts: {
      formatted: (overview?.active_accounts.value ?? 0).toLocaleString("en-US"),
      subtext: `${overview?.active_accounts.share_percent ?? 0}% of all customers`,
    },
    avgLifetimeValue: {
      formatted: formatUsd(overview?.avg_lifetime_value.value_usd ?? 0),
      subtext: "across all engines",
    },
    churnRate: {
      formatted: `${overview?.churn_rate.value_percent ?? 0}%`,
      subtext: "last 30 days · lower is better",
    },
    engineCounts: {
      all: overview?.engine_counts.all ?? 0,
      "B2B Market Entry": overview?.engine_counts.b2b_market_entry ?? 0,
      Membership: overview?.engine_counts.membership ?? 0,
      "Paid Programmes": overview?.engine_counts.paid_programmes ?? 0,
    } as Record<"all" | CustomerEngine, number>,
  };
  const enginesInUse = ENGINE_SLUGS.filter((slug) => (overview?.engine_counts[slug] ?? 0) > 0).length;
  const totalRows = pagination?.total ?? 0;
  const lastPage = pagination?.last_page ?? 1;
  const pageNumbers = useMemo(() => {
    const pages = new Set<number>([1, lastPage, currentPage - 1, currentPage, currentPage + 1]);
    return Array.from(pages).filter((p) => p >= 1 && p <= lastPage).sort((a, b) => a - b);
  }, [currentPage, lastPage]);

  const customerInspector = selectedCustomer ? (
          <div
            className="p23-bento-card p-5 space-y-5"
            data-testid="customer-inspector-card"
          >
            {/* Inspector Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="w-11 h-11 rounded-2xl flex items-center justify-center text-xs font-bold shrink-0"
                  style={{
                    backgroundColor: selectedCustomer.avatarBg,
                    color: selectedCustomer.avatarText,
                  }}
                >
                  {selectedCustomer.initials}
                </div>
                <div className="min-w-0">
                  <h2
                    className="text-[16px] font-bold text-[#070b16] truncate"
                    data-testid="inspector-customer-name"
                  >
                    {selectedCustomer.name}
                  </h2>
                  <p className="text-[11.5px] text-[#64748b] truncate mt-0.5">
                    {selectedCustomer.industry} · {selectedCustomer.city},{" "}
                    {selectedCustomer.country} · since {selectedCustomer.sinceLabel}
                  </p>
                </div>
              </div>

              <StatusBadge status={selectedCustomer.status} pinnedReason={selectedCustomer.pinnedReason} />
            </div>

            {/* Lifetime Value Hero Gradient Box */}
            <div className="p23-hero-revenue-card p-4.5 space-y-3">
              <div>
                <span
                  className="text-[11.5px] font-semibold"
                  style={{ color: "var(--p23-hero-text)" }}
                >
                  Lifetime value
                </span>
                <div
                  className="text-[30px] font-extrabold tracking-tight leading-tight mt-0.5 tabular-nums"
                  style={{ color: "var(--p23-hero-text)" }}
                  data-testid="inspector-ltv"
                >
                  {selectedCustomer.lifetimeValueFormatted}
                </div>
                <p
                  className="text-[11.5px] font-medium mt-0.5"
                  style={{ color: "var(--p23-hero-subtext)" }}
                >
                  {selectedCustomer.ltvDelta90dFormatted}
                </p>
              </div>

              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => { setMobileDetailsOpen(false); setNewDealOpen(true); }}
                  data-testid="inspector-new-deal-btn"
                  className="px-3.5 py-1.5 rounded-full text-xs font-semibold transition-transform active:scale-95 cursor-pointer"
                  style={{
                    backgroundColor: "#0c1116",
                    color: "#ffffff",
                  }}
                >
                  New deal
                </button>
                <button
                  type="button"
                  onClick={() => { setMobileDetailsOpen(false); setLogActivityOpen(true); }}
                  data-testid="inspector-log-activity-btn"
                  className="px-3.5 py-1.5 rounded-full text-xs font-semibold transition-transform active:scale-95 cursor-pointer"
                  style={{
                    backgroundColor: "rgba(255, 255, 255, 0.42)",
                    color: "#0c1116",
                    border: "1px solid rgba(12, 17, 22, 0.14)",
                  }}
                >
                  Log activity
                </button>
              </div>
            </div>

            {/* 3 Mini Stat Boxes: DEALS WON, OPEN OPPS, HEALTH */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-[#f8fafc] border border-slate-200/70 p-3">
                <span className="block text-[9.5px] font-bold uppercase tracking-wider text-[#94a3b8]">
                  DEALS WON
                </span>
                <span className="block text-xl font-extrabold text-[#070b16] mt-1 tabular-nums">
                  {selectedCustomer.dealsWon}
                </span>
              </div>

              <div className="rounded-xl bg-[#f8fafc] border border-slate-200/70 p-3">
                <span className="block text-[9.5px] font-bold uppercase tracking-wider text-[#94a3b8]">
                  OPEN OPPS
                </span>
                <span className="block text-xl font-extrabold text-[#070b16] mt-1 tabular-nums">
                  {selectedCustomer.openOpps}
                </span>
              </div>

              <div
                className="rounded-xl bg-[#f8fafc] border border-slate-200/70 p-3"
                data-testid="inspector-health"
                title={
                  selectedCustomer.healthBreakdown
                    ? [
                        ...selectedCustomer.healthBreakdown.components.map((c) => `${c.label}: ${c.score}/${c.max} · ${c.detail}`),
                        ...selectedCustomer.healthBreakdown.penalties.map((p) => `${p.label}: ${p.score}`),
                      ].join("\n")
                    : undefined
                }
              >
                <span className="block text-[9.5px] font-bold uppercase tracking-wider text-[#94a3b8]">
                  HEALTH
                </span>
                <span
                  className={`block text-xl font-extrabold mt-1 tabular-nums ${
                    selectedCustomer.healthScore >= 70
                      ? "text-[#15803d]"
                      : selectedCustomer.healthScore >= 50
                      ? "text-[#b45309]"
                      : "text-[#be123c]"
                  }`}
                >
                  {selectedCustomer.healthScore}
                </span>
              </div>
            </div>

            {/* ENGINES */}
            <div>
              <h3 className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#94a3b8] mb-2">
                ENGINES
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                {selectedCustomer.engines.map((eng) => (
                  <EnginePill key={eng} engine={eng} />
                ))}
                {selectedCustomer.engines.length === 0 && (
                  <span className="text-[11.5px] text-[#94a3b8]">No live engagement</span>
                )}
              </div>
              {(() => {
                const renewable = selectedCustomer.engagements
                  .filter((e) => e.billing_type !== "one_off" && e.ends_at && !["cancelled", "completed"].includes(e.status))
                  .sort((a, b) => String(a.ends_at).localeCompare(String(b.ends_at)))[0];
                if (!selectedCustomer.nextRenewalLabel && !renewable) return null;
                return (
                  <div className="flex items-center justify-between gap-2 mt-2.5" data-testid="inspector-renewal">
                    <span className="text-[11.5px] text-[#64748b]">
                      {selectedCustomer.nextRenewalLabel}
                      {renewable ? ` · ${renewable.product_name}` : ""}
                    </span>
                    {renewable && (
                      <button
                        type="button"
                        disabled={renewMutation.isPending}
                        onClick={() => handleRenew(renewable.id, renewable.product_name)}
                        className="px-2.5 py-1 rounded-full text-[11px] font-semibold border border-slate-200 text-[#070b16] hover:border-slate-300 disabled:opacity-50 cursor-pointer"
                      >
                        Record renewal
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* RECENT TIMELINE */}
            <div>
              <h3 className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#94a3b8] mb-3">
                RECENT TIMELINE
              </h3>
              <div className="space-y-3">
                {selectedCustomer.timeline.length === 0 && (
                  <p className="text-[11.5px] text-[#94a3b8]">
                    {timelineQuery.isLoading ? "Loading timeline…" : "No activity yet."}
                  </p>
                )}
                {selectedCustomer.timeline.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full mt-1.5 shrink-0"
                        style={{ backgroundColor: item.dotColor }}
                      />
                      <div className="min-w-0">
                        <p className="text-[12.5px] font-semibold text-[#070b16] leading-snug">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-[#64748b] mt-0.5">
                          {item.subtitle}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] text-[#94a3b8] shrink-0">
                      {item.relativeTime}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* KEY CONTACTS */}
            <div>
              <h3 className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#94a3b8] mb-2.5">
                KEY CONTACTS
              </h3>
              <div className="space-y-2">
                {selectedCustomer.contacts.length === 0 && (
                  <p className="text-[11.5px] text-[#94a3b8]">No contacts yet.</p>
                )}
                {selectedCustomer.contacts.map((contact) => (
                  <div
                    key={contact.id}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-[#f8fafc] border border-slate-200/70"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0"
                        style={{
                          backgroundColor: contact.avatarBg,
                          color: contact.avatarText,
                        }}
                      >
                        {contact.initials}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[12.5px] font-bold text-[#070b16] truncate">
                          {contact.name}
                        </p>
                        <p className="text-[11px] text-[#64748b] truncate">
                          {contact.role}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleEmailContact(contact)}
                      aria-label={`Email ${contact.name}`}
                      title={contact.emailOptOut ? "Opted out of email" : contact.email ?? "No email address"}
                      className="w-8 h-8 rounded-lg bg-white border border-slate-200/90 flex items-center justify-center text-slate-600 hover:text-[#070b16] hover:border-slate-300 transition-colors cursor-pointer shrink-0"
                    >
                      <Mail className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
  ) : null;

  return (
    <div
      className="se-workspace customers-workspace min-h-[calc(100vh-76px)] pt-4 select-none"
      data-testid="customers-view"
    >
      <div className="w-full max-w-[1600px] mx-auto">
      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          data-testid="customers-toast"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-2xl text-xs font-semibold bg-[#0b0d14] text-white border border-white/10"
        >
          <CheckCircle2 className="w-4 h-4 text-[#4ade80] shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* =====================================================================
          HEADER & TOP ACTIONS
          ===================================================================== */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div>
          <p
            className="text-[11px] font-semibold uppercase tracking-[0.14em] mb-1"
            style={{ color: "var(--se-mint)" }}
            data-testid="customers-eyebrow"
          >
            CUSTOMERS
          </p>
          <h1 className="text-3xl sm:text-[34px] font-bold tracking-[-0.025em] leading-tight text-white">
            Customers
          </h1>
          <p className="text-[13.5px] mt-1 text-[#a9c3c9]">
            Every converted lead, by engine, health and owner.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-end">
          <Link
            href={emailAutomationHref}
            data-testid="customers-view-email-automation-btn"
            className="se-control inline-flex items-center gap-2 px-4 py-2.5 border text-xs font-semibold transition-all cursor-pointer"
          >
            <Mail className="w-3.5 h-3.5 text-[#2ae9c9]" />
            <span>View Email Automation</span>
          </Link>

          <button
            type="button"
            onClick={handleExportCsv}
            data-testid="customers-export-csv-btn"
            className="se-control inline-flex items-center gap-2 px-4 py-2.5 border text-xs font-semibold transition-all cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => setAddCustomerOpen(true)}
            data-testid="customers-add-btn"
            className="se-primary inline-flex items-center gap-1.5 px-4.5 py-2.5 border text-xs font-bold transition-all cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Customer</span>
          </button>
        </div>
      </div>

      {/* Customer overview: one feature card alongside a compact metric grid. */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-6">
        <section
          data-testid="kpi-total-customers"
          className="customers-overview-card p23-bento-card p-5 flex flex-col justify-between gap-3"
          aria-label="Customer portfolio overview"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold tracking-wide text-[#493773]">CUSTOMER PORTFOLIO</span>
            <span className="rounded-full bg-[#241b38] px-3 py-1.5 text-[11px] font-semibold text-[#e1f4b5]">
              {totalDelta.arrow} {totalDelta.text} {totalDelta.arrow === "↓" ? "decline" : "growth"}
            </span>
          </div>
          <div>
            <h2 className="text-sm font-medium text-[#493773]">Total Customers</h2>
            <p className="mt-1 text-5xl sm:text-[54px] font-semibold tracking-[-0.055em] leading-none text-[#241b38] tabular-nums">
              {metrics.totalCustomers.formatted}
            </p>
            <p className="mt-2 text-xs font-medium text-[#493773]">{metrics.totalCustomers.subtext}</p>
          </div>
          <div className="border-t border-[#493773]/15 pt-3">
            <div className="flex items-center justify-between gap-3 mb-2">
              <h3 className="text-xs font-semibold text-[#241b38]">Across your business engines</h3>
              <span className="text-[11px] text-[#493773]">{enginesInUse} of 3 engines</span>
            </div>
            <div className="flex h-2.5 overflow-hidden rounded-full gap-1 mb-3" aria-hidden="true">
              {ENGINE_TABS.filter((engine): engine is { key: CustomerEngine; label: string } => engine.key !== "All").map((engine, index) => (
                <div key={engine.key} className={["bg-[#493773]", "bg-[#8c6bc0]", "bg-[#e1f4b5]"][index]}
                  style={{ width: `${metrics.totalCustomers.value > 0 ? (metrics.engineCounts[engine.key] / metrics.totalCustomers.value) * 100 : 0}%` }} />
              ))}
            </div>
            <div className="grid grid-cols-3 gap-3">
              {ENGINE_TABS.filter((engine): engine is { key: CustomerEngine; label: string } => engine.key !== "All").map((engine) => (
                <div key={engine.key}>
                  <p className="text-[10px] sm:text-[11px] font-medium text-[#493773]">{engine.label}</p>
                  <p className="mt-1 text-lg sm:text-xl font-semibold text-[#241b38] tabular-nums">
                    {metrics.engineCounts[engine.key].toLocaleString("en-US")}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <div className="customers-metrics-grid grid grid-cols-2 gap-3 sm:gap-4">
          <section data-testid="kpi-active-accounts" className="customers-metric-card p23-bento-card p-4 flex flex-col justify-between gap-2.5 min-h-[126px]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-medium text-white/70">Active Accounts</h2>
              <span className="text-[11px] font-semibold text-[#2ae9c9]">{activeDelta.arrow} {activeDelta.text}</span>
            </div>
            <p className="text-[32px] font-semibold tracking-tight leading-none text-white tabular-nums">{metrics.activeAccounts.formatted}</p>
            <p className="text-[11px] text-white/70">{metrics.activeAccounts.subtext}</p>
          </section>
          <section data-testid="kpi-avg-ltv" className="customers-metric-card p23-bento-card p-4 flex flex-col justify-between gap-2.5 min-h-[126px]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-medium text-white/70">Avg. Lifetime Value</h2>
              <span className="text-[11px] font-semibold text-[#2ae9c9]">{ltvDelta.arrow} {ltvDelta.text}</span>
            </div>
            <p className="text-[32px] font-semibold tracking-tight leading-none text-white tabular-nums">{metrics.avgLifetimeValue.formatted}</p>
            <p className="text-[11px] text-white/70">{metrics.avgLifetimeValue.subtext}</p>
          </section>
          <section data-testid="kpi-churn-rate" className="customers-metric-card p23-bento-card p-4 flex flex-col justify-between gap-2.5 min-h-[126px]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-medium text-white/70">Churn Rate</h2>
              <span className="text-[11px] font-semibold text-[#2ae9c9]" title="Change vs the previous 30 days, in percentage points">
                {churnDelta === 0 ? "0 pts" : `${churnDelta > 0 ? "↑" : "↓"} ${Math.abs(churnDelta)} pts`}
              </span>
            </div>
            <p className="text-[32px] font-semibold tracking-tight leading-none text-white tabular-nums">{metrics.churnRate.formatted}</p>
            <p className="text-[11px] text-white/70">{metrics.churnRate.subtext}</p>
          </section>
          <section data-testid="kpi-engine-coverage" className="customers-metric-card p23-bento-card p-4 flex flex-col justify-between gap-2.5 min-h-[126px]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-medium text-white/70">Business Engines</h2>
              <span className="rounded-full bg-[#2ae9c9]/15 px-2 py-1 text-[10px] font-semibold text-[#2ae9c9]">Portfolio</span>
            </div>
            <p className="text-[32px] font-semibold tracking-tight leading-none text-white tabular-nums">{enginesInUse} <span className="text-sm font-normal text-white/60">of 3 engines</span></p>
            <p className="text-[11px] text-white/70">Market entry · Membership · Programmes</p>
          </section>
        </div>
      </div>

      {/* =====================================================================
          ROW 2: MASTER-DETAIL LAYOUT (TABLE LEFT + INSPECTOR RIGHT)
          ===================================================================== */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT: CUSTOMERS TABLE CARD (8 cols) */}
        <div
          className="p23-bento-card xl:col-span-8 p-4 sm:p-5 overflow-hidden"
          data-testid="customers-table-card"
        >
          {/* Top Filter Tabs & Search Toolbar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            {/* Engine Filter Pills */}
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="tablist"
              aria-label="Filter customers by business engine"
            >
              {ENGINE_TABS.map((tab) => {
                const isActive = activeEngineTab === tab.key;
                const count = engineCount(tab.key);

                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    data-testid={`engine-tab-${tab.key}`}
                    onClick={() => {
                      setActiveEngineTab(tab.key);
                      setCurrentPage(1);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                      isActive
                        ? "bg-[#0b0d14] text-white shadow-xs"
                        : "bg-transparent text-[#475569] hover:text-[#070b16] hover:bg-slate-100/80"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10.5px] font-bold tabular-nums ${
                        isActive
                          ? "bg-white/20 text-white"
                          : "bg-slate-100 text-[#64748b]"
                      }`}
                    >
                      {count.toLocaleString("en-US")}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Right Search + Filter Popover */}
            <div className="flex items-center gap-2">
              {checkedIds.size > 0 && (
                <Link
                  href={emailAutomationHref}
                  data-testid="customers-enroll-automation-btn"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0b0d14] text-white text-xs font-semibold whitespace-nowrap"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Enroll {checkedIds.size} in automation</span>
                </Link>
              )}
              <div className="relative flex-1 sm:w-48">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder="Search customers"
                  aria-label="Search customers"
                  data-testid="customers-search-input"
                  className="w-full pl-8 pr-3 py-1.5 rounded-full bg-slate-50/90 border border-slate-200/80 text-xs text-[#070b16] placeholder:text-slate-400 focus:outline-none focus:border-[#8b5cf6] transition-colors"
                />
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setFiltersOpen((v) => !v)}
                  data-testid="customers-filters-btn"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-slate-200/90 text-xs font-semibold text-[#070b16] hover:border-slate-300 transition-colors cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
                  <span>Filters</span>
                  {activeFilterCount > 0 && (
                    <span className="w-4 h-4 rounded-full bg-[#8b5cf6] text-white text-[10px] font-bold inline-flex items-center justify-center">
                      {activeFilterCount}
                    </span>
                  )}
                </button>

                {filtersOpen && (
                  <div
                    className="absolute right-0 mt-2 w-64 rounded-2xl bg-white border border-slate-200 shadow-xl p-4 z-30 space-y-3"
                    data-testid="customers-filters-popover"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#070b16]">
                        Filter Customers
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setStatusFilter("All");
                          setCountryFilter("All");
                          setCurrentPage(1);
                        }}
                        className="text-[11px] font-semibold text-[#7c3aed] hover:underline cursor-pointer"
                      >
                        Reset
                      </button>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                        Status
                      </label>
                      <select
                        value={statusFilter}
                        onChange={(e) => {
                          setStatusFilter(e.target.value as "All" | CustomerStatusSlug);
                          setCurrentPage(1);
                        }}
                        className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs text-[#070b16] bg-white"
                      >
                        <option value="All">All Statuses</option>
                        {STATUS_SLUGS.map((slug) => (
                          <option key={slug} value={slug}>
                            {STATUS_LABELS[slug]}
                            {facets ? ` (${facets.statuses[slug] ?? 0})` : ""}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                        Country
                      </label>
                      <select
                        value={countryFilter}
                        onChange={(e) => {
                          setCountryFilter(e.target.value);
                          setCurrentPage(1);
                        }}
                        className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs text-[#070b16] bg-white"
                      >
                        {countries.map((c) => (
                          <option key={c} value={c}>
                            {c === "All" ? "All Countries" : c}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse">
              <thead>
                <tr className="border-b border-slate-100 text-left text-[10px] font-bold uppercase tracking-[0.08em] text-[#94a3b8]">
                  <th className="py-3 pl-2 pr-2 w-8">
                    <button
                      type="button"
                      aria-label="Select all customers"
                      onClick={toggleCheckAll}
                      className={`w-4 h-4 rounded flex items-center justify-center border transition-colors cursor-pointer ${
                        allVisibleChecked
                          ? "bg-[#8b5cf6] border-[#8b5cf6] text-white"
                          : "border-slate-300 bg-white hover:border-slate-400"
                      }`}
                    >
                      {allVisibleChecked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                    </button>
                  </th>
                  <th className="py-3 px-2.5">CUSTOMER</th>
                  <th className="py-3 px-2.5">ENGINE</th>
                  <th className="py-3 px-2.5">COUNTRY</th>
                  <th className="py-3 px-2.5">LIFETIME VALUE</th>
                  <th className="py-3 px-2.5">HEALTH</th>
                  <th className="py-3 px-2.5">STATUS</th>
                  <th className="py-3 px-2.5">OWNER</th>
                  <th className="py-3 pl-2.5 pr-3 text-right">LAST ACTIVITY</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100/80">
                {filteredCustomers.map((cust) => {
                  const isSelected = selectedCustomer?.id === cust.id;
                  const isChecked = checkedIds.has(cust.id);

                  return (
                    <tr
                      key={cust.id}
                      onClick={() => selectCustomer(cust.id)}
                      tabIndex={0}
                      aria-label={`View details for ${cust.name}`}
                      onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return;
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          selectCustomer(cust.id);
                        }
                      }}
                      data-testid={`customer-row-${cust.id}`}
                      className={`group transition-colors cursor-pointer ${
                        isSelected
                          ? "bg-[#f5f3ff]"
                          : "hover:bg-slate-50/90"
                      }`}
                    >
                      <td
                        className="py-3 pl-2 pr-2"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleCheckRow(cust.id);
                          selectCustomer(cust.id);
                        }}
                      >
                        <button
                          type="button"
                          aria-label={`Select ${cust.name}`}
                          className={`w-4 h-4 rounded flex items-center justify-center border transition-colors cursor-pointer ${
                            isChecked
                              ? "bg-[#8b5cf6] border-[#8b5cf6] text-white"
                              : "border-slate-300 bg-white group-hover:border-slate-400"
                          }`}
                        >
                          {isChecked && (
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                          )}
                        </button>
                      </td>

                      {/* CUSTOMER */}
                      <td className="py-3 px-2.5">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="w-9 h-9 rounded-xl flex items-center justify-center text-[11px] font-bold shrink-0"
                            style={{
                              backgroundColor: cust.avatarBg,
                              color: cust.avatarText,
                            }}
                          >
                            {cust.initials}
                          </div>
                          <div className="min-w-0">
                            <div className="text-[13px] font-bold text-[#070b16] truncate">
                              {cust.name}
                            </div>
                            <div className="text-[11px] text-[#94a3b8] truncate">
                              {cust.industry}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* ENGINE */}
                      <td className="py-3 px-2.5">
                        <div className="flex items-center gap-2 text-[12.5px] font-medium text-[#334155] whitespace-nowrap">
                          <EngineDot engine={cust.primaryEngine} />
                          <span>{cust.primaryEngine ?? "—"}</span>
                        </div>
                      </td>

                      {/* COUNTRY */}
                      <td className="py-3 px-2.5 text-[12.5px] text-[#475569] whitespace-nowrap">
                        {cust.country}
                      </td>

                      {/* LIFETIME VALUE */}
                      <td className="py-3 px-2.5 text-[13px] font-bold text-[#070b16] tabular-nums whitespace-nowrap">
                        {cust.lifetimeValueFormatted}
                      </td>

                      {/* HEALTH */}
                      <td className="py-3 px-2.5">
                        <HealthBar score={cust.healthScore} />
                      </td>

                      {/* STATUS */}
                      <td className="py-3 px-2.5">
                        <StatusBadge status={cust.status} pinnedReason={cust.pinnedReason} />
                      </td>

                      {/* OWNER */}
                      <td className="py-3 px-2.5">
                        <div
                          title={cust.owner.name}
                          className="w-7 h-7 rounded-full flex items-center justify-center text-[10.5px] font-bold"
                          style={{
                            backgroundColor: cust.owner.bg,
                            color: cust.owner.text,
                          }}
                        >
                          {cust.owner.initials}
                        </div>
                      </td>

                      {/* LAST ACTIVITY */}
                      <td className="py-3 pl-2.5 pr-3 text-right text-[12px] text-[#94a3b8] whitespace-nowrap">
                        {cust.lastActivity}
                      </td>
                    </tr>
                  );
                })}

                {filteredCustomers.length === 0 && (
                  <tr>
                    <td
                      colSpan={9}
                      className="py-12 text-center text-xs text-slate-400"
                      data-testid="customers-table-empty"
                    >
                      {customersQuery.isLoading
                        ? "Loading customers…"
                        : customersQuery.isError
                        ? errorMessage(customersQuery.error, "Customers could not be loaded.")
                        : activeFilterCount > 0 || debouncedQuery || activeEngineTab !== "All"
                        ? "No customers match the active filters."
                        : "No customers yet. Customers appear here when a CRM deal is won."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Table Pagination Footer */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 mt-2 border-t border-slate-100 text-xs text-[#64748b]">
            <span>
              {totalRows === 0
                ? "No customers"
                : `Showing ${(pagination?.from ?? 0).toLocaleString("en-US")}–${(pagination?.to ?? 0).toLocaleString("en-US")} of ${totalRows.toLocaleString("en-US")}`}
            </span>

            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Previous page"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="w-7 h-7 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>

              {pageNumbers.map((pageNum, index) => (
                <React.Fragment key={pageNum}>
                  {index > 0 && pageNum - pageNumbers[index - 1] > 1 && (
                    <span className="px-1 text-slate-400">…</span>
                  )}
                  <button
                    type="button"
                    onClick={() => setCurrentPage(pageNum)}
                    aria-current={currentPage === pageNum ? "page" : undefined}
                    className={`min-w-7 h-7 px-2 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                      currentPage === pageNum
                        ? "bg-[#0b0d14] text-white"
                        : "text-[#475569] hover:bg-slate-100"
                    }`}
                  >
                    {pageNum}
                  </button>
                </React.Fragment>
              ))}

              <button
                type="button"
                aria-label="Next page"
                disabled={currentPage >= lastPage}
                onClick={() => setCurrentPage((p) => Math.min(lastPage, p + 1))}
                className="w-7 h-7 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT: SELECTED CUSTOMER INSPECTOR CARD (4 cols) */}
        <div className="hidden sm:block xl:col-span-4">
          {customerInspector ?? (
            <div className="p23-bento-card p-5 text-xs text-[#94a3b8]" data-testid="customer-inspector-empty">
              {customersQuery.isLoading ? "Loading…" : "Select a customer to see its details."}
            </div>
          )}
        </div>
        {mobileDetailsOpen && selectedCustomer && (
          <dialog
            ref={detailsDialogRef}
            className="customers-details-sheet"
            aria-label={`Customer details: ${selectedCustomer.name}`}
            onCancel={() => setMobileDetailsOpen(false)}
            onClose={() => setMobileDetailsOpen(false)}
            onClick={(event) => {
              if (event.target === event.currentTarget) setMobileDetailsOpen(false);
            }}
          >
            <div className="customers-details-sheet-content">
              <div className="customers-sheet-handle"
                onTouchStart={(event) => { swipeStartY.current = event.touches[0].clientY; }}
                onTouchEnd={(event) => {
                  if (swipeStartY.current !== null && event.changedTouches[0].clientY - swipeStartY.current > 60) {
                    setMobileDetailsOpen(false);
                  }
                  swipeStartY.current = null;
                }}
              >
                <span className="mx-auto h-1 w-10 rounded-full bg-slate-300" aria-hidden="true" />
                <button type="button" autoFocus aria-label="Close customer details"
                  className="absolute right-3 top-2 p-2 rounded-full bg-slate-100 text-slate-600"
                  onClick={() => setMobileDetailsOpen(false)}><X size={18} /></button>
              </div>
              {customerInspector}
            </div>
          </dialog>
        )}
      </div>

      {/* =====================================================================
          MODAL 1: ADD CUSTOMER
          ===================================================================== */}
      {addCustomerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Add Customer"
          data-testid="add-customer-modal"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#070b16]">Add Customer</h2>
              <button
                type="button"
                onClick={() => setAddCustomerOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddCustomer} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Company Name
                </label>
                <input
                  type="text"
                  required
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  placeholder="e.g. Zenith Logistics"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#070b16]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Industry
                  </label>
                  <input
                    type="text"
                    value={newCustIndustry}
                    onChange={(e) => setNewCustIndustry(e.target.value)}
                    placeholder="e.g. Fintech"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#070b16]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Primary Engine
                  </label>
                  <select
                    value={newCustEngine}
                    onChange={(e) =>
                      setNewCustEngine(e.target.value as CustomerEngine)
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#070b16] bg-white"
                  >
                    <option value="B2B Market Entry">B2B Market Entry</option>
                    <option value="Membership">Membership</option>
                    <option value="Paid Programmes">Paid Programmes</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    City
                  </label>
                  <input
                    type="text"
                    value={newCustCity}
                    onChange={(e) => setNewCustCity(e.target.value)}
                    placeholder="e.g. Lagos"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#070b16]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Country
                  </label>
                  <input
                    type="text"
                    value={newCustCountry}
                    onChange={(e) => setNewCustCountry(e.target.value)}
                    placeholder="e.g. Nigeria"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#070b16]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Purchase Value (USD)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={newCustLtv}
                    onChange={(e) => setNewCustLtv(e.target.value)}
                    placeholder="e.g. 18500"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#070b16]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Account Owner
                  </label>
                  <select
                    value={newCustOwner}
                    onChange={(e) => setNewCustOwner(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#070b16] bg-white"
                  >
                    <option value="">Me</option>
                    {(ownersQuery.data ?? []).map((owner) => (
                      <option key={owner.id} value={owner.id}>
                        {owner.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Primary Contact
                  </label>
                  <input
                    type="text"
                    value={newCustContactName}
                    onChange={(e) => setNewCustContactName(e.target.value)}
                    placeholder="e.g. Folake Adeyemi"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#070b16]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Contact Email
                  </label>
                  <input
                    type="email"
                    value={newCustContactEmail}
                    onChange={(e) => setNewCustContactEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#070b16]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddCustomerOpen(false)}
                  className="px-4 py-2 rounded-full border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createCustomerMutation.isPending}
                  className="px-4 py-2 rounded-full bg-[#0b0d14] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {createCustomerMutation.isPending ? "Saving…" : "Save Customer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 2: NEW DEAL FOR SELECTED CUSTOMER
          ===================================================================== */}
      {newDealOpen && selectedCustomer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="New Deal"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#070b16]">
                New Deal · {selectedCustomer.name}
              </h2>
              <button
                type="button"
                onClick={() => setNewDealOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateDeal} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Opportunity Title
                </label>
                <input
                  type="text"
                  required
                  value={dealTitle}
                  onChange={(e) => setDealTitle(e.target.value)}
                  placeholder="e.g. West Africa Expansion Retainer"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#070b16]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Projected Value (USD)
                </label>
                <input
                  type="number"
                  min={0}
                  value={dealValue}
                  onChange={(e) => setDealValue(e.target.value)}
                  placeholder="e.g. 15000"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#070b16]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Business Engine
                </label>
                <select
                  value={dealEngine}
                  onChange={(e) => setDealEngine(e.target.value as CustomerEngineSlug | "")}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#070b16] bg-white"
                >
                  <option value="">Same as primary engine</option>
                  {ENGINE_SLUGS.map((slug) => (
                    <option key={slug} value={slug}>
                      {ENGINE_LABELS[slug]}
                      {selectedCustomer.engines.includes(ENGINE_LABELS[slug]) ? "" : " (cross-sell)"}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-slate-500">
                  Creates an opportunity in the CRM pipeline. Winning it adds to this customer.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setNewDealOpen(false)}
                  className="px-4 py-2 rounded-full border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createDealMutation.isPending}
                  className="px-4 py-2 rounded-full bg-[#0b0d14] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {createDealMutation.isPending ? "Creating…" : "Create Deal"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL 3: LOG ACTIVITY FOR SELECTED CUSTOMER
          ===================================================================== */}
      {logActivityOpen && selectedCustomer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Log Activity"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#070b16]">
                Log Activity · {selectedCustomer.name}
              </h2>
              <button
                type="button"
                onClick={() => setLogActivityOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleLogActivity} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Type
                </label>
                <select
                  value={activityType}
                  onChange={(e) => setActivityType(e.target.value as typeof activityType)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#070b16] bg-white"
                >
                  <option value="call">Call</option>
                  <option value="meeting">Meeting</option>
                  <option value="qbr">Business review (QBR)</option>
                  <option value="email">Email</option>
                  <option value="note">Note</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Activity Summary
                </label>
                <input
                  type="text"
                  required
                  value={activityTitle}
                  onChange={(e) => setActivityTitle(e.target.value)}
                  placeholder="e.g. Executive QBR Call Completed"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#070b16]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Details / Notes
                </label>
                <input
                  type="text"
                  value={activitySubtitle}
                  onChange={(e) => setActivitySubtitle(e.target.value)}
                  placeholder="e.g. Reviewed Q4 expansion roadmap with CFO"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#070b16]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setLogActivityOpen(false)}
                  className="px-4 py-2 rounded-full border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={logActivityMutation.isPending}
                  className="px-4 py-2 rounded-full bg-[#0b0d14] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {logActivityMutation.isPending ? "Saving…" : "Save Activity"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {emailContact && selectedCustomer?.emailLeadId && (
        <CustomerEmailModal
          leadId={selectedCustomer.emailLeadId}
          customerName={selectedCustomer.name}
          contactName={emailContact.name}
          contactEmail={emailContact.email}
          onClose={() => setEmailContact(null)}
          onSent={() => {
            setEmailContact(null);
            showToast(`Email to ${emailContact.name} queued for sending`);
          }}
        />
      )}
      </div>
    </div>
  );
}

