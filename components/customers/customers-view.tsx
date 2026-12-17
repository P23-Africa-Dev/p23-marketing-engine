"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { InfoHint } from "@/components/dashboard/executive/widgets/info-hint";
import {
  AlertTriangle,
  ArrowUpRight,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  GraduationCap,
  Mail,
  Plus,
  Search,
  SlidersHorizontal,
  TrendingUp,
  Users,
  X,
  Zap,
} from "lucide-react";
import {
  ENGINE_LABELS,
  ENGINE_SLUGS,
  STATUS_LABELS,
  STATUS_SLUGS,
  engineSlugFromLabel,
  formatDeltaPercent,
  formatGbp,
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
import { SearchableSelect } from "@/components/ui/searchable-select";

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

function EngineIconBadge({ engine }: { engine: CustomerEngine | null }) {
  if (engine === "B2B Market Entry") {
    return (
      <span
        aria-hidden="true"
        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#fff1ed] text-[#ea580c] border border-[#fed7aa]"
      >
        <Briefcase className="h-3 w-3" />
      </span>
    );
  }
  if (engine === "Membership") {
    return (
      <span
        aria-hidden="true"
        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#ecfdf5] text-[#0d9488] border border-[#a7f3d0]"
      >
        <Users className="h-3 w-3" />
      </span>
    );
  }
  if (engine === "Paid Programmes") {
    return (
      <span
        aria-hidden="true"
        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#f5f3ff] text-[#7c3aed] border border-[#ddd6fe]"
      >
        <GraduationCap className="h-3 w-3" />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#f1f5f9] text-[#64748b]"
    >
      <Briefcase className="h-3 w-3" />
    </span>
  );
}

function EnginePill({ engine }: { engine: CustomerEngine }) {
  const styles: Record<CustomerEngine, { bg: string; text: string; border: string }> = {
    "B2B Market Entry": { bg: "#fff7ed", text: "#c2410c", border: "#fed7aa" },
    Membership: { bg: "#ecfdf5", text: "#0f766e", border: "#a7f3d0" },
    "Paid Programmes": { bg: "#f5f3ff", text: "#6d28d9", border: "#ddd6fe" },
  };
  const s = styles[engine];
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border"
      style={{ backgroundColor: s.bg, color: s.text, borderColor: s.border }}
    >
      <EngineIconBadge engine={engine} />
      <span>{engine}</span>
    </span>
  );
}

function StatusBadge({
  status,
  pinnedReason,
}: {
  status: CustomerStatus;
  pinnedReason?: string | null;
}) {
  const styles: Record<CustomerStatus, { bg: string; text: string; dot: string }> = {
    Active: { bg: "#dcfce7", text: "#15803d", dot: "#16a34a" },
    "Renewal due": { bg: "#fef3c7", text: "#b45309", dot: "#d97706" },
    Onboarding: { bg: "#e0f2fe", text: "#0369a1", dot: "#0284c7" },
    "At risk": { bg: "#ffe4e6", text: "#be123c", dot: "#e11d48" },
    Churned: { bg: "#e2e8f0", text: "#475569", dot: "#64748b" },
  };
  const s = styles[status];
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap"
      style={{ backgroundColor: s.bg, color: s.text }}
      title={pinnedReason ? `Pinned: ${pinnedReason}` : undefined}
    >
      <span
        aria-hidden="true"
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ backgroundColor: s.dot }}
      />
      {status}
      {pinnedReason ? " ·" : ""}
    </span>
  );
}

