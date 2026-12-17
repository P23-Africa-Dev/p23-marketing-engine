/* ─── Executive Dashboard Skeleton ────────────────────────── */
/* Mirrors CRMPageSkeleton's modular Bone/RectBone architecture, */
/* matched to the Executive Dashboard's dark-hero / light-canvas */
/* bento layout so loading never flashes bare flat rectangles.   */

function DarkBone({ className = "" }: { className?: string }) {
  return <div className={`rounded-full bg-white/15 animate-pulse ${className}`} />;
}

function LightBone({ className = "" }: { className?: string }) {
  return <div className={`rounded-full bg-gray-200 animate-pulse ${className}`} />;
}

function HeroBone({ className = "" }: { className?: string }) {
  return <div className={`rounded-full bg-[#022228]/15 animate-pulse ${className}`} />;
}

const BAR_HEIGHTS = [42, 68, 54, 88, 62, 76, 48];
const FUNNEL_COLORS = ["#2ae9c9", "#38bdf8", "#c084fc", "#b8f78e"];

/* Column 1: Greeting + Revenue Flow ------------------------- */
function GreetingSkeleton() {
  return (
    <div className="flex flex-col justify-center px-1 pt-2 pb-4 xl:min-h-[178px] xl:pt-4 xl:pb-6">
      <DarkBone className="h-3 w-36 bg-[#2ae9c9]/30 mb-3" />
      <DarkBone className="h-9 w-48" />
      <DarkBone className="h-4 w-56 mt-3 bg-white/12" />
    </div>
  );
}

