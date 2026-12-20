"use client";

import Link from "next/link";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { useCurrentUser } from "@/hooks/use-current-user";
import { useRecentAnomalies } from "@/hooks/use-insights";
import { isFeatureEnabled } from "@/lib/config/feature-flags";

/**
 * "What changed": the last week's unusual days (insights:detect-anomalies),
 * for admins and supervisors. Hidden when nothing moved out of its normal range.
 */
export function WhatChangedCard() {
  const { isAdminOrOwner } = useCurrentUser();
  const enabled = isAdminOrOwner && isFeatureEnabled("insights");
  const { data } = useRecentAnomalies(enabled);
  const items = data?.items ?? [];
  if (!enabled || items.length === 0) return null;

  return (
    <section
      data-testid="what-changed-card"
      className="rounded-[22px] border border-[#294f5d]/35 bg-[#09232d] p-5 sm:p-6 text-white shadow-[var(--exec-dark-card-shadow)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[16px] sm:text-[17px] font-semibold leading-tight">What changed</h2>
          <p className="mt-0.5 text-[12px] text-white/55">Days in the last week when visits or leads moved well outside their normal range.</p>
        </div>
        <Link
          href="/insights"
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1 text-[12px] font-semibold text-white/85 hover:border-[#2ae9c9]/50"
        >
          Open Insights <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>
      <ul className="mt-4 grid gap-2.5 md:grid-cols-2">
        {items.slice(0, 4).map((a) => (
          <li key={a.id} className="flex items-start gap-3 rounded-[14px] border border-white/10 bg-white/[0.05] px-3.5 py-3">
            {a.direction === "up" ? (
              <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-[#2ae9c9]" aria-label="Up" />
            ) : (
              <ArrowDownRight className="mt-0.5 h-4 w-4 shrink-0 text-[#f87171]" aria-label="Down" />
            )}
            <span className="text-[12.5px] leading-snug text-white/85">{a.summary}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