function HealthBar({ score }: { score: number }) {
  const gradient =
    score >= 70
      ? "linear-gradient(90deg, #0d9488 0%, #2ae9c9 100%)"
      : score >= 50
      ? "linear-gradient(90deg, #f59e0b 0%, #fbbf24 100%)"
      : "linear-gradient(90deg, #e11d48 0%, #fb7185 100%)";

  return (
    <div className="flex items-center gap-2.5">
      <div className="w-14 h-1.5 rounded-full bg-[#09232d]/[0.08] overflow-hidden shrink-0">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{
            width: `${Math.max(10, Math.min(100, score))}%`,
            background: gradient,
          }}
        />
      </div>
      <span className="text-[12.5px] font-bold text-[#09232d] tabular-nums">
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
  // Deep link from the dashboard's Business Engines card: /customers?engine=membership
  // (read after mount so the server and first client render match).
  useEffect(() => {
    const slug = new URLSearchParams(window.location.search).get("engine") as CustomerEngineSlug | null;
    if (slug && slug in ENGINE_LABELS) setActiveEngineTab(ENGINE_LABELS[slug]);
  }, []);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | CustomerStatusSlug>("All");
  const [countryFilter, setCountryFilter] = useState<string>("All");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

  const [mobileDetailsOpen, setMobileDetailsOpen] = useState(false);
  const detailsDialogRef = useRef<HTMLDialogElement>(null);
  const swipeStartY = useRef<number | null>(null);
  const filtersRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchQuery.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (filtersRef.current && !filtersRef.current.contains(e.target as Node)) {
        setFiltersOpen(false);
      }
    }
    if (filtersOpen) {
      document.addEventListener("mousedown", handleOutsideClick);
      return () => document.removeEventListener("mousedown", handleOutsideClick);
    }
  }, [filtersOpen]);

  function selectCustomer(id: number) {
    setSelectedId(id);
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 639px)").matches
    ) {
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

  const listFilters = useMemo<CustomersListFilters>(
    () => ({
      engine:
        activeEngineTab === "All"
          ? undefined
          : engineSlugFromLabel(activeEngineTab),
      status: statusFilter === "All" ? undefined : statusFilter,
      include_churned: statusFilter === "churned" ? true : undefined,
      country: countryFilter === "All" ? undefined : countryFilter,
      q: debouncedQuery || undefined,
      page: currentPage,
      per_page: PER_PAGE,
    }),
    [activeEngineTab, statusFilter, countryFilter, debouncedQuery, currentPage]
  );

  const customersQuery = useCustomers(listFilters);
  const overviewQuery = useCustomersOverview(30);
  const ownersQuery = useCustomerOwners();

  const filteredCustomers = useMemo<CustomerRecord[]>(
    () => (customersQuery.data?.items ?? []).map((c) => toCustomerRecord(c)),
    [customersQuery.data]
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
      showToast(
        `Exported ${(pagination?.total ?? 0).toLocaleString("en-US")} customers to CSV`
      );
    } catch (error) {
      showToast(errorMessage(error, "Export failed. Please try again."));
    }
  }

  function handleAddCustomer(e: React.FormEvent) {
    e.preventDefault();
    if (!newCustName.trim()) return;
    const value =
      newCustLtv.trim() === "" ? null : Math.max(0, Number(newCustLtv) || 0);

    createCustomerMutation.mutate(
      {
        name: newCustName.trim(),
        industry: newCustIndustry.trim() || null,
        city: newCustCity.trim() || null,
        country: newCustCountry.trim() || null,
        engine: engineSlugFromLabel(newCustEngine),
        value,
        currency: "GBP",
        owner_user_id: newCustOwner ? Number(newCustOwner) : null,
        contacts: newCustContactName.trim()
          ? [
              {
                name: newCustContactName.trim(),
                email: newCustContactEmail.trim() || null,
              },
            ]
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
          showToast(
            merged
              ? `${customer.name} already existed: purchase added to the account`
              : `Added ${customer.name} to Customers`
          );
        },
        onError: (error) =>
          showToast(errorMessage(error, "Could not add the customer.")),
      }
    );
  }

  function handleCreateDeal(e: React.FormEvent) {
    e.preventDefault();
    if (!dealTitle.trim() || !selectedCustomer) return;
    const value =
      dealValue.trim() === "" ? null : Math.max(0, Number(dealValue) || 0);
    const title = dealTitle.trim();

    createDealMutation.mutate(
      { title, value, currency: "GBP", engine: dealEngine || undefined },
      {
        onSuccess: () => {
          setDealTitle("");
          setDealValue("");
          setDealEngine("");
          setNewDealOpen(false);
          showToast(
            `Opportunity "${title}" created in the CRM for ${selectedCustomer.name}`
          );
        },
        onError: (error) =>
          showToast(errorMessage(error, "Could not create the deal.")),
      }
    );
  }

  function handleLogActivity(e: React.FormEvent) {
    e.preventDefault();
    if (!activityTitle.trim() || !selectedCustomer) return;

    logActivityMutation.mutate(
      {
        type: activityType,
        title: activityTitle.trim(),
        body: activitySubtitle.trim() || null,
      },
      {
        onSuccess: () => {
          setActivityTitle("");
          setActivitySubtitle("");
          setLogActivityOpen(false);
          showToast(`Activity logged for ${selectedCustomer.name}`);
        },
        onError: (error) =>
          showToast(errorMessage(error, "Could not log the activity.")),
      }
    );
  }

  function handleRenew(engagementId: number, productName: string) {
    renewMutation.mutate(engagementId, {
      onSuccess: () => showToast(`${productName} renewed`),
      onError: (error) =>
        showToast(errorMessage(error, "Could not record the renewal.")),
    });
  }

  function handleEmailContact(contact: {
    name: string;
    email: string | null;
    emailOptOut: boolean;
  }) {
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
  // The faint ⓘ beside a figure: what it is and how it is counted (texts from the backend).
  const hint = (key: string, label: string, className = "") => (
    <InfoHint id={key} label={`About ${label}`} definition={overview?.definitions?.[key]} className={className} />
  );
  const engineCount = (key: "All" | CustomerEngine): number => {
    const counts = facets?.engines;
    if (!counts) return 0;
    return key === "All" ? counts.all : counts[engineSlugFromLabel(key)] ?? 0;
  };
  const totalDelta = formatDeltaPercent(overview?.total_customers.delta_percent);
  const activeDelta = formatDeltaPercent(overview?.active_accounts.delta_percent);
  const ltvDelta = formatDeltaPercent(overview?.avg_lifetime_value.delta_percent);
  const churnDelta = overview?.churn_rate.delta_points ?? 0;
  const atRiskCount = facets?.statuses?.at_risk ?? 0;
  const renewalDueCount = facets?.statuses?.renewal_due ?? 0;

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
      formatted: formatGbp(overview?.avg_lifetime_value.value_gbp ?? 0),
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
  const enginesInUse = ENGINE_SLUGS.filter(
    (slug) => (overview?.engine_counts[slug] ?? 0) > 0
  ).length;
  const totalRows = pagination?.total ?? 0;
  const lastPage = pagination?.last_page ?? 1;
  const pageNumbers = useMemo(() => {
    const pages = new Set<number>([
      1,
      lastPage,
      currentPage - 1,
      currentPage,
      currentPage + 1,
    ]);
    return Array.from(pages)
      .filter((p) => p >= 1 && p <= lastPage)
      .sort((a, b) => a - b);
  }, [currentPage, lastPage]);

  const customerInspector = selectedCustomer ? (
    <aside
      key={selectedCustomer.id}
      aria-label="Customer details"
      className="xl:absolute xl:inset-0 xl:overflow-y-auto xl:overscroll-contain rounded-[22px] border border-[#09232d]/[0.08] bg-white p-5 space-y-5 text-[#09232d] shadow-[var(--exec-light-card-shadow)]"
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
              className="text-[16px] font-bold text-[#09232d] truncate"
              data-testid="inspector-customer-name"
            >
              {selectedCustomer.name}
            </h2>
            <p className="text-[11.5px] text-[#475569] truncate mt-0.5">
              {selectedCustomer.industry} · {selectedCustomer.city},{" "}
              {selectedCustomer.country} · since {selectedCustomer.sinceLabel}
            </p>
          </div>
        </div>

        <StatusBadge
          status={selectedCustomer.status}
          pinnedReason={selectedCustomer.pinnedReason}
        />
      </div>

      {/* Lifetime Value Dark-Teal Card */}
      <div className="rounded-[18px] bg-[#09232d] p-4.5 text-white space-y-3.5 shadow-[var(--exec-dark-card-shadow)]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-white/65">
              Account Lifetime Value
              {hint("customers.accountLtv", "Account Lifetime Value")}
            </span>
            <div
              className="text-[28px] font-bold tracking-tight leading-tight mt-0.5 tabular-nums text-white"
              data-testid="inspector-ltv"
            >
              {selectedCustomer.lifetimeValueFormatted}
            </div>
            <p className="text-[11px] font-medium mt-0.5 text-[#2ae9c9]">
              {selectedCustomer.ltvDelta90dFormatted}
            </p>
          </div>
          <div
            title={`Owner: ${selectedCustomer.owner.name}`}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.08] border border-white/12 px-2.5 py-1 text-[10.5px] font-semibold text-white/85 shrink-0"
          >
            <span
              className="w-4 h-4 rounded-full inline-flex items-center justify-center text-[9px] font-bold"
              style={{
                backgroundColor: selectedCustomer.owner.bg,
                color: selectedCustomer.owner.text,
              }}
            >
              {selectedCustomer.owner.initials}
            </span>
            <span className="hidden sm:inline">
              {selectedCustomer.owner.name.split(" ")[0]}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => {
              setMobileDetailsOpen(false);
              setNewDealOpen(true);
            }}
            data-testid="inspector-new-deal-btn"
            className="px-3.5 py-1.5 rounded-full bg-[#2ae9c9] text-[#09232d] text-xs font-bold hover:bg-[#55f0d6] transition-colors active:scale-95 cursor-pointer"
          >
            New deal
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileDetailsOpen(false);
              setLogActivityOpen(true);
            }}
            data-testid="inspector-log-activity-btn"
            className="px-3.5 py-1.5 rounded-full bg-white/[0.1] border border-white/15 text-white text-xs font-semibold hover:bg-white/[0.16] transition-colors active:scale-95 cursor-pointer"
          >
            Log activity
          </button>
        </div>
      </div>

      {/* 3 Mini Stat Boxes: DEALS WON, OPEN OPPS, HEALTH */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="rounded-xl bg-[#f4f7f8] border border-[#09232d]/[0.07] p-3">
          <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#64748b]">
            Deals Won {hint("customers.dealsWon", "Deals Won")}
          </span>
          <span className="block text-xl font-bold text-[#09232d] mt-1 tabular-nums">
            {selectedCustomer.dealsWon}
          </span>
        </div>

        <div className="rounded-xl bg-[#f4f7f8] border border-[#09232d]/[0.07] p-3">
          <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#64748b]">
            Open Opps {hint("customers.openOpps", "Open Opps")}
          </span>
          <span className="block text-xl font-bold text-[#09232d] mt-1 tabular-nums">
            {selectedCustomer.openOpps}
          </span>
        </div>

        <div
          className="rounded-xl bg-[#f4f7f8] border border-[#09232d]/[0.07] p-3"
          data-testid="inspector-health"
          title={
            selectedCustomer.healthBreakdown
              ? [
                  ...selectedCustomer.healthBreakdown.components.map(
                    (c) => `${c.label}: ${c.score}/${c.max} · ${c.detail}`
                  ),
                  ...selectedCustomer.healthBreakdown.penalties.map(
                    (p) => `${p.label}: ${p.score}`
                  ),
                ].join("\n")
              : undefined
          }
        >
          <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#64748b]">
            Health {hint("customers.health", "Health")}
          </span>
          <span
            className={`block text-xl font-bold mt-1 tabular-nums ${
              selectedCustomer.healthScore >= 70
                ? "text-[#0f766e]"
                : selectedCustomer.healthScore >= 50
                ? "text-[#b45309]"
                : "text-[#be123c]"
            }`}
          >
            {selectedCustomer.healthScore}
          </span>
        </div>
      </div>

      {/* Active Business Engines + Renewal Action */}
      <div>
        <h3 className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-[#64748b] mb-2">
          Active Engines {hint("customers.activeEngines", "Active Engines")}
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          {selectedCustomer.engines.map((eng) => (
            <EnginePill key={eng} engine={eng} />
          ))}
          {selectedCustomer.engines.length === 0 && (
            <span className="text-[11.5px] text-[#64748b]">No live engagement</span>
          )}
        </div>
        {(() => {
          const renewable = selectedCustomer.engagements
            .filter(
              (e) =>
                e.billing_type !== "one_off" &&
                e.ends_at &&
                !["cancelled", "completed"].includes(e.status)
            )
            .sort((a, b) => String(a.ends_at).localeCompare(String(b.ends_at)))[0];
          if (!selectedCustomer.nextRenewalLabel && !renewable) return null;
          return (
            <div
              className="flex items-center justify-between gap-2 mt-2.5 rounded-xl bg-[#f4f7f8] border border-[#09232d]/[0.07] px-3 py-2"
              data-testid="inspector-renewal"
            >
              <span className="text-[11.5px] text-[#475569] truncate">
                {selectedCustomer.nextRenewalLabel}
                {renewable ? ` · ${renewable.product_name}` : ""}
              </span>
              {renewable && (
                <button
                  type="button"
                  disabled={renewMutation.isPending}
                  onClick={() => handleRenew(renewable.id, renewable.product_name)}
                  className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#09232d] text-white hover:bg-[#133b49] disabled:opacity-50 cursor-pointer shrink-0"
                >
                  Record renewal
                </button>
              )}
            </div>
          );
        })()}
      </div>

      {/* Recent Timeline */}
      <div>
        <h3 className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-[#64748b] mb-3">
          Recent Timeline {hint("customers.timeline", "Recent Timeline")}
        </h3>
        <div className="space-y-3">
          {selectedCustomer.timeline.length === 0 && (
            <p className="text-[11.5px] text-[#64748b]">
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
                  <p className="text-[12.5px] font-semibold text-[#09232d] leading-snug">
                    {item.title}
                  </p>
                  <p className="text-[11px] text-[#475569] mt-0.5">
                    {item.subtitle}
                  </p>
                </div>
              </div>
              <span className="text-[11px] text-[#64748b] shrink-0 tabular-nums">
                {item.relativeTime}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Key Contacts */}
      <div>
        <h3 className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-[#64748b] mb-2.5">
          Key Contacts {hint("customers.contacts", "Key Contacts")}
        </h3>
        <div className="space-y-2">
          {selectedCustomer.contacts.length === 0 && (
            <p className="text-[11.5px] text-[#64748b]">No contacts yet.</p>
          )}
          {selectedCustomer.contacts.map((contact) => (
            <div
              key={contact.id}
              className="flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-[#f4f7f8] border border-[#09232d]/[0.07]"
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
                  <p className="text-[12.5px] font-bold text-[#09232d] truncate">
                    {contact.name}
                  </p>
                  <p className="text-[11px] text-[#475569] truncate">
                    {contact.role}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleEmailContact(contact)}
                aria-label={`Email ${contact.name}`}
                title={
                  contact.emailOptOut
                    ? "Opted out of email"
                    : contact.email ?? "No email address"
                }
                className="w-8 h-8 rounded-lg bg-white border border-[#09232d]/12 flex items-center justify-center text-[#09232d] hover:border-[#0d9488] hover:text-[#0f766e] transition-colors cursor-pointer shrink-0"
              >
                <Mail className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </aside>
  ) : null;

  return (
    <div
      className="se-workspace exec-dashboard-canvas customers-workspace relative min-h-[calc(100vh-76px)] overflow-x-clip px-4 sm:px-6 lg:px-10 pt-5 pb-12"
      data-testid="customers-view"
    >
      {/* Shared split-canvas dark hero band (#09232d top / #f8f8f8 bottom) */}
      <div
        aria-hidden="true"
        className="exec-dashboard-hero-band pointer-events-none absolute inset-x-0 top-0 h-[310px] sm:h-[284px] xl:h-[264px] z-0"
      />

      <div className="relative z-10 w-full max-w-[1360px] mx-auto flex flex-col gap-5">
        {/* Toast Notification */}
        {toastMessage && (
          <div
            role="status"
            data-testid="customers-toast"
            className="fixed bottom-6 right-6 z-[80] flex items-center gap-2.5 px-4 py-3 rounded-full shadow-2xl text-xs font-semibold bg-[#09232d] text-white border border-[#2ae9c9]/40"
          >
            <CheckCircle2 className="w-4 h-4 text-[#2ae9c9] shrink-0" />
            <span>{toastMessage}</span>
          </div>
        )}

        {/* Top-Right Action Strip (in dark hero band, matching Dashboard & Analytics) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-2.5">
          <div className="flex flex-wrap items-center justify-end gap-2.5 w-full sm:w-auto">
            <Link
              href={emailAutomationHref}
              data-testid="customers-view-email-automation-btn"
              className="inline-flex items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[0.1] backdrop-blur-sm px-3.5 py-1.5 text-[12px] font-semibold text-white hover:bg-white/[0.16] hover:border-[#2ae9c9]/50 transition-colors whitespace-nowrap"
            >
              <Mail className="w-3.5 h-3.5 text-[#2ae9c9] shrink-0" />
              <span>Email Automation</span>
            </Link>

            <button
              type="button"
              onClick={handleExportCsv}
              data-testid="customers-export-csv-btn"
              className="inline-flex items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[0.1] backdrop-blur-sm px-3.5 py-1.5 text-[12px] font-semibold text-white hover:bg-white/[0.16] hover:border-[#2ae9c9]/50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#2ae9c9] shrink-0" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={() => setAddCustomerOpen(true)}
              data-testid="customers-add-btn"
              className="se-primary inline-flex items-center justify-center gap-1.5 px-4 py-1.5 text-[12px] font-bold cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Add Customer</span>
            </button>
          </div>
        </div>

        {/* Row 1: Split-Canvas Hero Overview */}
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(280px,0.82fr)_minmax(0,1.18fr)_minmax(340px,1fr)] gap-5 items-stretch">
          {/* Left: Page Heading anchored cleanly inside dark hero band */}
          <div className="flex flex-col justify-start px-1 pt-0 pb-4 xl:pt-1 xl:pb-8">
            <h1 className="text-[30px] sm:text-[34px] font-bold tracking-tight text-white leading-[1.12]">
              Customers
            </h1>
            <p className="mt-1.5 text-[13.5px] font-normal text-white/75 leading-relaxed max-w-[290px]">
              Converted accounts across P23 engines — track lifetime value, retention health, and expansion opportunities.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setStatusFilter(statusFilter === "at_risk" ? "All" : "at_risk");
                  setActiveEngineTab("All");
                  setCurrentPage(1);
                }}
                data-testid="quick-filter-at-risk"
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold border transition-colors cursor-pointer ${
                  statusFilter === "at_risk"
                    ? "bg-[#ffe4e6] text-[#be123c] border-[#fda4af]"
                    : "bg-white/[0.08] text-white/85 border-white/15 hover:border-[#fda4af]/60"
                }`}
              >
                <AlertTriangle className="w-3 h-3 text-[#fb7185]" />
                <span>{atRiskCount} At risk</span>
              </button>
              {hint("customers.atRisk", "At risk", "-ml-1 text-white")}
              <button
                type="button"
                onClick={() => {
                  setStatusFilter(
                    statusFilter === "renewal_due" ? "All" : "renewal_due"
                  );
                  setActiveEngineTab("All");
                  setCurrentPage(1);
                }}
                data-testid="quick-filter-renewal"
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold border transition-colors cursor-pointer ${
                  statusFilter === "renewal_due"
                    ? "bg-[#fef3c7] text-[#b45309] border-[#fcd34d]"
                    : "bg-white/[0.08] text-white/85 border-white/15 hover:border-[#fcd34d]/60"
                }`}
              >
                <span>{renewalDueCount} Renewal due</span>
              </button>
              {hint("customers.renewalDue", "Renewal due", "-ml-1 text-white")}
            </div>
          </div>

          {/* Center: Signature Mint-Lime Portfolio Hero Card (overlapping dark/light band) */}
          <section
            data-testid="kpi-total-customers"
            aria-label="Customer portfolio overview"
            className="exec-hero-card-shadow relative overflow-hidden rounded-[22px] p-5 sm:p-6 flex flex-col justify-between min-h-[212px] text-[#022228]"
            style={{
              background:
                "linear-gradient(135deg, #2ae9c9 0%, #6ef3b8 54%, #c4f88c 100%)",
            }}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-10 -bottom-10 h-40 w-40 rounded-[34px] rotate-12 bg-[#022228]/[0.07]"
            />
            <div className="relative z-10">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold tracking-tight text-[#022228]/80">
                  Total Customers
                  {hint("customers.total", "Total Customers")}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#022228]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#022228] tabular-nums">
                  <ArrowUpRight className="w-3 h-3" />
                  {totalDelta.arrow} {totalDelta.text}
                </span>
              </div>

              <div className="mt-2 flex flex-wrap items-baseline gap-2.5">
                <strong className="text-[34px] sm:text-[38px] font-bold tracking-tight leading-none tabular-nums">
                  {metrics.totalCustomers.formatted}
                </strong>
                <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[#022228]/70 tabular-nums">
                  across {enginesInUse} of 3 engines
                  {hint("customers.engines", "customers per engine")}
                </span>
              </div>
              <p className="mt-1.5 text-[12px] font-medium text-[#022228]/75">
                {metrics.totalCustomers.subtext}
              </p>
            </div>

            {/* Live Engine Distribution Strip */}
            <div className="relative z-10 mt-4 pt-3 border-t border-[#022228]/12">
              <div className="flex h-2 overflow-hidden rounded-full gap-1 bg-[#022228]/10 mb-2.5">
                {(
                  ["B2B Market Entry", "Membership", "Paid Programmes"] as CustomerEngine[]
                ).map((engine, idx) => {
                  const pct =
                    metrics.totalCustomers.value > 0
                      ? (metrics.engineCounts[engine] / metrics.totalCustomers.value) * 100
                      : 0;
                  const bg = ["#022228", "#0f766e", "#ffffff"][idx];
                  return (
                    <div
                      key={engine}
                      style={{ width: `${pct}%`, backgroundColor: bg }}
                      className="h-full rounded-full transition-all duration-300"
                    />
                  );
                })}
              </div>
              <div className="grid grid-cols-3 gap-2 text-[11px]">
                {(
                  ["B2B Market Entry", "Membership", "Paid Programmes"] as CustomerEngine[]
                ).map((engine) => (
                  <button
                    key={engine}
                    type="button"
                    onClick={() => {
                      setActiveEngineTab(activeEngineTab === engine ? "All" : engine);
                      setCurrentPage(1);
                    }}
                    className="text-left group cursor-pointer"
                  >
                    <span className="block text-[10px] font-semibold text-[#022228]/70 truncate group-hover:text-[#022228]">
                      {engine}
                    </span>
                    <span className="block text-[14px] font-bold text-[#022228] tabular-nums">
                      {metrics.engineCounts[engine].toLocaleString("en-US")}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Right: 2 Stacked Dark #09232d KPI Bars */}
          <div className="flex flex-col justify-between gap-3">
            <section
              data-testid="kpi-active-accounts"
              className="flex-1 rounded-[18px] border border-[#294f5d]/40 bg-[#09232d] px-5 py-4 flex items-center justify-between gap-3 shadow-[var(--exec-dark-card-shadow)]"
            >
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-white/65">
                  <TrendingUp className="w-3.5 h-3.5 text-[#2ae9c9]" />
                  Active Accounts
                  {hint("customers.active", "Active Accounts")}
                </span>
                <div className="mt-1 flex items-baseline gap-2">
                  <strong className="text-[26px] font-bold text-white leading-none tabular-nums">
                    {metrics.activeAccounts.formatted}
                  </strong>
                  <span className="text-[11.5px] text-white/55 tabular-nums">
                    {metrics.activeAccounts.subtext}
                  </span>
                </div>
              </div>
              <span className="inline-flex items-center rounded-full bg-[#b8f78e] px-2.5 py-0.5 text-[11px] font-bold text-[#022228] tabular-nums shrink-0">
                {activeDelta.arrow} {activeDelta.text}
              </span>
            </section>

            <div className="grid grid-cols-2 gap-3 flex-1">
              <section
                data-testid="kpi-avg-ltv"
                className="rounded-[18px] border border-[#294f5d]/40 bg-[#09232d] px-4 py-3.5 flex flex-col justify-between shadow-[var(--exec-dark-card-shadow)]"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white/65">
                    <Zap className="w-3 h-3 text-[#b8f78e]" />
                    Avg. LTV
                    {hint("customers.avgLtv", "Avg. LTV")}
                  </span>
                  <span className="text-[10px] font-bold text-[#2ae9c9] tabular-nums">
                    {ltvDelta.arrow} {ltvDelta.text}
                  </span>
                </div>
                <strong className="mt-1.5 text-[22px] font-bold text-white leading-none tabular-nums">
                  {metrics.avgLifetimeValue.formatted}
                </strong>
                <span className="mt-1 text-[10.5px] text-white/55">
                  {metrics.avgLifetimeValue.subtext}
                </span>
              </section>

              <section
                data-testid="kpi-churn-rate"
                className="rounded-[18px] border border-[#294f5d]/40 bg-[#09232d] px-4 py-3.5 flex flex-col justify-between shadow-[var(--exec-dark-card-shadow)]"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white/65">
                    Churn Rate
                    {hint("customers.churn", "Churn Rate")}
                  </span>
                  <span
                    className="text-[10px] font-bold text-[#b8f78e] tabular-nums"
                    title="Change vs the previous 30 days, in percentage points"
                  >
                    {churnDelta === 0
                      ? "0 pts"
                      : `${churnDelta > 0 ? "↑" : "↓"} ${Math.abs(churnDelta)} pts`}
                  </span>
                </div>
                <strong className="mt-1.5 text-[22px] font-bold text-white leading-none tabular-nums">
                  {metrics.churnRate.formatted}
                </strong>
                <span className="mt-1 text-[10.5px] text-white/55">
                  {metrics.churnRate.subtext}
                </span>
              </section>
            </div>
          </div>
        </div>

        {/* Row 2: Master-Detail Workspace (Directory and independently scrolling inspector) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* LEFT: CUSTOMER DIRECTORY CARD (8 cols) */}
          <div
            className="min-w-0 xl:col-span-8 rounded-[22px] border border-[#09232d]/[0.08] bg-white p-4 sm:p-5 text-[#09232d] shadow-[var(--exec-light-card-shadow)]"
            data-testid="customers-table-card"
          >
            {/* Top Engine Filter Tabs & Search Toolbar */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-[#09232d]/[0.08]">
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
                          ? "bg-[#09232d] text-white shadow-xs"
                          : "bg-transparent text-[#475569] hover:text-[#09232d] hover:bg-[#f4f7f8]"
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10.5px] font-bold tabular-nums ${
                          isActive
                            ? "bg-[#2ae9c9]/20 text-[#2ae9c9]"
                            : "bg-[#f1f5f9] text-[#64748b]"
                        }`}
                      >
                        {count.toLocaleString("en-US")}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Search + Bulk Enroll + Filters Popover */}
              <div className="flex flex-wrap items-center gap-2">
                {checkedIds.size > 0 && (
                  <Link
                    href={emailAutomationHref}
                    data-testid="customers-enroll-automation-btn"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#09232d] text-white text-xs font-semibold whitespace-nowrap hover:bg-[#133b49] transition-colors"
                  >
                    <Mail className="w-3.5 h-3.5 text-[#2ae9c9]" />
                    <span>Enroll {checkedIds.size} in automation</span>
                  </Link>
                )}

                <div className="relative flex-1 sm:w-48">
                  <Search className="w-3.5 h-3.5 text-[#64748b] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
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
                    className="w-full pl-8 pr-3 py-1.5 rounded-full bg-[#f4f7f8] border border-[#09232d]/10 text-xs text-[#09232d] placeholder:text-[#64748b] focus:outline-none focus:border-[#0d9488] focus:bg-white transition-colors"
                  />
                </div>

                <div ref={filtersRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setFiltersOpen((v) => !v)}
                    data-testid="customers-filters-btn"
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition-colors cursor-pointer ${
                      activeFilterCount > 0
                        ? "bg-[#09232d] text-white border-[#09232d]"
                        : "bg-white border-[#09232d]/15 text-[#09232d] hover:border-[#0d9488]"
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Filters</span>
                    {activeFilterCount > 0 && (
                      <span
                        data-testid="active-filter-badge"
                        className="w-4 h-4 rounded-full bg-[#2ae9c9] text-[#09232d] text-[10px] font-bold inline-flex items-center justify-center tabular-nums"
                      >
                        {activeFilterCount}
                      </span>
                    )}
                  </button>

                  {filtersOpen && (
                    <div
                      className="absolute right-0 mt-2 w-64 rounded-2xl bg-white border border-[#09232d]/12 shadow-2xl p-4 z-30 space-y-3"
                      data-testid="customers-filters-popover"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#09232d]">
                          Filter Customers
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setStatusFilter("All");
                            setCountryFilter("All");
                            setCurrentPage(1);
                          }}
                          className="text-[11px] font-semibold text-[#0f766e] hover:underline cursor-pointer"
                        >
                          Reset
                        </button>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                          Status
                        </label>
                        <SearchableSelect
                          aria-label="Filter by status"
                          value={statusFilter}
                          onChange={(val) => {
                            setStatusFilter(val as "All" | CustomerStatusSlug);
                            setCurrentPage(1);
                          }}
                          options={[
                            { value: "All", label: "All Statuses" },
                            ...STATUS_SLUGS.map((slug) => ({
                              value: slug,
                              label: `${STATUS_LABELS[slug]}${facets ? ` (${facets.statuses[slug] ?? 0})` : ""}`,
                            })),
                          ]}
                          className="w-full rounded-xl border border-[#09232d]/15 px-2.5 py-1.5 text-xs text-[#09232d] bg-white outline-none focus:border-[#0d9488]"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                          Country
                        </label>
                        <SearchableSelect
                          aria-label="Filter by country"
                          value={countryFilter}
                          onChange={(val) => {
                            setCountryFilter(val);
                            setCurrentPage(1);
                          }}
                          options={countries.map((c) => ({
                            value: c,
                            label: c === "All" ? "All Countries" : c,
                          }))}
                          className="w-full rounded-xl border border-[#09232d]/15 px-2.5 py-1.5 text-xs text-[#09232d] bg-white outline-none focus:border-[#0d9488]"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Desktop viewport: 56px sticky header and eight 61px rows. */}
            <div
              key={JSON.stringify(listFilters)}
              className="overflow-auto xl:h-[544px] xl:scroll-pt-14 xl:overscroll-contain"
              role="region"
              aria-label="Customer directory"
              tabIndex={0}
            >
              <table className="w-full min-w-[740px] border-collapse">
                <thead className="xl:sticky xl:top-0 xl:z-10 bg-white">
                  <tr className="xl:h-14 border-b border-[#09232d]/10 text-left text-[10.5px] font-bold uppercase tracking-[0.07em] text-[#64748b]">
                    <th className="py-3 pl-2 pr-2 w-8">
                      <button
                        type="button"
                        aria-label="Select all customers"
                        onClick={toggleCheckAll}
                        className={`w-4 h-4 rounded flex items-center justify-center border transition-colors cursor-pointer ${
                          allVisibleChecked
                            ? "bg-[#09232d] border-[#09232d] text-[#2ae9c9]"
                            : "border-[#cbd5e1] bg-white hover:border-[#09232d]"
                        }`}
                      >
                        {allVisibleChecked && (
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        )}
                      </button>
                    </th>
                    <th className="py-3 px-2.5">CUSTOMER</th>
                    <th className="py-3 px-2.5">ENGINE</th>
                    <th className="py-3 px-2.5">COUNTRY</th>
                    <th className="py-3 px-2.5 text-right">
                      <span className="inline-flex items-center gap-1 whitespace-nowrap">LIFETIME VALUE {hint("customers.col.ltv", "Lifetime value")}</span>
                    </th>
                    <th className="py-3 px-2.5">
                      <span className="inline-flex items-center gap-1">HEALTH {hint("customers.col.health", "Health")}</span>
                    </th>
                    <th className="py-3 px-2.5">
                      <span className="inline-flex items-center gap-1">STATUS {hint("customers.col.status", "Status")}</span>
                    </th>
                    <th className="py-3 px-2.5">OWNER</th>
                    <th className="py-3 pl-2.5 pr-3 text-right">
                      <span className="inline-flex items-center gap-1 whitespace-nowrap">LAST ACTIVITY {hint("customers.col.lastActivity", "Last activity")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#09232d]/[0.06]">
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
                        className={`group xl:h-[61px] transition-colors cursor-pointer ${
                          isSelected
                            ? "bg-[#ecfdf5]/75"
                            : "hover:bg-[#f4f7f8]"
                        }`}
                      >
                        <td
                          className="py-3 pl-2 pr-2"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleCheckRow(cust.id);
                          }}
                        >
                          <button
                            type="button"
                            aria-label={`Select ${cust.name}`}
                            aria-pressed={isChecked}
                            className={`w-4 h-4 rounded flex items-center justify-center border transition-colors cursor-pointer ${
                              isChecked
                                ? "bg-[#09232d] border-[#09232d] text-[#2ae9c9]"
                                : "border-[#cbd5e1] bg-white group-hover:border-[#64748b]"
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
                              <div className="text-[13px] font-bold text-[#09232d] truncate">
                                {cust.name}
                              </div>
                              <div className="text-[11px] text-[#64748b] truncate">
                                {cust.industry}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* ENGINE */}
                        <td className="py-3 px-2.5">
                          <div className="flex items-center gap-2 text-[12.5px] font-medium text-[#09232d] whitespace-nowrap">
                            <EngineIconBadge engine={cust.primaryEngine} />
                            <span>{cust.primaryEngine ?? "—"}</span>
                          </div>
                        </td>

                        {/* COUNTRY */}
                        <td className="py-3 px-2.5 text-[12.5px] text-[#475569] whitespace-nowrap">
                          {cust.country}
                        </td>

                        {/* LIFETIME VALUE */}
                        <td className="py-3 px-2.5 text-right text-[13px] font-bold text-[#09232d] tabular-nums whitespace-nowrap">
                          {cust.lifetimeValueFormatted}
                        </td>

                        {/* HEALTH */}
                        <td className="py-3 px-2.5">
                          <HealthBar score={cust.healthScore} />
                        </td>

                        {/* STATUS */}
                        <td className="py-3 px-2.5">
                          <StatusBadge
                            status={cust.status}
                            pinnedReason={cust.pinnedReason}
                          />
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
                        <td className="py-3 pl-2.5 pr-3 text-right text-[12px] text-[#64748b] whitespace-nowrap tabular-nums">
                          {cust.lastActivity}
                        </td>
                      </tr>
                    );
                  })}

                  {filteredCustomers.length === 0 && (
                    <tr>
                      <td
                        colSpan={9}
                        className="py-12 text-center text-xs text-[#64748b]"
                        data-testid="customers-table-empty"
                      >
                        {customersQuery.isLoading
                          ? "Loading customers…"
                          : customersQuery.isError
                          ? errorMessage(
                              customersQuery.error,
                              "Customers could not be loaded."
                            )
                          : activeFilterCount > 0 ||
                            debouncedQuery ||
                            activeEngineTab !== "All"
                          ? "No customers match the active filters."
                          : "No customers yet. Customers appear here when a CRM deal is won."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Server-Side Pagination Footer */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 mt-2 border-t border-[#09232d]/[0.08] text-xs text-[#64748b]">
              <span className="tabular-nums">
                {totalRows === 0
                  ? "No customers"
                  : `Showing ${(pagination?.from ?? 0).toLocaleString("en-US")}–${(
                      pagination?.to ?? 0
                    ).toLocaleString("en-US")} of ${totalRows.toLocaleString("en-US")}`}
              </span>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Previous page"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[#64748b] hover:bg-[#f4f7f8] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>

                {pageNumbers.map((pageNum, index) => (
                  <React.Fragment key={pageNum}>
                    {index > 0 && pageNum - pageNumbers[index - 1] > 1 && (
                      <span className="px-1 text-[#94a3b8]">…</span>
                    )}
                    <button
                      type="button"
                      onClick={() => setCurrentPage(pageNum)}
                      aria-current={currentPage === pageNum ? "page" : undefined}
                      className={`min-w-7 h-7 px-2 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                        currentPage === pageNum
                          ? "bg-[#09232d] text-white"
                          : "text-[#475569] hover:bg-[#f4f7f8]"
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
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[#64748b] hover:bg-[#f4f7f8] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* RIGHT: SELECTED CUSTOMER INSPECTOR CARD (4 cols) */}
          <div className="hidden sm:block xl:col-span-4 xl:relative xl:self-stretch xl:min-h-0">
            {customerInspector}
          </div>

          {mobileDetailsOpen && selectedCustomer && (
            <dialog
              ref={detailsDialogRef}
              className="customers-details-sheet"
              aria-label={`Customer details: ${selectedCustomer.name}`}
              onCancel={() => setMobileDetailsOpen(false)}
              onClose={() => setMobileDetailsOpen(false)}
              onClick={(event) => {
                if (event.target === event.currentTarget) {
                  setMobileDetailsOpen(false);
                }
              }}
            >
              <div className="customers-details-sheet-content">
                <div
                  className="customers-sheet-handle"
                  onTouchStart={(event) => {
                    swipeStartY.current = event.touches[0].clientY;
                  }}
                  onTouchEnd={(event) => {
                    if (
                      swipeStartY.current !== null &&
                      event.changedTouches[0].clientY - swipeStartY.current > 60
                    ) {
                      setMobileDetailsOpen(false);
                    }
                    swipeStartY.current = null;
                  }}
                >
                  <span
                    className="mx-auto h-1 w-10 rounded-full bg-slate-300"
                    aria-hidden="true"
                  />
                  <button
                    type="button"
                    autoFocus
                    aria-label="Close customer details"
                    className="absolute right-3 top-2 p-2 rounded-full bg-slate-100 text-slate-600"
                    onClick={() => setMobileDetailsOpen(false)}
                  >
                    <X size={18} />
                  </button>
                </div>
                {customerInspector}
              </div>
            </dialog>
          )}
        </div>

        {/* =====================================================================
            PORTALED MODALS (render above sticky z-50 navbar)
            ===================================================================== */}
        {addCustomerOpen &&
          typeof document !== "undefined" &&
          createPortal(
            <div
              className="fixed inset-0 z-[90] flex items-center justify-center bg-[#041014]/70 backdrop-blur-sm p-4"
              role="dialog"
              aria-modal="true"
              aria-label="Add Customer"
              data-testid="add-customer-modal"
              onClick={() => setAddCustomerOpen(false)}
            >
              <div
                className="w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-[22px] bg-white border border-[#09232d]/12 shadow-2xl p-6 space-y-4 text-[#09232d]"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-[#09232d]">
                    Add Customer
                  </h2>
                  <button
                    type="button"
                    aria-label="Close modal"
                    onClick={() => setAddCustomerOpen(false)}
                    className="p-1.5 rounded-full text-[#64748b] hover:bg-[#f4f7f8] hover:text-[#09232d] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={handleAddCustomer} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#334155] mb-1">
                      Company Name
                    </label>
                    <input
                      type="text"
                      required
                      value={newCustName}
                      onChange={(e) => setNewCustName(e.target.value)}
                      placeholder="e.g. Zenith Logistics"
                      className="w-full rounded-xl border border-[#09232d]/15 px-3 py-2 text-xs text-[#09232d] outline-none focus:border-[#0d9488]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] mb-1">
                        Industry
                      </label>
                      <input
                        type="text"
                        value={newCustIndustry}
                        onChange={(e) => setNewCustIndustry(e.target.value)}
                        placeholder="e.g. Fintech"
                        className="w-full rounded-xl border border-[#09232d]/15 px-3 py-2 text-xs text-[#09232d] outline-none focus:border-[#0d9488]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] mb-1">
                        Primary Engine
                      </label>
                      <SearchableSelect
                        value={newCustEngine}
                        onChange={(val) =>
                          setNewCustEngine(val as CustomerEngine)
                        }
                        options={[
                          { value: "B2B Market Entry", label: "B2B Market Entry" },
                          { value: "Membership", label: "Membership" },
                          { value: "Paid Programmes", label: "Paid Programmes" },
                        ]}
                        className="w-full rounded-xl border border-[#09232d]/15 px-3 py-2 text-xs text-[#09232d] bg-white outline-none focus:border-[#0d9488]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] mb-1">
                        City
                      </label>
                      <input
                        type="text"
                        value={newCustCity}
                        onChange={(e) => setNewCustCity(e.target.value)}
                        placeholder="e.g. Lagos"
                        className="w-full rounded-xl border border-[#09232d]/15 px-3 py-2 text-xs text-[#09232d] outline-none focus:border-[#0d9488]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] mb-1">
                        Country
                      </label>
                      <input
                        type="text"
                        value={newCustCountry}
                        onChange={(e) => setNewCustCountry(e.target.value)}
                        placeholder="e.g. Nigeria"
                        className="w-full rounded-xl border border-[#09232d]/15 px-3 py-2 text-xs text-[#09232d] outline-none focus:border-[#0d9488]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] mb-1">
                        Initial Value (GBP)
                      </label>
                      <input
                        type="number"
                        value={newCustLtv}
                        onChange={(e) => setNewCustLtv(e.target.value)}
                        placeholder="Optional"
                        className="w-full rounded-xl border border-[#09232d]/15 px-3 py-2 text-xs text-[#09232d] outline-none focus:border-[#0d9488]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] mb-1">
                        Account Owner
                      </label>
                      <SearchableSelect
                        value={newCustOwner}
                        onChange={(val) => setNewCustOwner(val)}
                        placeholder="Unassigned"
                        options={[
                          { value: "", label: "Unassigned" },
                          ...(ownersQuery.data ?? []).map((owner) => ({
                            value: String(owner.id),
                            label: owner.name,
                          })),
                        ]}
                        className="w-full rounded-xl border border-[#09232d]/15 px-3 py-2 text-xs text-[#09232d] bg-white outline-none focus:border-[#0d9488]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] mb-1">
                        Primary Contact
                      </label>
                      <input
                        type="text"
                        value={newCustContactName}
                        onChange={(e) => setNewCustContactName(e.target.value)}
                        placeholder="Optional"
                        className="w-full rounded-xl border border-[#09232d]/15 px-3 py-2 text-xs text-[#09232d] outline-none focus:border-[#0d9488]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] mb-1">
                        Contact Email
                      </label>
                      <input
                        type="email"
                        value={newCustContactEmail}
                        onChange={(e) => setNewCustContactEmail(e.target.value)}
                        placeholder="Optional"
                        className="w-full rounded-xl border border-[#09232d]/15 px-3 py-2 text-xs text-[#09232d] outline-none focus:border-[#0d9488]"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setAddCustomerOpen(false)}
                      className="px-4 py-2 rounded-full border border-[#09232d]/15 text-xs font-semibold text-[#475569] hover:bg-[#f4f7f8] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={createCustomerMutation.isPending}
                      className="px-4 py-2 rounded-full bg-[#09232d] text-white text-xs font-semibold hover:bg-[#133b49] disabled:opacity-50 cursor-pointer"
                    >
                      {createCustomerMutation.isPending ? "Saving…" : "Save Customer"}
                    </button>
                  </div>
                </form>
              </div>
            </div>,
            document.body
          )}

        {newDealOpen &&
          selectedCustomer &&
          typeof document !== "undefined" &&
          createPortal(
            <div
              className="fixed inset-0 z-[90] flex items-center justify-center bg-[#041014]/70 backdrop-blur-sm p-4"
              role="dialog"
              aria-modal="true"
              aria-label="New Deal"
              onClick={() => setNewDealOpen(false)}
            >
              <div
                className="w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-[22px] bg-white border border-[#09232d]/12 shadow-2xl p-6 space-y-4 text-[#09232d]"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-[#09232d]">
                    New Deal · {selectedCustomer.name}
                  </h2>
                  <button
                    type="button"
                    aria-label="Close modal"
                    onClick={() => setNewDealOpen(false)}
                    className="p-1.5 rounded-full text-[#64748b] hover:bg-[#f4f7f8] hover:text-[#09232d] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={handleCreateDeal} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#334155] mb-1">
                      Opportunity Title
                    </label>
                    <input
                      type="text"
                      required
                      value={dealTitle}
                      onChange={(e) => setDealTitle(e.target.value)}
                      placeholder="e.g. West Africa Expansion Retainer"
                      className="w-full rounded-xl border border-[#09232d]/15 px-3 py-2 text-xs text-[#09232d] outline-none focus:border-[#0d9488]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] mb-1">
                        Projected Value (GBP)
                      </label>
                      <input
                        type="number"
                        value={dealValue}
                        onChange={(e) => setDealValue(e.target.value)}
                        placeholder="Optional"
                        className="w-full rounded-xl border border-[#09232d]/15 px-3 py-2 text-xs text-[#09232d] outline-none focus:border-[#0d9488]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] mb-1">
                        Business Engine
                      </label>
                      <SearchableSelect
                        value={dealEngine}
                        onChange={(val) =>
                          setDealEngine(val as CustomerEngineSlug | "")
                        }
                        placeholder="Default"
                        options={[
                          { value: "", label: "Default" },
                          ...ENGINE_SLUGS.map((slug) => ({
                            value: slug,
                            label: ENGINE_LABELS[slug],
                          })),
                        ]}
                        className="w-full rounded-xl border border-[#09232d]/15 px-3 py-2 text-xs text-[#09232d] bg-white outline-none focus:border-[#0d9488]"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setNewDealOpen(false)}
                      className="px-4 py-2 rounded-full border border-[#09232d]/15 text-xs font-semibold text-[#475569] hover:bg-[#f4f7f8] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={createDealMutation.isPending}
                      className="px-4 py-2 rounded-full bg-[#09232d] text-white text-xs font-semibold hover:bg-[#133b49] disabled:opacity-50 cursor-pointer"
                    >
                      {createDealMutation.isPending ? "Creating…" : "Create Deal"}
                    </button>
                  </div>
                </form>
              </div>
            </div>,
            document.body
          )}

        {logActivityOpen &&
          selectedCustomer &&
          typeof document !== "undefined" &&
          createPortal(
            <div
              className="fixed inset-0 z-[90] flex items-center justify-center bg-[#041014]/70 backdrop-blur-sm p-4"
              role="dialog"
              aria-modal="true"
              aria-label="Log Activity"
              onClick={() => setLogActivityOpen(false)}
            >
              <div
                className="w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-[22px] bg-white border border-[#09232d]/12 shadow-2xl p-6 space-y-4 text-[#09232d]"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-[#09232d]">
                    Log Activity · {selectedCustomer.name}
                  </h2>
                  <button
                    type="button"
                    aria-label="Close modal"
                    onClick={() => setLogActivityOpen(false)}
                    className="p-1.5 rounded-full text-[#64748b] hover:bg-[#f4f7f8] hover:text-[#09232d] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={handleLogActivity} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#334155] mb-1">
                      Activity Type
                    </label>
                    <SearchableSelect
                      value={activityType}
                      onChange={(val) =>
                        setActivityType(
                          val as "note" | "call" | "meeting" | "email" | "qbr"
                        )
                      }
                      options={[
                        { value: "call", label: "Call" },
                        { value: "meeting", label: "Meeting" },
                        { value: "email", label: "Email" },
                        { value: "qbr", label: "QBR" },
                        { value: "note", label: "Note" },
                      ]}
                      className="w-full rounded-xl border border-[#09232d]/15 px-3 py-2 text-xs text-[#09232d] bg-white outline-none focus:border-[#0d9488]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#334155] mb-1">
                      Activity Summary
                    </label>
                    <input
                      type="text"
                      required
                      value={activityTitle}
                      onChange={(e) => setActivityTitle(e.target.value)}
                      placeholder="e.g. Executive QBR Call Completed"
                      className="w-full rounded-xl border border-[#09232d]/15 px-3 py-2 text-xs text-[#09232d] outline-none focus:border-[#0d9488]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#334155] mb-1">
                      Details / Notes
                    </label>
                    <input
                      type="text"
                      value={activitySubtitle}
                      onChange={(e) => setActivitySubtitle(e.target.value)}
                      placeholder="e.g. Reviewed Q4 expansion roadmap with CFO"
                      className="w-full rounded-xl border border-[#09232d]/15 px-3 py-2 text-xs text-[#09232d] outline-none focus:border-[#0d9488]"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setLogActivityOpen(false)}
                      className="px-4 py-2 rounded-full border border-[#09232d]/15 text-xs font-semibold text-[#475569] hover:bg-[#f4f7f8] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={logActivityMutation.isPending}
                      className="px-4 py-2 rounded-full bg-[#09232d] text-white text-xs font-semibold hover:bg-[#133b49] disabled:opacity-50 cursor-pointer"
                    >
                      {logActivityMutation.isPending ? "Saving…" : "Save Activity"}
                    </button>
                  </div>
                </form>
              </div>
            </div>,
            document.body
          )}

        {emailContact && selectedCustomer?.emailLeadId && (
          <CustomerEmailModal
            leadId={selectedCustomer.emailLeadId}
            customerName={selectedCustomer.name}
            contactName={emailContact.name}
            contactEmail={emailContact.email}
            onClose={() => setEmailContact(null)}
            onSent={() => {
              const name = emailContact.name;
              setEmailContact(null);
              showToast(`Email sent to ${name}`);
            }}
          />
        )}
      </div>
    </div>
  );
}
