"use client";

import { useState } from "react";
import { InfoHint } from "./info-hint";
import type { ExecutiveDashboardData } from "@/lib/api/contracts/executive-dashboard";

type SourceSplitDonutCardProps = {
  leadSources: ExecutiveDashboardData["leadSources"];
};

export function SourceSplitDonutCard({ leadSources }: SourceSplitDonutCardProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const radius = 50;
  const circumference = 2 * Math.PI * radius;

  const segmentsWithOffsets = leadSources.segments.reduce<
    Array<{
      segment: (typeof leadSources.segments)[number];
      dashLength: number;
      offset: number;
    }>
  >((acc, seg) => {
    const prevOffset =
      acc.length > 0 ? acc[acc.length - 1].offset + acc[acc.length - 1].dashLength : 0;
    const dashLength = (seg.percentage / 100) * circumference;
    acc.push({ segment: seg, dashLength, offset: prevOffset });
    return acc;
  }, []);

  const activeSegment =
    hoveredId ? leadSources.segments.find((s) => s.id === hoveredId) ?? null : null;

  return (
    <div
      data-testid="card-lead-sources"
      className="@container flex-1 rounded-[22px] border border-[#294f5d]/35 bg-[#09232d] p-5 sm:p-6 flex flex-col justify-between shadow-[var(--exec-dark-card-shadow)] min-h-[280px]"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="inline-flex items-center gap-1.5 text-[16px] sm:text-[17px] font-semibold text-white leading-tight">
            Lead source split
            <InfoHint metric="leadSources" label="About lead source split" />
          </h2>
          <p className="text-[12px] text-white/55 mt-0.5">Acquisition channel share</p>
        </div>
        <span className="rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1 text-[12px] font-semibold text-white/85 shrink-0">
          {leadSources.monthLabel}
        </span>
      </div>

      <div className="mt-5 flex-1 grid grid-cols-1 @[400px]:grid-cols-[minmax(160px,42%)_1fr] items-center gap-5 @[480px]:gap-7">
        {/* Responsive Multi-Segment Donut scaled to card container */}
        <div className="relative mx-auto w-[clamp(160px,38cqi,228px)] aspect-square shrink-0">
          <svg viewBox="0 0 128 128" className="h-full w-full -rotate-90">
            <circle
              cx="64"
              cy="64"
              r={radius}
              fill="transparent"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="15"
            />
            {segmentsWithOffsets.map(({ segment, dashLength, offset }) => {
              const isDimmed = hoveredId !== null && hoveredId !== segment.id;
              return (
                <circle
                  key={segment.id}
                  cx="64"
                  cy="64"
                  r={radius}
                  fill="transparent"
                  stroke={segment.color}
                  strokeWidth={hoveredId === segment.id ? "17" : "15"}
                  strokeDasharray={`${Math.max(2, dashLength - 2.5)} ${circumference}`}
                  strokeDashoffset={-offset}
                  strokeLinecap="round"
                  onMouseEnter={() => setHoveredId(segment.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  className="cursor-pointer transition-all duration-200"
                  style={{ opacity: isDimmed ? 0.35 : 1 }}
                />
              );
            })}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-3">
            <span className="text-[clamp(10px,2.2cqi,12px)] font-medium text-white/60 truncate max-w-full">
              {activeSegment ? activeSegment.name : "Total Leads"}
            </span>
            <span className="mt-0.5 text-[clamp(22px,5cqi,30px)] font-bold text-white tabular-nums leading-none">
              {activeSegment
                ? `${activeSegment.percentage}%`
                : leadSources.totalLeadsFormatted}
            </span>
            {activeSegment && (
              <span className="mt-1 text-[11px] font-medium text-white/55 tabular-nums">
                {activeSegment.count.toLocaleString()} leads
              </span>
            )}
          </div>
        </div>

        {/* Full-bleed Channel Breakdown Rows */}
        <div className="flex flex-col justify-center gap-2.5 w-full min-w-0">
          {leadSources.segments.map((seg) => {
            const isActive = hoveredId === seg.id;
            return (
              <div
                key={seg.id}
                onMouseEnter={() => setHoveredId(seg.id)}
                onMouseLeave={() => setHoveredId(null)}
                className={`rounded-xl px-3 py-2 border transition-all cursor-default ${
                  isActive
                    ? "bg-white/[0.09] border-white/20"
                    : "bg-white/[0.035] border-white/[0.05] hover:bg-white/[0.06]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="h-3 w-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className="text-[clamp(12px,2.5cqi,14px)] font-medium text-white/85 truncate">
                      {seg.name}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2 shrink-0">
                    <span className="text-[11px] text-white/45 tabular-nums hidden @[460px]:inline">
                      {seg.count.toLocaleString()}
                    </span>
                    <span className="text-[clamp(13px,2.8cqi,15px)] font-bold text-white tabular-nums">
                      {seg.percentage}%
                    </span>
                  </div>
                </div>
                <div className="mt-1.5 h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.max(4, seg.percentage)}%`,
                      backgroundColor: seg.color,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

