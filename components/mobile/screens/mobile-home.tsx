"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronRight, Flame, Plus, Radar, Sparkles, TrendingDown, TrendingUp, Users } from "lucide-react";
import { useStoredUser } from "@/components/mobile/use-stored-user";
import { useExecutiveDashboard } from "@/hooks/use-executive-dashboard";
import { useLeads } from "@/hooks/use-crm";
import { getActiveCompanyContext } from "@/lib/company-context";
import { getStageMeta } from "@/lib/crm/stages";
import { resolveAvatarSrc } from "@/lib/avatar";
import type { DashboardTimeRange } from "@/lib/api/contracts/executive-dashboard";
import { Avatar, Spinner } from "@/components/mobile/states";
import { ScreenBackdrop } from "@/components/mobile/screen-backdrop";
import { AddLeadSheet } from "@/components/mobile/screens/add-lead-sheet";

const RANGES: Array<{ value: DashboardTimeRange; label: string }> = [
  { value: "7d", label: "7D" },
  { value: "30d", label: "30D" },
  { value: "90d", label: "90D" },
  { value: "1y", label: "1Y" },
];

function Delta({ value }: { value: number }) {
  const up = value >= 0;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span className={`mt-0.5 inline-flex items-center gap-1 text-[11px] ${up ? "text-[#75ADAF]" : "text-[#FD6046]"}`}>
      <Icon size={12} />
      {up ? "+" : ""}
      {value}%
    </span>
  );
}

function SectionTitle({ icon: Icon, title, href }: { icon: typeof Users; title: string; href?: string }) {
  return (
    <div className="mb-4 flex items-center justify-between">
      <div className="flex items-center gap-2">
        <Icon size={16} className="text-[#75ADAF]" />
        <h3 className="text-base font-bold text-white">{title}</h3>
      </div>
      {href ? (
        <Link href={href} className="flex items-center px-2 py-1 text-xs font-semibold text-white/50 hover:text-white">
          View all <ChevronRight size={14} />
        </Link>
      ) : null}
    </div>
  );
}

