"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { InfoHint } from "./info-hint";
import type {
  ExecutiveDashboardData,
  RealtimeActivityItem,
} from "@/lib/api/contracts/executive-dashboard";

type RecentActivityStripProps = {
  activity: ExecutiveDashboardData["realtimeActivity"];
  funnel: ExecutiveDashboardData["conversionFunnel"];
  range?: ExecutiveDashboardData["range"];
};

function CategoryPill({ category }: { category: RealtimeActivityItem["category"] }) {
  const styles: Record<RealtimeActivityItem["category"], string> = {
    Opportunity: "bg-[#c974f4]/20 text-[#e0aaff] border-[#c974f4]/30",
    Deal: "bg-[#b8f78e] text-[#022228] border-[#b8f78e]",
    Lead: "bg-[#2ae9c9]/20 text-[#2ae9c9] border-[#2ae9c9]/30",
    Programme: "bg-amber-400/20 text-amber-200 border-amber-400/30",
  };
  return (
    <span
      className={`inline-flex w-fit items-center justify-self-start rounded-full border px-2.5 py-0.5 text-[10px] font-bold shrink-0 ${styles[category]}`}
    >
      {category}
    </span>
  );
}

const ROW_CLASS =
  "grid grid-cols-1 sm:grid-cols-[1.6fr_auto_1fr_auto] items-center gap-2 sm:gap-4 rounded-2xl bg-white/[0.04] border border-white/[0.05] px-4 py-2.5 hover:bg-white/[0.07] transition-colors";

/** An activity line; it opens the lead or customer when there is one. */
export function ActivityRow({ href, children }: { href?: string | null; children: React.ReactNode }) {
  return href ? (
    <Link href={href} className={ROW_CLASS}>
      {children}
    </Link>
  ) : (
    <div className={ROW_CLASS}>{children}</div>
  );
}

export { CategoryPill };

export function RecentActivityStrip({ activity, funnel, range }: RecentActivityStripProps) {
  return (
    <div className="grid grid-cols-1 xl:grid-cols-[1fr_1.45fr] gap-5 items-stretch">
      {/* Conversion Funnel Card */}
      <div
        data-testid="card-conversion-funnel"
        className="rounded-[22px] border border-[#294f5d]/35 bg-[#09232d] p-5 flex flex-col justify-between shadow-[var(--exec-dark-card-shadow)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-white">
            Conversion Funnel
            <InfoHint metric="funnel" label="About the conversion funnel" />
          </h2>
          <span className="text-[11px] text-white/55">Stage progression</span>
        </div>
        <div className="grid grid-cols-2 gap-3 flex-1">
          {funnel.stages.map((st) => (
            <div
              key={st.id}
              className="rounded-2xl bg-white/[0.05] border border-white/[0.07] px-3.5 py-3 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-white/75 font-medium">{st.stage}</span>
                <span className="font-bold text-white tabular-nums">{st.percentage}%</span>
              </div>
              <div className="mt-2.5 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.max(8, st.percentage)}%`,
                    backgroundColor: st.color,
                  }}
                />
              </div>
              <p className="mt-2 text-[11px] text-white/55 tabular-nums">
                {st.count.toLocaleString()} leads
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Recent Activity Card */}
      <div
        data-testid="card-realtime-activity"
        className="rounded-[22px] border border-[#294f5d]/35 bg-[#09232d] p-5 flex flex-col justify-between shadow-[var(--exec-dark-card-shadow)]"
      >
        <div className="flex items-center justify-between gap-3 mb-3.5">
          <div className="flex items-center gap-2.5">
            <h2 className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-white">
              Recent activity
              <InfoHint metric="activity" label="About recent activity" />
            </h2>
            <span className="text-[11px] font-semibold text-white/45 tabular-nums">
              {activity.items.length}
            </span>
            {activity.isLive && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#2ae9c9]/15 px-2.5 py-0.5 text-[10px] font-bold text-[#2ae9c9]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#2ae9c9] animate-pulse" />
                Live
              </span>
            )}
          </div>
          <Link
            href={range ? `/dashboard/activity?range=${range}` : "/dashboard/activity"}
            data-testid="recent-activity-see-all"
            className="inline-flex items-center gap-1 text-[12px] font-semibold text-white/70 hover:text-[#2ae9c9] transition-colors"
          >
            See All
            <ChevronRight size={14} />
          </Link>
        </div>

        <div className="space-y-2">
          {activity.items.length === 0 && (
            <p className="rounded-2xl bg-white/[0.04] border border-white/[0.05] px-4 py-3 text-[12px] text-white/55">
              Nothing happened in this period yet.
            </p>
          )}
          {activity.items.map((item) => (
            <ActivityRow key={item.id} href={item.href}>
              <span className="text-[13px] font-semibold text-white truncate">
                {item.title}
              </span>
              <CategoryPill category={item.category} />
              <span className="text-[12px] text-white/60 truncate">
                by {item.actor.replace(/^by\s+/i, "")}
              </span>
              <span className="text-[11px] text-white/45 sm:text-right tabular-nums">
                {item.relativeTime}
              </span>
            </ActivityRow>
          ))}
        </div>
      </div>
    </div>
  );
}

