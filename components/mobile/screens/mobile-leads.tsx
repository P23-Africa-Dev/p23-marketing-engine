"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { formatDistanceToNowStrict, parseISO } from "date-fns";
import { Flame, Plus, Search, Users, X } from "lucide-react";
import { useAuthStore } from "@/store/auth";
import { useLeads } from "@/hooks/use-crm";
import { getActiveCompanyContext } from "@/lib/company-context";
import { CRM_LEAD_STAGES, getSourceLabel, getStageMeta } from "@/lib/crm/stages";
import { resolveAvatarSrc } from "@/lib/avatar";
import type { LeadApiItem } from "@/lib/api/crm";
import { MobileHeader } from "@/components/mobile/mobile-header";
import { Avatar, EmptyState, Pill, SkeletonList, Spinner } from "@/components/mobile/states";
import { AddLeadSheet } from "@/components/mobile/screens/add-lead-sheet";

const PER_PAGE = 20;

function relativeTime(value?: string | null): string {
  if (!value) return "just now";
  try {
    return `${formatDistanceToNowStrict(parseISO(value))} ago`;
  } catch {
    return "just now";
  }
}

/** Factory LeadCard: #0B3343 two-column card with coral "Open Details". */
function LeadCard({ lead }: { lead: LeadApiItem }) {
  const stage = getStageMeta(lead.status);
  const hot = Boolean(lead.is_hot || (lead.score ?? 0) >= 80);
  const assigneeName = lead.assignee?.name ?? "Unassigned";
  const subtitle = lead.company_name || getSourceLabel(lead.source);

  return (
    <div className="p23-m-list-card mb-3 flex select-none p-3.5">
      {/* Left Section */}
      <div className="flex min-w-0 flex-1 flex-col justify-between pr-2.5">
        <div>
          <h4 className="mb-0.5 flex items-center gap-1 truncate text-sm font-bold text-white">
            <span className="truncate">{lead.name}</span>
            {hot ? <Flame size={13} className="shrink-0 text-[#FD6046]" aria-label="Hot lead" /> : null}
          </h4>
          {subtitle ? <p className="mb-1.5 line-clamp-2 text-[11px] leading-snug text-white/55">{subtitle}</p> : null}
          {lead.location ? (
            <div className="mb-2">
              <span className="mb-0.5 block text-[11px] font-semibold text-[#44AFCD]">Location</span>
              <p className="line-clamp-2 text-[11px] leading-snug text-white/70 underline decoration-white/40">{lead.location}</p>
            </div>
          ) : null}
        </div>
        <Link
          href={`/crm/leads/${lead.id}`}
          className="self-start rounded-[20px] bg-[#FD6046] px-3.5 py-1.5 text-[11px] font-semibold text-white transition-colors duration-150 hover:bg-[#E0533C] active:scale-95"
        >
          Open Details
        </Link>
      </div>

      {/* Vertical Divider */}
      <div className="mx-1 w-[0.5px] bg-white/[0.12]" />

      {/* Right Section */}
      <div className="flex min-w-0 flex-[0.85] flex-col justify-between pl-2.5">
        <div>
          <span className="mb-0.5 block text-xs font-bold text-white">Last Update</span>
          <p className="mb-2 line-clamp-2 text-[11px] leading-snug text-white/60">
            {lead.last_interaction || lead.next_action || "No recent update"}
          </p>
        </div>
        <div className="mb-2.5">
          <div
            className="inline-flex items-center gap-1 rounded-[20px] px-2.5 py-1 text-[11px] font-semibold"
            style={{ backgroundColor: `${stage.color}22`, color: stage.color }}
          >
            <span>{stage.label}</span>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Avatar name={assigneeName} src={lead.assignee?.avatar_url ? resolveAvatarSrc(lead.assignee.avatar_url) : null} size={20} />
          <span className="flex-1 truncate text-[10px] text-white/60">
            {assigneeName} · {relativeTime(lead.updated_at)}
          </span>
        </div>
      </div>
    </div>
  );
}

