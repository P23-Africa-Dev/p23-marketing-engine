"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Briefcase,
  Check,
  CheckCircle2,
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
  INITIAL_CUSTOMERS,
  INITIAL_CUSTOMERS_METRICS,
  OWNERS,
  type CustomerEngine,
  type CustomerRecord,
  type CustomerStatus,
} from "@/lib/api/contracts/customers";

const ENGINE_TABS: Array<{
  key: "All" | CustomerEngine;
  label: string;
}> = [
  { key: "All", label: "All" },
  { key: "B2B Market Entry", label: "B2B Market Entry" },
  { key: "Membership", label: "Membership" },
  { key: "Paid Programmes", label: "Paid Programmes" },
];

const STATUS_OPTIONS: CustomerStatus[] = [
  "Active",
  "Onboarding",
  "Renewal due",
  "At risk",
];

function EngineIconBadge({ engine }: { engine: CustomerEngine }) {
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
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#f5f3ff] text-[#7c3aed] border border-[#ddd6fe]"
    >
      <GraduationCap className="h-3 w-3" />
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

function StatusBadge({ status }: { status: CustomerStatus }) {
  const styles: Record<CustomerStatus, { bg: string; text: string; dot: string }> = {
    Active: { bg: "#dcfce7", text: "#15803d", dot: "#16a34a" },
    "Renewal due": { bg: "#fef3c7", text: "#b45309", dot: "#d97706" },
    Onboarding: { bg: "#e0f2fe", text: "#0369a1", dot: "#0284c7" },
    "At risk": { bg: "#ffe4e6", text: "#be123c", dot: "#e11d48" },
  };
  const s = styles[status];
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap"
      style={{ backgroundColor: s.bg, color: s.text }}
    >
      <span
        aria-hidden="true"
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ backgroundColor: s.dot }}
      />
      {status}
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
  const [customers, setCustomers] = useState<CustomerRecord[]>(INITIAL_CUSTOMERS);
  const [selectedId, setSelectedId] = useState<string>(INITIAL_CUSTOMERS[0].id);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(() => new Set());
  const [activeEngineTab, setActiveEngineTab] = useState<"All" | CustomerEngine>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | CustomerStatus>("All");
  const [countryFilter, setCountryFilter] = useState<string>("All");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [mobileDetailsOpen, setMobileDetailsOpen] = useState(false);
  const detailsDialogRef = useRef<HTMLDialogElement>(null);
  const swipeStartY = useRef<number | null>(null);
  const filtersRef = useRef<HTMLDivElement>(null);

  function selectCustomer(id: string) {
    setSelectedId(id);
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 639px)").matches
    ) {
      setMobileDetailsOpen(true);
    }
  }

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

  // Add Customer form state
  const [newCustName, setNewCustName] = useState("");
  const [newCustIndustry, setNewCustIndustry] = useState("Fintech");
  const [newCustCity, setNewCustCity] = useState("Lagos");
  const [newCustCountry, setNewCustCountry] = useState("Nigeria");
  const [newCustEngine, setNewCustEngine] = useState<CustomerEngine>("B2B Market Entry");
  const [newCustLtv, setNewCustLtv] = useState("18500");
  const [newCustOwner, setNewCustOwner] = useState<"AO" | "TB" | "CE">("AO");

  // New Deal form state
  const [dealTitle, setDealTitle] = useState("");
  const [dealValue, setDealValue] = useState("15000");

  // Log Activity form state
  const [activityTitle, setActivityTitle] = useState("");
  const [activitySubtitle, setActivitySubtitle] = useState("");

  function showToast(msg: string) {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3400);
  }

  // Live portfolio metrics derived from current customer records (updates when accounts/deals change)
  const liveMetrics = useMemo(() => {
    const totalCount = customers.length;
    const totalLtvUsd = customers.reduce((sum, c) => sum + c.lifetimeValueUsd, 0);
    const avgLtvUsd = totalCount > 0 ? Math.round(totalLtvUsd / totalCount) : 0;
    const activeCount = customers.filter((c) => c.status === "Active").length;
    const renewalDueCount = customers.filter((c) => c.status === "Renewal due").length;
    const atRiskCount = customers.filter((c) => c.status === "At risk").length;
    const avgHealth =
      totalCount > 0
        ? Math.round(customers.reduce((sum, c) => sum + c.healthScore, 0) / totalCount)
        : 0;

    const engineCounts: Record<"All" | CustomerEngine, number> = {
      All: totalCount,
      "B2B Market Entry": customers.filter((c) => c.primaryEngine === "B2B Market Entry").length,
      Membership: customers.filter((c) => c.primaryEngine === "Membership").length,
      "Paid Programmes": customers.filter((c) => c.primaryEngine === "Paid Programmes").length,
    };

    return {
      totalCount,
      totalLtvFormatted: `$${totalLtvUsd.toLocaleString("en-US")}`,
      avgLtvFormatted: `$${avgLtvUsd.toLocaleString("en-US")}`,
      activeCount,
      activeRatePct: totalCount > 0 ? Math.round((activeCount / totalCount) * 100) : 0,
      renewalDueCount,
      atRiskCount,
      attentionCount: renewalDueCount + atRiskCount,
      avgHealth,
      engineCounts,
      monthlyChurnFormatted: INITIAL_CUSTOMERS_METRICS.churnRate.formatted,
      monthlyChurnDelta: INITIAL_CUSTOMERS_METRICS.churnRate.deltaPercent,
    };
  }, [customers]);

  const countries = useMemo(() => {
    const set = new Set(customers.map((c) => c.country));
    return ["All", ...Array.from(set).sort()];
  }, [customers]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (statusFilter !== "All") count += 1;
    if (countryFilter !== "All") count += 1;
    return count;
  }, [statusFilter, countryFilter]);

  const filteredCustomers = useMemo(() => {
    return customers.filter((c) => {
      if (activeEngineTab !== "All" && c.primaryEngine !== activeEngineTab) {
        return false;
      }
      if (statusFilter !== "All" && c.status !== statusFilter) {
        return false;
      }
      if (countryFilter !== "All" && c.country !== countryFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const matchName = c.name.toLowerCase().includes(q);
        const matchInd = c.industry.toLowerCase().includes(q);
        const matchCountry = c.country.toLowerCase().includes(q);
        const matchOwner = c.owner.name.toLowerCase().includes(q);
        if (!matchName && !matchInd && !matchCountry && !matchOwner) {
          return false;
        }
      }
      return true;
    });
  }, [customers, activeEngineTab, statusFilter, countryFilter, searchQuery]);

  const selectedCustomer = useMemo(() => {
    return (
      customers.find((c) => c.id === selectedId) ??
      filteredCustomers[0] ??
      customers[0]
    );
  }, [customers, filteredCustomers, selectedId]);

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

  function toggleCheckRow(id: string) {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleUpdateCustomerStatus(id: string, nextStatus: CustomerStatus) {
    setCustomers((prev) =>
      prev.map((c) =>
        c.id === id
          ? {
              ...c,
              status: nextStatus,
              lastActivity: "Just now",
              timeline: [
                {
                  id: `tl-status-${Date.now()}`,
                  title: `Account status updated to ${nextStatus}`,
                  subtitle: `Updated by ${c.owner.name}`,
                  relativeTime: "now",
                  dotColor:
                    nextStatus === "At risk"
                      ? "#e11d48"
                      : nextStatus === "Renewal due"
                      ? "#d97706"
                      : "#0d9488",
                },
                ...c.timeline,
              ],
            }
          : c
      )
    );
    showToast(`Updated account status to ${nextStatus}`);
  }

  function handleExportCsv() {
    const exportList =
      checkedIds.size > 0
        ? filteredCustomers.filter((c) => checkedIds.has(c.id))
        : filteredCustomers;

    const headers = [
      "Customer",
      "Industry",
      "Engine",
      "Country",
      "Lifetime Value",
      "Health Score",
      "Status",
      "Owner",
      "Last Activity",
    ];
    const rows = exportList.map((c) => [
      c.name,
      c.industry,
      c.primaryEngine,
      c.country,
      c.lifetimeValueFormatted,
      String(c.healthScore),
      c.status,
      c.owner.name,
      c.lastActivity,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
      .join("\n");

    try {
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "p23-customers-export.csv";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      // Ignore in test environments without full Blob URL support
    }
    showToast(`Exported ${exportList.length} customers to CSV`);
  }

  function handleAddCustomer(e: React.FormEvent) {
    e.preventDefault();
    if (!newCustName.trim()) return;

    const words = newCustName.trim().split(/\s+/);
    const initials =
      words.length >= 2
        ? `${words[0][0]}${words[1][0]}`.toUpperCase()
        : newCustName.trim().slice(0, 2).toUpperCase();

    const ltvNum = Math.max(0, Number(newCustLtv) || 15000);
    const ltvFormatted = `$${ltvNum.toLocaleString("en-US")}`;
    const newRecord: CustomerRecord = {
      id: `cust-${Date.now()}`,
      initials,
      avatarBg: "#ccfbf1",
      avatarText: "#0f766e",
      name: newCustName.trim(),
      industry: newCustIndustry.trim() || "Technology",
      city: newCustCity.trim() || "Lagos",
      country: newCustCountry.trim() || "Nigeria",
      sinceLabel: "Dec 2026",
      primaryEngine: newCustEngine,
      engines: [newCustEngine],
      lifetimeValueUsd: ltvNum,
      lifetimeValueFormatted: ltvFormatted,
      ltvDelta90dFormatted: `+${ltvFormatted} in the last 90 days`,
      healthScore: 88,
      status: "Onboarding",
      owner: OWNERS[newCustOwner],
      lastActivity: "Just now",
      dealsWon: 1,
      openOpps: 1,
      timeline: [
        {
          id: `tl-${Date.now()}`,
          title: `Account converted via ${newCustEngine}`,
          subtitle: `${ltvFormatted} · Assigned to ${OWNERS[newCustOwner].name}`,
          relativeTime: "1m",
          dotColor: "#0d9488",
        },
      ],
      contacts: [
        {
          id: `ct-${Date.now()}`,
          initials,
          name: `${newCustName.trim().split(" ")[0]} Executive`,
          role: "Primary Contact",
          email: `contact@${newCustName
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "")}.com`,
          avatarBg: "#bae6fd",
          avatarText: "#0c4a6e",
        },
      ],
    };

    setCustomers((prev) => [newRecord, ...prev]);
    setSelectedId(newRecord.id);
    setNewCustName("");
    setAddCustomerOpen(false);
    showToast(`Added ${newRecord.name} to Customers`);
  }

  function handleCreateDeal(e: React.FormEvent) {
    e.preventDefault();
    if (!dealTitle.trim() || !selectedCustomer) return;
    const amount = Math.max(0, Number(dealValue) || 10000);
    const formattedAmount = `$${amount.toLocaleString("en-US")}`;

    setCustomers((prev) =>
      prev.map((c) =>
        c.id === selectedCustomer.id
          ? {
              ...c,
              openOpps: c.openOpps + 1,
              lastActivity: "Just now",
              timeline: [
                {
                  id: `tl-deal-${Date.now()}`,
                  title: `Opportunity: ${dealTitle.trim()}`,
                  subtitle: `${formattedAmount} · Proposal created by ${c.owner.name}`,
                  relativeTime: "now",
                  dotColor: "#7c3aed",
                },
                ...c.timeline,
              ],
            }
          : c
      )
    );
    setDealTitle("");
    setNewDealOpen(false);
    showToast(`New deal "${dealTitle.trim()}" created for ${selectedCustomer.name}`);
  }

  function handleLogActivity(e: React.FormEvent) {
    e.preventDefault();
    if (!activityTitle.trim() || !selectedCustomer) return;

    setCustomers((prev) =>
      prev.map((c) =>
        c.id === selectedCustomer.id
          ? {
              ...c,
              lastActivity: "Just now",
              timeline: [
                {
                  id: `tl-act-${Date.now()}`,
                  title: activityTitle.trim(),
                  subtitle:
                    activitySubtitle.trim() || `Logged by ${c.owner.name}`,
                  relativeTime: "now",
                  dotColor: "#0d9488",
                },
                ...c.timeline,
              ],
            }
          : c
      )
    );
    setActivityTitle("");
    setActivitySubtitle("");
    setLogActivityOpen(false);
    showToast(`Activity logged for ${selectedCustomer.name}`);
  }

  const customerInspector = selectedCustomer ? (
    <aside
      className="rounded-[22px] border border-[#09232d]/[0.08] bg-white p-5 space-y-5 text-[#09232d] shadow-[var(--exec-light-card-shadow)]"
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

        <StatusBadge status={selectedCustomer.status} />
      </div>

      {/* Lifetime Value Dark-Teal Card (high contrast, cohesive with P23 system) */}
      <div className="rounded-[18px] bg-[#09232d] p-4.5 text-white space-y-3.5 shadow-[var(--exec-dark-card-shadow)]">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="text-[11.5px] font-medium text-white/65">
              Account Lifetime Value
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
          <span className="block text-[10px] font-bold uppercase tracking-wider text-[#64748b]">
            Deals Won
          </span>
          <span className="block text-xl font-bold text-[#09232d] mt-1 tabular-nums">
            {selectedCustomer.dealsWon}
          </span>
        </div>

        <div className="rounded-xl bg-[#f4f7f8] border border-[#09232d]/[0.07] p-3">
          <span className="block text-[10px] font-bold uppercase tracking-wider text-[#64748b]">
            Open Opps
          </span>
          <span className="block text-xl font-bold text-[#09232d] mt-1 tabular-nums">
            {selectedCustomer.openOpps}
          </span>
        </div>

        <div className="rounded-xl bg-[#f4f7f8] border border-[#09232d]/[0.07] p-3">
          <span className="block text-[10px] font-bold uppercase tracking-wider text-[#64748b]">
            Health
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

      {/* Inline Account Status Management */}
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#f4f7f8] border border-[#09232d]/[0.07] px-3.5 py-2.5">
        <label
          htmlFor="inspector-status-select"
          className="text-[11px] font-bold uppercase tracking-wider text-[#64748b]"
        >
          Account Status
        </label>
        <select
          id="inspector-status-select"
          data-testid="inspector-status-select"
          value={selectedCustomer.status}
          onChange={(e) =>
            handleUpdateCustomerStatus(
              selectedCustomer.id,
              e.target.value as CustomerStatus
            )
          }
          className="rounded-full border border-[#09232d]/15 bg-white px-3 py-1 text-[11.5px] font-semibold text-[#09232d] outline-none cursor-pointer focus:border-[#0d9488]"
        >
          {STATUS_OPTIONS.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      </div>

      {/* Active Business Engines */}
      <div>
        <h3 className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[#64748b] mb-2">
          Active Engines
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          {selectedCustomer.engines.map((eng) => (
            <EnginePill key={eng} engine={eng} />
          ))}
        </div>
      </div>

      {/* Recent Timeline */}
      <div>
        <h3 className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[#64748b] mb-3">
          Recent Timeline
        </h3>
        <div className="space-y-3">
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
        <h3 className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[#64748b] mb-2.5">
          Key Contacts
        </h3>
        <div className="space-y-2">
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

              <a
                href={`mailto:${contact.email}`}
                onClick={() =>
                  showToast(`Opening email to ${contact.name} (${contact.email})`)
                }
                aria-label={`Email ${contact.name}`}
                title={contact.email}
                className="w-8 h-8 rounded-lg bg-white border border-[#09232d]/12 flex items-center justify-center text-[#09232d] hover:border-[#0d9488] hover:text-[#0f766e] transition-colors shrink-0"
              >
                <Mail className="w-3.5 h-3.5" />
              </a>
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
              href="/email-automation?source=customers"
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
              <span>
                {checkedIds.size > 0
                  ? `Export Selected (${checkedIds.size})`
                  : "Export CSV"}
              </span>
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

        {/* Row 1: Split-Canvas Hero Overview (Heading Left + Mint Hero & Dark KPI Bars Right) */}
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
                  setStatusFilter(statusFilter === "At risk" ? "All" : "At risk");
                  setActiveEngineTab("All");
                }}
                data-testid="quick-filter-at-risk"
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold border transition-colors cursor-pointer ${
                  statusFilter === "At risk"
                    ? "bg-[#ffe4e6] text-[#be123c] border-[#fda4af]"
                    : "bg-white/[0.08] text-white/85 border-white/15 hover:border-[#fda4af]/60"
                }`}
              >
                <AlertTriangle className="w-3 h-3 text-[#fb7185]" />
                <span>{liveMetrics.atRiskCount} At risk</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setStatusFilter(
                    statusFilter === "Renewal due" ? "All" : "Renewal due"
                  );
                  setActiveEngineTab("All");
                }}
                data-testid="quick-filter-renewal"
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold border transition-colors cursor-pointer ${
                  statusFilter === "Renewal due"
                    ? "bg-[#fef3c7] text-[#b45309] border-[#fcd34d]"
                    : "bg-white/[0.08] text-white/85 border-white/15 hover:border-[#fcd34d]/60"
                }`}
              >
                <span>{liveMetrics.renewalDueCount} Renewal due</span>
              </button>
            </div>
          </div>

          {/* Center: Signature Mint-Lime Portfolio Hero Card (overlapping dark/light band) */}
          <section
            data-testid="kpi-total-customers"
            aria-label="Customer portfolio overview"
            className="relative overflow-hidden rounded-[22px] p-5 sm:p-6 flex flex-col justify-between min-h-[212px] text-[#022228] shadow-[0_18px_38px_-10px_rgba(9,35,45,0.34),0_6px_16px_-4px_rgba(9,35,45,0.18),inset_0_1px_0_rgba(255,255,255,0.4)]"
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
                <span className="text-[13px] font-semibold tracking-tight text-[#022228]/80">
                  Portfolio Lifetime Value
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#022228]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#022228] tabular-nums">
                  <ArrowUpRight className="w-3 h-3" />+
                  {INITIAL_CUSTOMERS_METRICS.totalCustomers.deltaPercent}%
                </span>
              </div>

              <div className="mt-2 flex flex-wrap items-baseline gap-2.5">
                <strong className="text-[34px] sm:text-[38px] font-bold tracking-tight leading-none tabular-nums">
                  {liveMetrics.totalLtvFormatted}
                </strong>
                <span className="text-[13px] font-bold text-[#022228]/70 tabular-nums">
                  across {liveMetrics.totalCount} accounts
                </span>
              </div>
              <p className="mt-1.5 text-[12px] font-medium text-[#022228]/75">
                Avg. health score {liveMetrics.avgHealth}/100 · {liveMetrics.activeRatePct}% active retention
              </p>
            </div>

            {/* Live Engine Distribution Strip */}
            <div className="relative z-10 mt-4 pt-3 border-t border-[#022228]/12">
              <div className="flex h-2 overflow-hidden rounded-full gap-1 bg-[#022228]/10 mb-2.5">
                {(["B2B Market Entry", "Membership", "Paid Programmes"] as CustomerEngine[]).map(
                  (engine, idx) => {
                    const pct =
                      liveMetrics.totalCount > 0
                        ? (liveMetrics.engineCounts[engine] / liveMetrics.totalCount) * 100
                        : 0;
                    const bg = ["#022228", "#0f766e", "#ffffff"][idx];
                    return (
                      <div
                        key={engine}
                        style={{ width: `${pct}%`, backgroundColor: bg }}
                        className="h-full rounded-full transition-all duration-300"
                      />
                    );
                  }
                )}
              </div>
              <div className="grid grid-cols-3 gap-2 text-[11px]">
                {(["B2B Market Entry", "Membership", "Paid Programmes"] as CustomerEngine[]).map(
                  (engine) => (
                    <button
                      key={engine}
                      type="button"
                      onClick={() =>
                        setActiveEngineTab(activeEngineTab === engine ? "All" : engine)
                      }
                      className="text-left group cursor-pointer"
                    >
                      <span className="block text-[10px] font-semibold text-[#022228]/70 truncate group-hover:text-[#022228]">
                        {engine}
                      </span>
                      <span className="block text-[14px] font-bold text-[#022228] tabular-nums">
                        {liveMetrics.engineCounts[engine]}
                      </span>
                    </button>
                  )
                )}
              </div>
            </div>
          </section>

          {/* Right: 2 Stacked Dark #09232d KPI Bars (matching Dashboard & Analytics rhythm) */}
          <div className="flex flex-col justify-between gap-3">
            <section
              data-testid="kpi-active-accounts"
              className="flex-1 rounded-[18px] border border-[#294f5d]/40 bg-[#09232d] px-5 py-4 flex items-center justify-between gap-3 shadow-[var(--exec-dark-card-shadow)]"
            >
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-white/65">
                  <TrendingUp className="w-3.5 h-3.5 text-[#2ae9c9]" />
                  Active Accounts
                </span>
                <div className="mt-1 flex items-baseline gap-2">
                  <strong className="text-[26px] font-bold text-white leading-none tabular-nums">
                    {liveMetrics.activeCount}
                  </strong>
                  <span className="text-[11.5px] text-white/55 tabular-nums">
                    of {liveMetrics.totalCount} ({liveMetrics.activeRatePct}%)
                  </span>
                </div>
              </div>
              <span className="inline-flex items-center rounded-full bg-[#b8f78e] px-2.5 py-0.5 text-[11px] font-bold text-[#022228] tabular-nums shrink-0">
                +{INITIAL_CUSTOMERS_METRICS.activeAccounts.deltaPercent}%
              </span>
            </section>

            <div className="grid grid-cols-2 gap-3 flex-1">
              <section
                data-testid="kpi-avg-ltv"
                className="rounded-[18px] border border-[#294f5d]/40 bg-[#09232d] px-4 py-3.5 flex flex-col justify-between shadow-[var(--exec-dark-card-shadow)]"
              >
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white/65">
                  <Zap className="w-3 h-3 text-[#b8f78e]" />
                  Avg. LTV
                </span>
                <strong className="mt-1.5 text-[22px] font-bold text-white leading-none tabular-nums">
                  {liveMetrics.avgLtvFormatted}
                </strong>
                <span className="mt-1 text-[10.5px] text-[#2ae9c9] font-medium">
                  per converted account
                </span>
              </section>

              <section
                data-testid="kpi-churn-rate"
                className="rounded-[18px] border border-[#294f5d]/40 bg-[#09232d] px-4 py-3.5 flex flex-col justify-between shadow-[var(--exec-dark-card-shadow)]"
              >
                <span className="text-[11px] font-medium text-white/65">
                  Monthly Churn
                </span>
                <strong className="mt-1.5 text-[22px] font-bold text-white leading-none tabular-nums">
                  {liveMetrics.monthlyChurnFormatted}
                </strong>
                <span className="mt-1 text-[10.5px] text-[#b8f78e] font-medium tabular-nums">
                  ↓ {liveMetrics.monthlyChurnDelta}% · {liveMetrics.attentionCount} need review
                </span>
              </section>
            </div>
          </div>
        </div>

        {/* Row 2: Master-Detail Workspace (White Directory Table Left + Sticky White Inspector Right) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* LEFT: CUSTOMER DIRECTORY CARD (8 cols) */}
          <div
            className="xl:col-span-8 rounded-[22px] border border-[#09232d]/[0.08] bg-white p-4 sm:p-5 text-[#09232d] shadow-[var(--exec-light-card-shadow)]"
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
                  const count = liveMetrics.engineCounts[tab.key];

                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      data-testid={`engine-tab-${tab.key}`}
                      onClick={() => setActiveEngineTab(tab.key)}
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
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Search + Filters Popover */}
              <div className="flex items-center gap-2">
                <div className="relative flex-1 sm:w-52">
                  <Search className="w-3.5 h-3.5 text-[#64748b] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search customers, owner..."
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
                        <select
                          aria-label="Filter by status"
                          value={statusFilter}
                          onChange={(e) =>
                            setStatusFilter(e.target.value as "All" | CustomerStatus)
                          }
                          className="w-full rounded-xl border border-[#09232d]/15 px-2.5 py-1.5 text-xs text-[#09232d] bg-white outline-none focus:border-[#0d9488]"
                        >
                          <option value="All">All Statuses</option>
                          {STATUS_OPTIONS.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                          Country
                        </label>
                        <select
                          aria-label="Filter by country"
                          value={countryFilter}
                          onChange={(e) => setCountryFilter(e.target.value)}
                          className="w-full rounded-xl border border-[#09232d]/15 px-2.5 py-1.5 text-xs text-[#09232d] bg-white outline-none focus:border-[#0d9488]"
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
              <table className="w-full min-w-[740px] border-collapse">
                <thead>
                  <tr className="border-b border-[#09232d]/10 text-left text-[10.5px] font-bold uppercase tracking-[0.07em] text-[#64748b]">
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
                    <th className="py-3 px-2.5 text-right">LIFETIME VALUE</th>
                    <th className="py-3 px-2.5">HEALTH</th>
                    <th className="py-3 px-2.5">STATUS</th>
                    <th className="py-3 px-2.5">OWNER</th>
                    <th className="py-3 pl-2.5 pr-3 text-right">LAST ACTIVITY</th>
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
                        className={`group transition-colors cursor-pointer ${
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
                            <span>{cust.primaryEngine}</span>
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
                          <StatusBadge status={cust.status} />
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
                      <td colSpan={9} className="py-12 text-center">
                        <p className="text-xs font-semibold text-[#09232d]">
                          No customers match the active filters
                        </p>
                        <p className="text-[11.5px] text-[#64748b] mt-1">
                          Try clearing your search or resetting status and country filters.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveEngineTab("All");
                            setStatusFilter("All");
                            setCountryFilter("All");
                            setSearchQuery("");
                          }}
                          className="mt-3 rounded-full bg-[#09232d] px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#133b49] cursor-pointer"
                        >
                          Clear all filters
                        </button>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Honest Live Directory Footer */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-3.5 mt-2 border-t border-[#09232d]/[0.08] text-xs text-[#64748b]">
              <span className="tabular-nums">
                Showing{" "}
                <strong className="text-[#09232d]">
                  {filteredCustomers.length}
                </strong>{" "}
                of{" "}
                <strong className="text-[#09232d]">
                  {liveMetrics.totalCount}
                </strong>{" "}
                accounts
                {checkedIds.size > 0 && ` · ${checkedIds.size} selected`}
              </span>
              {activeFilterCount > 0 || activeEngineTab !== "All" || searchQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    setActiveEngineTab("All");
                    setStatusFilter("All");
                    setCountryFilter("All");
                    setSearchQuery("");
                  }}
                  className="text-[11.5px] font-semibold text-[#0f766e] hover:underline cursor-pointer"
                >
                  Reset view
                </button>
              ) : null}
            </div>
          </div>

          {/* RIGHT: STICKY SELECTED CUSTOMER INSPECTOR CARD (4 cols) */}
          <div className="hidden sm:block xl:col-span-4 xl:sticky xl:top-[92px]">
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
                        className="w-full rounded-xl border border-[#09232d]/15 px-3 py-2 text-xs text-[#09232d] outline-none focus:border-[#0d9488]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] mb-1">
                        Primary Engine
                      </label>
                      <select
                        value={newCustEngine}
                        onChange={(e) =>
                          setNewCustEngine(e.target.value as CustomerEngine)
                        }
                        className="w-full rounded-xl border border-[#09232d]/15 px-3 py-2 text-xs text-[#09232d] bg-white outline-none focus:border-[#0d9488]"
                      >
                        <option value="B2B Market Entry">B2B Market Entry</option>
                        <option value="Membership">Membership</option>
                        <option value="Paid Programmes">Paid Programmes</option>
                      </select>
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
                        className="w-full rounded-xl border border-[#09232d]/15 px-3 py-2 text-xs text-[#09232d] outline-none focus:border-[#0d9488]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] mb-1">
                        Lifetime Value (USD)
                      </label>
                      <input
                        type="number"
                        value={newCustLtv}
                        onChange={(e) => setNewCustLtv(e.target.value)}
                        className="w-full rounded-xl border border-[#09232d]/15 px-3 py-2 text-xs text-[#09232d] outline-none focus:border-[#0d9488]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] mb-1">
                        Account Owner
                      </label>
                      <select
                        value={newCustOwner}
                        onChange={(e) =>
                          setNewCustOwner(e.target.value as "AO" | "TB" | "CE")
                        }
                        className="w-full rounded-xl border border-[#09232d]/15 px-3 py-2 text-xs text-[#09232d] bg-white outline-none focus:border-[#0d9488]"
                      >
                        <option value="AO">Adeze Okafor (AO)</option>
                        <option value="TB">Tunde Bello (TB)</option>
                        <option value="CE">Chidi Eze (CE)</option>
                      </select>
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
                      className="px-4 py-2 rounded-full bg-[#09232d] text-white text-xs font-semibold hover:bg-[#133b49] cursor-pointer"
                    >
                      Save Customer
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

                  <div>
                    <label className="block text-xs font-semibold text-[#334155] mb-1">
                      Projected Value (USD)
                    </label>
                    <input
                      type="number"
                      value={dealValue}
                      onChange={(e) => setDealValue(e.target.value)}
                      className="w-full rounded-xl border border-[#09232d]/15 px-3 py-2 text-xs text-[#09232d] outline-none focus:border-[#0d9488]"
                    />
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
                      className="px-4 py-2 rounded-full bg-[#09232d] text-white text-xs font-semibold hover:bg-[#133b49] cursor-pointer"
                    >
                      Create Deal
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
                      className="px-4 py-2 rounded-full bg-[#09232d] text-white text-xs font-semibold hover:bg-[#133b49] cursor-pointer"
                    >
                      Save Activity
                    </button>
                  </div>
                </form>
              </div>
            </div>,
            document.body
          )}
      </div>
    </div>
  );
}
