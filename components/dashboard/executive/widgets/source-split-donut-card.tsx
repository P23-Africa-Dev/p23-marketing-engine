"use client";

import type { ExecutiveDashboardData } from "@/lib/api/contracts/executive-dashboard";

type SourceSplitDonutCardProps = {
  leadSources: ExecutiveDashboardData["leadSources"];
};

export function SourceSplitDonutCard({ leadSources }: SourceSplitDonutCardProps) {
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

  return (
    <div
      data-testid="card-lead-sources"
      className="rounded-[26px] border border-[#477893]/30 bg-[#022228]/80 backdrop-blur-md p-5 flex flex-col justify-between shadow-[0_10px_28px_-6px_rgba(0,0,0,0.45)]"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold text-white">Lead source split</h2>
          <p className="text-[11px] text-white/55 mt-0.5">Acquisition channel share</p>
        </div>
        <span className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-[11px] font-semibold text-white/80">
          {leadSources.monthLabel}
        </span>
      </div>

      <div className="mt-4 flex flex-col sm:flex-row items-center gap-5 flex-1">
        {/* Thick Multi-Segment Donut */}
        <div className="relative h-36 w-36 shrink-0">
          <svg viewBox="0 0 128 128" className="h-full w-full -rotate-90">
            <circle
              cx="64"
              cy="64"
              r={radius}
              fill="transparent"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="15"
            />
            {segmentsWithOffsets.map(({ segment, dashLength, offset }) => (
              <circle
                key={segment.id}
                cx="64"
                cy="64"
                r={radius}
                fill="transparent"
                stroke={segment.color}
                strokeWidth="15"
                strokeDasharray={`${Math.max(2, dashLength - 2.5)} ${circumference}`}
                strokeDashoffset={-offset}
                strokeLinecap="round"
              />
            ))}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-[10px] font-medium text-white/55">Total</span>
            <span className="text-[20px] font-bold text-white tabular-nums leading-tight">
              {leadSources.totalLeadsFormatted}
            </span>
          </div>
        </div>

        {/* 2-Column Legend with Colored Vertical Ticks */}
        <div className="grid grid-cols-2 gap-x-4 gap-y-3 w-full">
          {leadSources.segments.map((seg) => (
            <div key={seg.id} className="min-w-0">
              <p className="text-[11px] text-white/60 truncate">{seg.name}</p>
              <div className="mt-0.5 flex items-center gap-1.5">
                <span
                  className="h-3.5 w-1 rounded-full shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="text-[14px] font-bold text-white tabular-nums">
                  {seg.percentage}%
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