export function MobileLeads() {
  const searchParams = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const { apiCompanyId } = getActiveCompanyContext(user);

  const [searchInput, setSearchInput] = useState("");
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [search, setSearch] = useState("");
  const [stage, setStage] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<LeadApiItem[]>([]);
  const [addOpen, setAddOpen] = useState(() => searchParams.get("new") === "1");

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- filters changed, start again from page 1
    setPage(1);
    setItems([]);
  }, [search, stage]);

  const { data, isLoading, isFetching, isError, isPlaceholderData, refetch } = useLeads(
    {
      company_id: apiCompanyId ?? undefined,
      page,
      per_page: PER_PAGE,
      search: search || undefined,
      status: stage !== "all" ? stage : undefined,
    },
    "/admin",
  );

  useEffect(() => {
    // Ignore the previous filter's results that react-query shows as a placeholder.
    if (!data || isPlaceholderData) return;
    const currentPage = data.pagination.current_page ?? page;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- append the page that just arrived
    setItems((prev) => {
      if (currentPage <= 1) return data.leads;
      const seen = new Set(prev.map((l) => l.id));
      return [...prev, ...data.leads.filter((l) => !seen.has(l.id))];
    });
  }, [data, page, isPlaceholderData]);

  const hasMore = Boolean(data?.pagination.next_page_url);
  const total = data?.pagination.total;
  const showLoading = isLoading || ((isFetching || isPlaceholderData) && items.length === 0);
  const stagePills = useMemo(() => [{ id: "all", label: "All", color: "#44AFCD" }, ...CRM_LEAD_STAGES], []);

  return (
    <>
      <MobileHeader title="Leads">
        {/* Factory search bar */}
        <div
          className={`flex h-12 min-w-0 flex-1 items-center rounded-[28px] border bg-white/[0.08] px-3.5 transition-all ${
            isSearchFocused ? "border-[#44AFCD]/40" : "border-transparent"
          }`}
        >
          <Search size={18} className="mr-2 shrink-0 text-white/60" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onFocus={() => setIsSearchFocused(true)}
            onBlur={() => setIsSearchFocused(false)}
            placeholder="Search For Leads"
            aria-label="Search leads"
            className="min-w-0 flex-1 border-none bg-transparent p-0 text-sm text-white placeholder-white/40 focus:outline-none"
          />
          {searchInput ? (
            <button type="button" onClick={() => setSearchInput("")} aria-label="Clear search" className="px-2 text-white/50 hover:text-white">
              <X size={14} />
            </button>
          ) : null}
        </div>
      </MobileHeader>

      <div className="flex flex-col px-5">
        <div className="mb-4 flex items-baseline justify-between">
          <h3 className="text-lg font-bold text-white">All Lead List</h3>
          {total != null ? <span className="text-xs text-white/40">{total} leads</span> : null}
        </div>

        <div className="no-scrollbar -mx-5 mb-4 flex gap-2 overflow-x-auto px-5 pb-1" role="group" aria-label="Filter by status">
          {stagePills.map((s) => (
            <Pill key={s.id} active={stage === s.id} color={s.color} onClick={() => setStage(s.id)}>
              {s.label}
            </Pill>
          ))}
        </div>

        {!apiCompanyId ? (
          <EmptyState icon={Users} title="No workspace found" body="No active company context was found for this account." />
        ) : isError && items.length === 0 ? (
          <EmptyState
            icon={Users}
            title="Failed to load leads"
            body="Check your connection and try again."
            action={
              <button type="button" onClick={() => void refetch()} className="rounded-full bg-white/[0.08] px-6 py-2 text-xs font-semibold text-[#44AFCD]">
                Retry
              </button>
            }
          />
        ) : showLoading ? (
          <SkeletonList />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Users}
            title={search || stage !== "all" ? "No leads matched your search" : "No leads available"}
            action={
              <button type="button" onClick={() => setAddOpen(true)} className="p23-btn-primary w-full">
                <Plus size={16} /> Add Lead
              </button>
            }
          />
        ) : (
          <div>
            {items.map((lead) => (
              <LeadCard key={lead.id} lead={lead} />
            ))}
          </div>
        )}

        {hasMore && items.length > 0 ? (
          isFetching ? (
            <Spinner className="py-4" />
          ) : (
            <button type="button" onClick={() => setPage((p) => p + 1)} className="p23-btn-ghost w-full">
              Load more
            </button>
          )
        ) : null}
      </div>

      <button
        type="button"
        onClick={() => setAddOpen(true)}
        aria-label="Add lead"
        className="fixed bottom-[calc(116px+env(safe-area-inset-bottom))] right-[max(1.25rem,calc(50vw-224px+1.25rem))] z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[#FD6046] text-white shadow-[0_16px_36px_rgba(253,96,70,0.6)] transition-transform active:scale-95"
      >
        <Plus size={26} />
      </button>

      <AddLeadSheet open={addOpen} onClose={() => setAddOpen(false)} />
    </>
  );
}
