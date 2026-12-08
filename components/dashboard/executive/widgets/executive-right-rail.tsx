"use client";

import { useState } from "react";
import Link from "next/link";
import { Briefcase, ChevronRight, GraduationCap, Plus, Users } from "lucide-react";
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
    <aside className="rounded-[28px] border border-[#477893]/30 bg-[#022228]/85 backdrop-blur-md p-5 flex flex-col gap-6 shadow-[var(--se-raised-shadow)]">
      {/* Top: Stacked 3 Business Engines Deck (mirrors "My cards 3") */}
      <div data-testid="card-business-engines">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-baseline gap-1.5">
            <h2 className="text-[15px] font-semibold text-white">Business Engines</h2>
            <span className="text-[11px] font-bold text-white/45 tabular-nums">
              {engines.totalCount}
            </span>
          </div>
          <Link
            href="/campaigns"
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[11px] font-bold text-[#022228] hover:bg-[#2ae9c9] transition-colors"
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
                className={`relative block w-full text-left rounded-[22px] transition-all duration-200 cursor-pointer ${
                  isFront ? "p-4" : "px-4 pt-3.5 pb-9"
                } ${stackPos > 0 ? "-mt-6" : ""} ${
                  isFront
                    ? "shadow-[0_-8px_22px_-4px_rgba(0,0,0,0.48),0_18px_36px_-8px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.3)] ring-1 ring-white/25"
                    : "shadow-[0_-6px_16px_-4px_rgba(0,0,0,0.42),0_10px_22px_-6px_rgba(0,0,0,0.58),inset_0_1px_0_rgba(255,255,255,0.25)] opacity-95 hover:-translate-y-1"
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
                        ${item.revenueContributionUsd.toLocaleString()}
                      </span>
                      <span className="text-[11px] font-semibold text-[#2ae9c9]">
                        {item.activeDeals} active deals
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-white/75 line-clamp-1">
                      {item.description}
                    </p>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom: Hot Leads (mirrors "Subscriptions 5" icon strip + list) */}
      <div data-testid="card-hot-leads" className="flex flex-col">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-baseline gap-1.5">
            <h2 className="text-[15px] font-semibold text-white">Hot Leads</h2>
            <span className="text-[11px] font-bold text-white/45 tabular-nums">
              {hotLeads.totalCount}
            </span>
          </div>
          <Link
            href="/crm"
            className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-white/65 hover:text-[#2ae9c9] transition-colors"
          >
            Manage
            <ChevronRight size={13} />
          </Link>
        </div>

        {/* Circular Avatar Strip */}
        <div className="flex items-center gap-2 mb-3.5 overflow-x-auto pb-1">
          {hotLeads.items.slice(0, 5).map((lead) => (
            <Link
              key={lead.id}
              href={lead.leadId ? `/crm/leads?leadId=${lead.leadId}` : "/crm"}
              title={`${lead.company} (${lead.matchScore}% match)`}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ring-2 ring-[#022228] hover:scale-105 transition-transform"
              style={{ backgroundColor: lead.avatarBg, color: lead.avatarText }}
            >
              {lead.initials}
            </Link>
          ))}
        </div>

        {/* Vertical Lead Rows */}
        <div className="space-y-2 overflow-y-auto pr-0.5">
          {hotLeads.items.map((lead) => (
            <Link
              key={lead.id}
              href={lead.leadId ? `/crm/leads?leadId=${lead.leadId}` : "/crm"}
              className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.04] border border-white/[0.06] px-3.5 py-2.5 hover:bg-white/[0.09] hover:border-[#2ae9c9]/35 transition-all"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[10px] font-bold"
                  style={{ backgroundColor: lead.avatarBg, color: lead.avatarText }}
                >
                  {lead.initials}
                </span>
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold text-white truncate">
                    {lead.company}
                  </p>
                  <p className="text-[10px] text-white/50 truncate">
                    {lead.intentLabel}
                  </p>
                </div>
              </div>

              <div className="text-right shrink-0">
                <p className="text-[12px] font-bold text-[#2ae9c9] tabular-nums">
                  {lead.matchScore}%
                </p>
                <span className="text-[10px] text-white/55">{lead.temperature}</span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </aside>
  );
}

