"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, ChevronRight, Flame, Plus, Radar, Sparkles, TrendingDown, TrendingUp, Users } from "lucide-react";
import { useAuthStore } from "@/store/auth";
import { useExecutiveDashboard } from "@/hooks/use-executive-dashboard";
import { useLeads } from "@/hooks/use-crm";
import { getActiveCompanyContext } from "@/lib/company-context";
import { getStageMeta } from "@/lib/crm/stages";
import type { DashboardTimeRange } from "@/lib/api/contracts/executive-dashboard";
import { MobileHeader } from "@/components/mobile/mobile-header";
import { Avatar, Pill, SkeletonList } from "@/components/mobile/states";
import { AddLeadSheet } from "@/components/mobile/screens/add-lead-sheet";

const RANGES: Array<{ value: DashboardTimeRange; label: string }> = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
  { value: "1y", label: "1 year" },
];

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function Delta({ value }: { value: number }) {
  const up = value >= 0;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span className={`inline-flex items-center gap-1 text-[11px] font-semibold ${up ? "text-[#2ae9c9]" : "text-rose-300"}`}>
      <Icon size={12} />
      {up ? "+" : ""}
      {value}%
    </span>
  );
}

export function MobileHome() {
  const user = useAuthStore((s) => s.user);
  const { apiCompanyId } = getActiveCompanyContext(user);
  const [range, setRange] = useState<DashboardTimeRange>("30d");
  const [addOpen, setAddOpen] = useState(false);
  const { data } = useExecutiveDashboard(range);
  const { data: recent, isLoading: recentLoading } = useLeads(
    { company_id: apiCompanyId ?? undefined, per_page: 5, page: 1 },
    "/admin",
  );

  const firstName = user?.name?.trim().split(/\s+/)[0] ?? "there";
  const kpis = data?.kpis;
  const tiles = kpis
    ? [
        { label: "Qualified leads", value: kpis.qualifiedLeads.formatted, delta: kpis.qualifiedLeads.deltaPercent },
        { label: "Conversion", value: kpis.conversionRate.formatted, delta: kpis.conversionRate.deltaPercent },
        { label: "Active opps", value: kpis.activeOpps.formatted, delta: kpis.activeOpps.deltaPercent },
        { label: "Programmes", value: kpis.programmes.formatted, delta: kpis.programmes.deltaPercent },
      ]
    : [];

  return (
    <>
      <MobileHeader eyebrow={`${greeting()}, ${firstName}`} title="Dashboard" />

      <div className="flex flex-col gap-6 px-5">
        <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
          {RANGES.map((r) => (
            <Pill key={r.value} active={range === r.value} onClick={() => setRange(r.value)}>
              {r.label}
            </Pill>
          ))}
        </div>

        {kpis ? (
          <section
            aria-label="Total revenue"
            className="relative overflow-hidden rounded-3xl border border-[#2ae9c9]/20 bg-gradient-to-br from-[#022228] via-[#09353f] to-[#165e69] p-5 shadow-xl"
          >
            <div className="pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full bg-[#2ae9c9]/15 blur-3xl" />
            <p className="text-xs font-semibold text-white/70">Total revenue</p>
            <p className="mt-1 text-[32px] font-bold leading-none tracking-tight">{kpis.totalRevenue.formatted}</p>
            <div className="mt-3 flex items-center gap-2">
              <Delta value={kpis.totalRevenue.deltaPercent} />
              <span className="text-[11px] text-white/55">{kpis.totalRevenue.subtext}</span>
            </div>
          </section>
        ) : (
          <div className="h-[132px] animate-pulse rounded-3xl bg-white/5" />
        )}

        <section aria-label="Key metrics" className="grid grid-cols-2 gap-3">
          {tiles.map((tile) => (
            <div key={tile.label} className="p23-m-card p-4">
              <p className="text-[11px] font-medium text-white/60">{tile.label}</p>
              <p className="mt-1.5 text-[22px] font-bold leading-none">{tile.value}</p>
              <div className="mt-2">
                <Delta value={tile.delta} />
              </div>
            </div>
          ))}
        </section>

        <section aria-label="Quick actions" className="grid grid-cols-3 gap-3">
          <button type="button" onClick={() => setAddOpen(true)} className="p23-m-card flex flex-col items-center gap-2 py-4 active:scale-[0.97]">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#2ae9c9] text-[#022228]">
              <Plus size={20} />
            </span>
            <span className="text-[11px] font-semibold">Add lead</span>
          </button>
          <Link href="/social-listening" className="p23-m-card flex flex-col items-center gap-2 py-4 active:scale-[0.97]">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/10 text-[#2ae9c9]">
              <Radar size={20} />
            </span>
            <span className="text-[11px] font-semibold">Signals</span>
          </Link>
          <Link href="/smart-leads" className="p23-m-card flex flex-col items-center gap-2 py-4 active:scale-[0.97]">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/10 text-[#2ae9c9]">
              <Sparkles size={20} />
            </span>
            <span className="text-[11px] font-semibold">Smart leads</span>
          </Link>
        </section>

        {data?.hotLeads.items.length ? (
          <section aria-labelledby="hot-leads">
            <div className="mb-3 flex items-center justify-between">
              <h2 id="hot-leads" className="flex items-center gap-2 text-base font-bold">
                <Flame size={16} className="text-orange-300" /> Hot leads
              </h2>
            </div>
            <ul className="p23-m-card divide-y divide-white/5">
              {data.hotLeads.items.slice(0, 4).map((lead) => {
                const row = (
                  <div className="flex items-center gap-3 px-4 py-3.5">
                    <Avatar name={lead.company} size={40} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{lead.company}</p>
                      <p className="truncate text-xs text-white/55">{lead.intentLabel}</p>
                    </div>
                    <span className="rounded-full bg-[#2ae9c9]/12 px-2.5 py-1 text-[11px] font-bold text-[#2ae9c9]">
                      {lead.matchScore}%
                    </span>
                  </div>
                );
                return (
                  <li key={lead.id}>
                    {lead.leadId ? <Link href={`/crm/leads/${lead.leadId}`}>{row}</Link> : row}
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        <section aria-labelledby="recent-leads">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="recent-leads" className="flex items-center gap-2 text-base font-bold">
              <Users size={16} className="text-[#2ae9c9]" /> Recent leads
            </h2>
            <Link href="/crm/leads" className="flex items-center text-xs font-semibold text-[#2ae9c9]">
              View all <ChevronRight size={14} />
            </Link>
          </div>
          {recentLoading ? (
            <SkeletonList rows={3} />
          ) : recent?.leads.length ? (
            <ul className="p23-m-card divide-y divide-white/5">
              {recent.leads.map((lead) => {
                const stage = getStageMeta(lead.status);
                return (
                  <li key={lead.id}>
                    <Link href={`/crm/leads/${lead.id}`} className="flex items-center gap-3 px-4 py-3.5 active:bg-white/5">
                      <Avatar name={lead.name} src={lead.logo_url} size={40} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{lead.name}</p>
                        <p className="truncate text-xs text-white/55">{lead.company_name || lead.email || "—"}</p>
                      </div>
                      <span
                        className="shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold"
                        style={{ backgroundColor: `${stage.color}26`, color: stage.color }}
                      >
                        {stage.shortLabel}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="p23-m-card flex items-center justify-between p-4 text-sm text-white/60">
              No leads yet.
              <button type="button" onClick={() => setAddOpen(true)} className="flex items-center gap-1 font-semibold text-[#2ae9c9]">
                Add one <ArrowUpRight size={14} />
              </button>
            </div>
          )}
        </section>
      </div>

      <AddLeadSheet open={addOpen} onClose={() => setAddOpen(false)} />
    </>
  );
}