export function MobileHome() {
  const user = useStoredUser();
  const { apiCompanyId } = getActiveCompanyContext(user);
  const [range, setRange] = useState<DashboardTimeRange>("30d");
  const [addOpen, setAddOpen] = useState(false);
  const { data } = useExecutiveDashboard(range);
  const { data: recent, isLoading: recentLoading } = useLeads(
    { company_id: apiCompanyId ?? undefined, per_page: 5, page: 1 },
    "/admin",
  );

  const firstName = user?.name?.trim().split(/\s+/)[0] ?? "there";
  const roleLabel = user?.access_role ?? "Member";
  const kpis = data?.kpis;
  const tiles = kpis
    ? [
        { label: "Qualified Leads", value: kpis.qualifiedLeads.formatted, delta: kpis.qualifiedLeads.deltaPercent },
        { label: "Conversion Rate", value: kpis.conversionRate.formatted, delta: kpis.conversionRate.deltaPercent },
        { label: "Active Opps", value: kpis.activeOpps.formatted, delta: kpis.activeOpps.deltaPercent },
        { label: "Programmes", value: kpis.programmes.formatted, delta: kpis.programmes.deltaPercent },
      ]
    : [];

  return (
    <div className="relative flex flex-1 flex-col">
      <ScreenBackdrop />

      <div className="relative z-10 flex flex-1 flex-col px-5 pt-[calc(env(safe-area-inset-top,0px)+12px)]">
        {/* ─── Top Bar (Factory manager home) ─── */}
        <div className="mb-5 flex items-center justify-between py-2">
          <Link href="/more" className="flex items-center gap-2.5 text-left">
            <div className="relative h-11 w-11">
              <Avatar name={user?.name ?? "P23"} src={user?.avatar ? resolveAvatarSrc(user.avatar) : null} size={44} />
              <span className="absolute bottom-0.5 right-0.5 h-3 w-3 rounded-full border-2 border-[#0A1D25] bg-[#22C55E]" />
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-1.5">
                <span className="text-lg font-bold tracking-tight text-white">Hi, {firstName}</span>
                <span className="rounded-full border border-[#75ADAF]/40 bg-[#75ADAF]/20 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-[#75ADAF]">
                  {roleLabel}
                </span>
              </div>
              <span className="text-[10px] text-white/50">P23 Marketing Engine</span>
            </div>
          </Link>
        </div>

        <div className="flex flex-col gap-5">
          {/* Range switch (Factory segmented control) */}
          <div className="flex gap-2 rounded-xl bg-black/25 p-1" role="group" aria-label="Time range">
            {RANGES.map((r) => (
              <button
                key={r.value}
                type="button"
                onClick={() => setRange(r.value)}
                aria-pressed={range === r.value}
                className={`flex-1 rounded-lg py-2 text-xs font-bold transition-colors ${
                  range === r.value ? "bg-[#75ADAF] text-[#0A1D25]" : "text-white/60"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          {/* Revenue */}
          <div className="p23-m-card p-5">
            <p className="p23-m-label">Total Revenue</p>
            {kpis ? (
              <>
                <p className="mt-2 text-[28px] font-extrabold leading-none text-white">{kpis.totalRevenue.formatted}</p>
                <div className="mt-2 flex items-center gap-2">
                  <Delta value={kpis.totalRevenue.deltaPercent} />
                  <span className="text-[10px] text-white/40">{kpis.totalRevenue.subtext}</span>
                </div>
              </>
            ) : (
              <Spinner className="py-6" />
            )}
          </div>

          {/* KPI tiles */}
          <div className="grid grid-cols-2 gap-2.5">
            {tiles.map((tile) => (
              <div key={tile.label} className="rounded-2xl border border-white/10 bg-white/5 p-3.5">
                <p className="text-[10px] uppercase tracking-wider text-white/50">{tile.label}</p>
                <p className="mt-1 text-xl font-extrabold text-white">{tile.value}</p>
                <Delta value={tile.delta} />
              </div>
            ))}
          </div>

          {/* Actions */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-[#FD6046] text-xs font-bold text-white transition-transform active:scale-95"
            >
              <Plus size={15} /> Add Lead
            </button>
            <Link
              href="/social-listening"
              className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-[#75ADAF] text-xs font-extrabold text-[#0A1D25] transition-transform active:scale-95"
            >
              <Radar size={15} /> View Signals
            </Link>
          </div>

          {/* Hot leads */}
          {data?.hotLeads.items.length ? (
            <div className="p23-m-card p-5">
              <SectionTitle icon={Flame} title="Hot Leads" />
              <div className="flex flex-col">
                {data.hotLeads.items.slice(0, 4).map((lead) => {
                  const row = (
                    <>
                      <Avatar name={lead.company} size={38} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-white">{lead.company}</p>
                        <p className="truncate text-xs text-white/50">{lead.intentLabel}</p>
                      </div>
                      <span className="text-xs font-bold text-[#44AFCD]">{lead.matchScore}%</span>
                    </>
                  );
                  return lead.leadId ? (
                    <Link
                      key={lead.id}
                      href={`/crm/leads/${lead.leadId}`}
                      className="flex w-full items-center gap-3 rounded-lg border-b border-white/5 px-2 py-2.5 text-left transition-colors last:border-none hover:bg-white/5"
                    >
                      {row}
                    </Link>
                  ) : (
                    <div key={lead.id} className="flex w-full items-center gap-3 border-b border-white/5 px-2 py-2.5 last:border-none">
                      {row}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Recent leads */}
          <div className="p23-m-card p-5">
            <SectionTitle icon={Users} title="Recent Leads" href="/crm/leads" />
            {recentLoading ? (
              <Spinner className="py-6" />
            ) : recent?.leads.length ? (
              <div className="flex flex-col">
                {recent.leads.map((lead) => {
                  const stage = getStageMeta(lead.status);
                  return (
                    <Link
                      key={lead.id}
                      href={`/crm/leads/${lead.id}`}
                      className="flex w-full items-center gap-3 rounded-lg border-b border-white/5 px-2 py-2.5 text-left transition-colors last:border-none hover:bg-white/5"
                    >
                      <Avatar name={lead.name} src={lead.logo_url} size={38} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-white">{lead.name}</p>
                        <p className="truncate text-xs text-white/50">{lead.company_name || lead.email || "—"}</p>
                      </div>
                      <span
                        className="shrink-0 rounded-[20px] px-2.5 py-1 text-[11px] font-semibold"
                        style={{ backgroundColor: `${stage.color}22`, color: stage.color }}
                      >
                        {stage.shortLabel}
                      </span>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl bg-white/5 p-4 text-center">
                <p className="text-xs text-white/50">No leads yet.</p>
              </div>
            )}
          </div>

          <Link
            href="/smart-leads"
            className="flex items-center rounded-xl bg-white/5 p-3 transition-colors hover:bg-white/10"
          >
            <span className="mr-3 flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full border border-[#44AFCD]/20 bg-[#1B3A4B] text-[#44AFCD]">
              <Sparkles size={17} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-white">Smart Leads</span>
              <span className="block truncate text-xs text-white/50">Review generated leads waiting for approval</span>
            </span>
            <ChevronRight size={16} className="shrink-0 text-white/30" />
          </Link>
        </div>
      </div>

      <AddLeadSheet open={addOpen} onClose={() => setAddOpen(false)} />
    </div>
  );
}