function RevenueFlowCardSkeleton() {
  return (
    <div className="flex-1 rounded-[22px] border border-[#294f5d]/35 bg-[#09232d] p-5 flex flex-col justify-between shadow-[var(--exec-dark-card-shadow)] min-h-[420px]">
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-2">
            <DarkBone className="h-4.5 w-32" />
            <DarkBone className="h-3 w-40 bg-white/10" />
          </div>
          <DarkBone className="h-8 w-8 rounded-full bg-white/20 shrink-0" />
        </div>

        <div className="inline-flex w-fit items-center gap-1 rounded-full bg-white/[0.07] border border-white/10 p-1">
          {[1, 2, 3, 4].map((i) => (
            <DarkBone
              key={i}
              className={`h-5 w-9 ${i === 2 ? "bg-[#2ae9c9]/35" : "bg-white/10"}`}
            />
          ))}
        </div>
      </div>

      {/* Staggered rounded bar columns */}
      <div className="mt-8 flex-1 flex flex-col justify-end">
        <div className="flex items-end justify-between gap-2.5 h-[220px] px-1">
          {BAR_HEIGHTS.map((pct, idx) => (
            <div key={idx} className="flex-1 flex flex-col items-center justify-end gap-2.5 h-full">
              <div
                aria-hidden="true"
                className={`w-full rounded-t-xl rounded-b-md animate-pulse ${
                  idx === 3 ? "bg-[#2ae9c9]/35" : "bg-white/12"
                }`}
                style={{ height: `${pct}%` }}
              />
              <DarkBone className="h-2.5 w-7 bg-white/10" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* Column 2: Hero + Compact KPIs + Source Split Donut -------- */
function RevenueHeroCardSkeleton() {
  return (
    <div
      className="relative overflow-hidden rounded-[22px] p-6 flex flex-col justify-between min-h-[228px] shadow-[0_18px_38px_-10px_rgba(9,35,45,0.34),0_6px_16px_-4px_rgba(9,35,45,0.18),inset_0_1px_0_rgba(255,255,255,0.4)]"
      style={{
        background: "linear-gradient(135deg, #2ae9c9 0%, #6ef3b8 54%, #c4f88c 100%)",
      }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -bottom-10 h-44 w-44 rounded-[36px] rotate-12 bg-[#022228]/[0.07]"
      />
      <div className="relative z-10">
        <div className="flex items-center justify-between gap-2">
          <HeroBone className="h-3.5 w-28" />
          <HeroBone className="h-5 w-16" />
        </div>
        <div className="mt-4 flex items-baseline gap-2">
          <HeroBone className="h-10 w-44 bg-[#022228]/20" />
          <HeroBone className="h-4 w-10" />
        </div>
        <HeroBone className="mt-3 h-3 w-48" />
      </div>
      <div className="relative z-10 mt-6 flex flex-wrap items-center gap-2.5">
        <HeroBone className="h-9 w-32 bg-[#022228]/25" />
        <HeroBone className="h-9 w-28 bg-white/70" />
      </div>
    </div>
  );
}

function CompactKpiStackSkeleton() {
  return (
    <div className="flex flex-col gap-2.5">
      {[1, 2].map((i) => (
        <div
          key={i}
          className="rounded-[14px] border border-[#294f5d]/40 bg-[#09232d] px-5 py-3.5 flex items-center justify-between gap-4 shadow-[var(--exec-dark-card-shadow)]"
        >
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <DarkBone className="h-3 w-24 bg-white/12" />
            <DarkBone className="h-6 w-14" />
            <DarkBone className="h-2.5 w-28 bg-white/10" />
          </div>
          <DarkBone className="h-5 w-12 bg-[#b8f78e]/30 shrink-0" />
        </div>
      ))}
    </div>
  );
}

function SourceSplitDonutCardSkeleton() {
  return (
    <div className="@container flex-1 rounded-[22px] border border-[#294f5d]/35 bg-[#09232d] p-5 sm:p-6 flex flex-col justify-between shadow-[var(--exec-dark-card-shadow)] min-h-[280px]">
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-2">
          <DarkBone className="h-4.5 w-36" />
          <DarkBone className="h-3 w-40 bg-white/10" />
        </div>
        <DarkBone className="h-7 w-20 bg-white/10 shrink-0" />
      </div>

      <div className="mt-5 flex-1 grid grid-cols-1 @[400px]:grid-cols-[minmax(160px,42%)_1fr] items-center gap-5 @[480px]:gap-7">
        {/* Hollow donut ring matching CRMPageSkeleton */}
        <div className="relative mx-auto w-[clamp(150px,36cqi,200px)] aspect-square shrink-0 flex items-center justify-center">
          <div className="w-full h-full rounded-full border-[18px] border-white/12 animate-pulse" />
          <div className="absolute flex flex-col items-center gap-1.5">
            <DarkBone className="h-2.5 w-14 bg-white/12" />
            <DarkBone className="h-7 w-16" />
          </div>
        </div>

        {/* Legend progress rows */}
        <div className="flex flex-col gap-2.5 min-w-0">
          {[78, 52, 34].map((w, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-white/[0.06] bg-white/[0.04] px-3 py-2.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <DarkBone className="h-3 w-24" />
                <DarkBone className="h-3 w-9" />
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#2ae9c9]/30 animate-pulse"
                  style={{ width: `${w}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* Column 3: White Right Rail (Engines Deck + Hot Leads) ----- */
function ExecutiveRightRailSkeleton() {
  return (
    <aside className="h-full rounded-[22px] border border-[#09232d]/[0.08] bg-white p-5 flex flex-col gap-6 shadow-[var(--exec-light-card-shadow)]">
      {/* Stacked Business Engines Deck */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <LightBone className="h-4.5 w-32" />
            <LightBone className="h-3.5 w-5" />
          </div>
          <LightBone className="h-6.5 w-16" />
        </div>

        <div className="relative pt-1">
          <div
            className="rounded-[20px] px-4 pt-3.5 pb-9 opacity-45 animate-pulse"
            style={{ background: "linear-gradient(135deg, #f97316 0%, #fb7185 100%)" }}
          >
            <div className="flex items-center justify-between">
              <div className="h-3 w-28 rounded-full bg-white/60" />
              <div className="h-3 w-8 rounded-full bg-white/60" />
            </div>
          </div>
          <div
            className="-mt-6 rounded-[20px] px-4 pt-3.5 pb-9 opacity-55 animate-pulse"
            style={{ background: "linear-gradient(135deg, #2ae9c9 0%, #6ef3b8 55%, #b8f78e 100%)" }}
          >
            <div className="flex items-center justify-between">
              <div className="h-3 w-24 rounded-full bg-[#022228]/25" />
              <div className="h-3 w-8 rounded-full bg-[#022228]/25" />
            </div>
          </div>
          <div
            className="-mt-6 rounded-[20px] p-4 shadow-md animate-pulse"
            style={{ background: "linear-gradient(135deg, #8b5cf6 0%, #c974f4 55%, #6366f1 100%)", opacity: 0.75 }}
          >
            <div className="flex items-center justify-between">
              <div className="h-3.5 w-32 rounded-full bg-white/60" />
              <div className="h-3.5 w-9 rounded-full bg-white/60" />
            </div>
            <div className="mt-4 rounded-2xl bg-[#022228]/30 px-3.5 py-3 space-y-2">
              <div className="flex items-center justify-between">
                <div className="h-4.5 w-24 rounded-full bg-white/60" />
                <div className="h-3 w-16 rounded-full bg-[#2ae9c9]/60" />
              </div>
              <div className="h-2.5 w-4/5 rounded-full bg-white/40" />
            </div>
          </div>
        </div>
      </div>

      {/* Hot Leads */}
      <div className="flex flex-col flex-1">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <LightBone className="h-4.5 w-24" />
            <LightBone className="h-3.5 w-6" />
          </div>
          <LightBone className="h-3 w-14" />
        </div>

        <div className="flex items-center gap-2.5 mb-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <LightBone key={i} className="h-10 w-10 shrink-0" />
          ))}
        </div>

        <div className="space-y-2.5">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="flex items-center justify-between gap-3 rounded-2xl bg-[#f4f7f8] border border-[#09232d]/[0.06] px-3.5 py-2.5"
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <LightBone className="h-8 w-8 shrink-0" />
                <div className="space-y-1.5 flex-1">
                  <LightBone className="h-3 w-3/4" />
                  <LightBone className="h-2.5 w-1/2" />
                </div>
              </div>
              <div className="flex flex-col items-end gap-1 shrink-0">
                <LightBone className="h-3 w-8" />
                <LightBone className="h-2.5 w-10" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}

/* Row 2: Conversion Funnel + Recent Activity ---------------- */
function RecentActivityStripSkeleton() {
  return (
    <div className="grid grid-cols-1 xl:grid-cols-[1fr_1.45fr] gap-5 items-stretch">
      <div className="rounded-[22px] border border-[#294f5d]/35 bg-[#09232d] p-5 flex flex-col justify-between shadow-[var(--exec-dark-card-shadow)]">
        <div className="flex items-center justify-between gap-2 mb-4">
          <DarkBone className="h-4 w-36" />
          <DarkBone className="h-3 w-24 bg-white/10" />
        </div>
        <div className="grid grid-cols-2 gap-3 flex-1">
          {FUNNEL_COLORS.map((color, idx) => (
            <div
              key={color}
              className="rounded-2xl bg-white/[0.05] border border-white/[0.07] px-3.5 py-3 flex flex-col justify-between gap-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <DarkBone className="h-3 w-16" />
                <DarkBone className="h-3 w-8" />
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full opacity-50 animate-pulse"
                  style={{ width: `${82 - idx * 18}%`, backgroundColor: color }}
                />
              </div>
              <DarkBone className="h-2.5 w-14 bg-white/10" />
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-[22px] border border-[#294f5d]/35 bg-[#09232d] p-5 flex flex-col justify-between shadow-[var(--exec-dark-card-shadow)]">
        <div className="flex items-center justify-between gap-3 mb-3.5">
          <DarkBone className="h-4 w-32" />
          <DarkBone className="h-5 w-14 bg-white/10" />
        </div>
        <div className="space-y-2.5">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.04] border border-white/[0.05] px-4 py-3"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <DarkBone className="h-2.5 w-2.5 bg-[#2ae9c9]/45 shrink-0" />
                <DarkBone className="h-3 w-2/3" />
              </div>
              <DarkBone className="h-5 w-16 bg-white/10 shrink-0" />
              <DarkBone className="h-2.5 w-12 bg-white/10 shrink-0 hidden sm:block" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* Full Dashboard Skeleton ----------------------------------- */
export function ExecutiveDashboardSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading dashboard"
      data-testid="executive-dashboard-skeleton"
      className="flex flex-col gap-5"
    >
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(285px,0.78fr)_minmax(0,1.22fr)_minmax(345px,1fr)] gap-5 items-stretch">
        <div className="flex flex-col gap-5 min-w-0">
          <GreetingSkeleton />
          <RevenueFlowCardSkeleton />
        </div>
        <div className="flex flex-col gap-4 min-w-0">
          <RevenueHeroCardSkeleton />
          <CompactKpiStackSkeleton />
          <SourceSplitDonutCardSkeleton />
        </div>
        <div className="flex flex-col min-w-0">
          <ExecutiveRightRailSkeleton />
        </div>
      </div>
      <RecentActivityStripSkeleton />
    </div>
  );
}
