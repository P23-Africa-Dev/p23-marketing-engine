"use client";

import { useState } from "react";
import Link from "next/link";
import { Briefcase, ChevronRight, GraduationCap, Plus, Users } from "lucide-react";
import { InfoHint } from "./info-hint";
import type {
  BusinessEngineItem,
  ExecutiveDashboardData,
} from "@/lib/api/contracts/executive-dashboard";

type ExecutiveRightRailProps = {
  engines: ExecutiveDashboardData["businessEngines"];
  hotLeads: ExecutiveDashboardData["hotLeads"];
};

const ENGINE_CARD_GRADIENTS: Record<BusinessEngineItem["iconType"], string> = {
  b2b: "linear-gradient(135deg, #f97316 0%, #fb7185 100%)",
  membership: "linear-gradient(135deg, #2ae9c9 0%, #6ef3b8 55%, #b8f78e 100%)",
  programmes: "linear-gradient(135deg, #8b5cf6 0%, #c974f4 55%, #6366f1 100%)",
};

function EngineIcon({ type }: { type: BusinessEngineItem["iconType"] }) {
  if (type === "b2b") return <Briefcase size={14} />;
  if (type === "membership") return <Users size={14} />;
  return <GraduationCap size={14} />;
}

export function ExecutiveRightRail({ engines, hotLeads }: ExecutiveRightRailProps) {
  const [selectedIdx, setSelectedIdx] = useState<number>(
    Math.max(0, engines.items.length - 1),
  );

  // Order cards so the selected card is always at the front (bottom of stack)
  const orderedEngines = engines.items
    .map((item, idx) => ({ item, originalIdx: idx }))
    .sort((a, b) => {
      if (a.originalIdx === selectedIdx) return 1;
      if (b.originalIdx === selectedIdx) return -1;
      return a.originalIdx - b.originalIdx;
    });

  return (
    <aside className="h-full xl:absolute xl:inset-0 rounded-[22px] border border-[#09232d]/[0.08] bg-white p-5 flex flex-col gap-6 text-[#09232d] shadow-[var(--exec-light-card-shadow)]">
      {/* Top: Stacked 3 Business Engines Deck (mirrors wireframe 3 overlapping cards) */}
      <div data-testid="card-business-engines">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-baseline gap-1.5">
            <h2 className="text-[15px] font-bold text-[#09232d]">Business Engines</h2>
            <span className="text-[11px] font-bold text-[#09232d]/45 tabular-nums">
              {engines.totalCount}
            </span>
            <InfoHint metric="engines" label="About business engines" className="self-center text-[#09232d]" />
          </div>
          <Link
            href={
              engines.items[selectedIdx]?.slug
                ? `/customers?engine=${encodeURIComponent(engines.items[selectedIdx].slug as string)}`
                : "/customers"
            }
            data-testid="business-engines-view"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#09232d] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#133b49] transition-colors"
          >
            <span>View</span>
            <Plus size={12} />
          </Link>
        </div>

        {/* Interactive Stacked Card Deck */}
        <div className="relative pt-1">
          {orderedEngines.map(({ item, originalIdx }, stackPos) => {
            const isFront = stackPos === orderedEngines.length - 1;
            const isLightGradient = item.iconType === "membership";
            const textTone = isLightGradient ? "text-[#022228]" : "text-white";

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedIdx(originalIdx)}
                className={`relative block w-full text-left rounded-[20px] transition-all duration-200 cursor-pointer ${
                  isFront ? "p-4" : "px-4 pt-3.5 pb-9"
                } ${stackPos > 0 ? "-mt-6" : ""} ${
                  isFront
                    ? "shadow-[0_14px_28px_-8px_rgba(9,35,45,0.28),0_4px_10px_-2px_rgba(9,35,45,0.14),inset_0_1px_0_rgba(255,255,255,0.35)] ring-1 ring-black/5"
                    : "shadow-[0_8px_18px_-6px_rgba(9,35,45,0.2),inset_0_1px_0_rgba(255,255,255,0.25)] opacity-95 hover:-translate-y-1"
                }`}
                style={{
                  background: ENGINE_CARD_GRADIENTS[item.iconType],
                  zIndex: stackPos + 1,
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className={`inline-flex items-center gap-1.5 font-bold text-[13px] ${textTone}`}>
                    <EngineIcon type={item.iconType} />
                    <span className="truncate">{item.name}</span>
                  </div>
                  <span className={`text-[13px] font-extrabold tabular-nums ${textTone}`}>
                    {item.percentage}%
                  </span>
                </div>

                {isFront && (
                  <div className="mt-4 rounded-2xl bg-[#022228]/35 backdrop-blur-md px-3.5 py-3 text-white border border-white/15">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[18px] font-bold tabular-nums">
                        £{item.revenueContributionGbp.toLocaleString()}
                      </span>
                      <span className="text-[11px] font-semibold text-[#2ae9c9]">
                        {item.activeDeals} active deals
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-white/80 line-clamp-1">
                      {item.description}
                    </p>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom: Hot Leads (mirrors wireframe 5-circle row + stacked cards) */}
      <div data-testid="card-hot-leads" className="flex flex-col flex-1 min-h-0">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-baseline gap-1.5">
            <h2 className="text-[15px] font-bold text-[#09232d]">Hot Leads</h2>
            <span className="text-[11px] font-bold text-[#09232d]/45 tabular-nums">
              {hotLeads.totalCount}
            </span>
            <InfoHint metric="hotLeads" label="About hot leads" className="self-center text-[#09232d]" />
          </div>
          <Link
            href="/crm/automation"
            data-testid="hot-leads-manage"
            className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#09232d]/65 hover:text-[#0f766e] transition-colors"
          >
            Manage
            <ChevronRight size={13} />
          </Link>
        </div>

        {/* Circular Avatar Strip (5 circles matching wireframe) */}
        <div className="flex items-center gap-2.5 mb-4 overflow-x-auto pb-1">
          {hotLeads.items.slice(0, 5).map((lead) => (
            <Link
              key={lead.id}
              href={lead.leadId ? `/crm/leads?leadId=${lead.leadId}` : "/crm"}
              title={`${lead.company} (${lead.matchScore}% match)`}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ring-2 ring-white shadow-sm hover:scale-105 transition-transform"
              style={{ backgroundColor: lead.avatarBg, color: lead.avatarText }}
            >
              {lead.initials}
            </Link>
          ))}
        </div>

        {/* Vertical Lead Rows */}
        {/* Scrolls inside the card; never grows the page. */}
        <div
          data-testid="hot-leads-scroll"
          className="space-y-2.5 overflow-y-auto overscroll-contain pr-1 -mr-1 min-h-0 flex-1 max-h-[360px] xl:max-h-none [scrollbar-width:thin]"
        >
          {hotLeads.items.length === 0 && (
            <p className="rounded-2xl bg-[#f4f7f8] px-3.5 py-5 text-center text-[12px] text-[#64748b]">
              No hot leads right now.
            </p>
          )}
          {hotLeads.items.map((lead) => (
            <Link
              key={lead.id}
              href={lead.leadId ? `/crm/leads?leadId=${lead.leadId}` : "/crm"}
              className="flex items-center justify-between gap-3 rounded-2xl bg-[#f4f7f8] border border-[#09232d]/[0.08] px-3.5 py-2.5 hover:bg-[#e8f1f3] hover:border-[#0d9488]/40 transition-all"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[10px] font-bold shadow-xs"
                  style={{ backgroundColor: lead.avatarBg, color: lead.avatarText }}
                >
                  {lead.initials}
                </span>
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold text-[#09232d] truncate">
                    {lead.company}
                  </p>
                  <p className="text-[10px] text-[#475569] truncate">
                    {lead.intentLabel}
                  </p>
                </div>
              </div>

              <div className="text-right shrink-0">
                <p className="text-[12px] font-bold text-[#0f766e] tabular-nums">
                  {lead.matchScore}%
                </p>
                <span className="text-[10px] text-[#64748b]">{lead.temperature}</span>
              </div>
            </Link>
          ))}
        </div>

        {hotLeads.totalCount > 0 && (
          <Link
            href="/dashboard/hot-leads"
            data-testid="hot-leads-see-all"
            className="mt-3 shrink-0 inline-flex items-center justify-center gap-1 rounded-full border border-[#09232d]/10 bg-[#f4f7f8] py-2 text-[11px] font-bold text-[#09232d] hover:bg-[#e8f1f3] transition-colors"
          >
            See all {hotLeads.totalCount.toLocaleString()} hot leads
            <ChevronRight size={13} />
          </Link>
        )}
      </div>
    </aside>
  );
}

