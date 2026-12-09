"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Flame, Loader2, Plus, Search, Users } from "lucide-react";
import { useAuthStore } from "@/store/auth";
import { useLeads } from "@/hooks/use-crm";
import { getActiveCompanyContext } from "@/lib/company-context";
import { CRM_LEAD_STAGES, getSourceLabel, getStageMeta } from "@/lib/crm/stages";
import type { LeadApiItem } from "@/lib/api/crm";
import { MobileHeader } from "@/components/mobile/mobile-header";
import { Avatar, EmptyState, Pill, SkeletonList } from "@/components/mobile/states";
import { AddLeadSheet } from "@/components/mobile/screens/add-lead-sheet";

const PER_PAGE = 20;

function LeadCard({ lead }: { lead: LeadApiItem }) {
  const stage = getStageMeta(lead.status);
  const hot = Boolean(lead.is_hot || (lead.score ?? 0) >= 80);
  return (
    <Link href={`/crm/leads/${lead.id}`} className="p23-m-card flex items-center gap-3 p-4 active:scale-[0.99]">
      <Avatar name={lead.name} src={lead.logo_url} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p className="truncate text-sm font-semibold">{lead.name}</p>
          {hot ? <Flame size={14} className="shrink-0 text-orange-300" aria-label="Hot lead" /> : null}
        </div>
        <p className="truncate text-xs text-white/55">{lead.company_name || lead.email || lead.phone || "No contact details"}</p>
        <div className="mt-2 flex items-center gap-2">
          <span
            className="rounded-full px-2 py-0.5 text-[10px] font-bold"
            style={{ backgroundColor: `${stage.color}2e`, color: stage.color }}
          >
            {stage.shortLabel}
          </span>
          <span className="text-[10px] text-white/45">{getSourceLabel(lead.source)}</span>
          {lead.score != null ? <span className="ml-auto text-[11px] font-bold text-[#2ae9c9]">{lead.score}</span> : null}
        </div>
      </div>
    </Link>
  );
}

export function MobileLeads() {
  const searchParams = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const { apiCompanyId } = getActiveCompanyContext(user);

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [stage, setStage] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<LeadApiItem[]>([]);
  const [addOpen, setAddOpen] = useState(() => searchParams.get("new") === "1");

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Reset the accumulated list whenever filters change.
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
  const showSkeleton = isLoading || ((isFetching || isPlaceholderData) && items.length === 0);

  const stagePills = useMemo(() => [{ id: "all", shortLabel: "All" }, ...CRM_LEAD_STAGES], []);

  return (
    <>
      <MobileHeader eyebrow={total != null ? `${total} leads` : "CRM"} title="Leads" />

      <div className="flex flex-col gap-4 px-5">
        <div className="relative">
          <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/40" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search name, company, email"
            aria-label="Search leads"
            className="p23-m-input pl-11"
          />
        </div>

        <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5" role="group" aria-label="Filter by stage">
          {stagePills.map((s) => (
            <Pill key={s.id} active={stage === s.id} onClick={() => setStage(s.id)}>
              {s.shortLabel}
            </Pill>
          ))}
        </div>

        {!apiCompanyId ? (
          <EmptyState icon={Users} title="No workspace found" body="No active company context was found for this account. Sign out and back in, or open Settings." />
        ) : isError && items.length === 0 ? (
          <EmptyState
            icon={Users}
            title="Couldn't load leads"
            body="Check your connection and try again."
            action={
              <button type="button" onClick={() => void refetch()} className="p23-btn-ghost w-full">
                Retry
              </button>
            }
          />
        ) : showSkeleton ? (
          <SkeletonList />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Users}
            title={search || stage !== "all" ? "No matching leads" : "No leads yet"}
            body={search || stage !== "all" ? "Try a different search or stage." : "Add your first lead to start the pipeline."}
            action={
              <button type="button" onClick={() => setAddOpen(true)} className="p23-btn-primary w-full">
                <Plus size={16} /> Add lead
              </button>
            }
          />
        ) : (
          <ul className="flex flex-col gap-3">
            {items.map((lead) => (
              <li key={lead.id}>
                <LeadCard lead={lead} />
              </li>
            ))}
          </ul>
        )}

        {hasMore && items.length > 0 ? (
          <button
            type="button"
            onClick={() => setPage((p) => p + 1)}
            disabled={isFetching}
            className="p23-btn-ghost w-full"
          >
            {isFetching ? <Loader2 size={16} className="animate-spin" /> : null}
            Load more
          </button>
        ) : null}
      </div>

      <button
        type="button"
        onClick={() => setAddOpen(true)}
        aria-label="Add lead"
        className="fixed bottom-[calc(112px+env(safe-area-inset-bottom))] right-[max(1.25rem,calc(50vw-224px+1.25rem))] z-40 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-[#2ae9c9] to-[#14b8a6] text-[#022228] shadow-[0_12px_28px_-8px_rgba(42,233,201,0.7)] active:scale-95"
      >
        <Plus size={26} />
      </button>

      <AddLeadSheet open={addOpen} onClose={() => setAddOpen(false)} />
    </>
  );
}
