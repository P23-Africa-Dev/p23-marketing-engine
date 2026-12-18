function Line({ width }: { width: string }) {
  return <div className={`h-3 rounded-full bg-current opacity-10 ${width}`} />;
}

export function ChartSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex h-[305px] items-end justify-around gap-3 border-b border-current/10 px-3 motion-safe:animate-pulse"
    >
      {[44, 75, 56, 88, 64, 36].map((height) => (
        <div
          key={height}
          style={{ height: height + "%" }}
          className="w-full max-w-12 rounded-t-lg bg-current opacity-10"
        />
      ))}
    </div>
  );
}

function Rows({ count }: { count: number }) {
  return Array.from({ length: count }, (_, index) => (
    <div key={index} className="flex items-center gap-4 border-t border-slate-100 py-4">
      <div className="size-8 rounded-lg bg-slate-100" />
      <Line width={index % 2 ? "w-1/3" : "w-2/5"} />
      <div className="flex-1" />
      <Line width="w-1/6" />
    </div>
  ));
}

export function AnalyticsSkeleton({ platform = false }: { platform?: boolean }) {
  const card = "rounded-[22px] border border-slate-100 bg-white p-5 shadow-sm";
  return (
    <div
      role="status"
      aria-label="Loading analytics"
      data-testid="analytics-loading"
      className="space-y-5 text-[#09232d] motion-safe:animate-pulse"
    >
      <div
        aria-hidden="true"
        className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(300px,0.84fr)_minmax(0,1.22fr)_minmax(345px,0.98fr)]"
      >
        <div className="space-y-5">
          <div className="flex flex-col justify-center gap-4 text-white xl:min-h-[184px]">
            <Line width="w-1/3" />
            <div className="h-8 w-4/5 rounded-lg bg-white/20" />
            <Line width="w-2/3" />
          </div>
          <div className={card}>
            <Line width="w-1/2" />
            <ChartSkeleton />
          </div>
        </div>
        <div className="space-y-4">
          <div
            className={`flex flex-col justify-between rounded-[22px] bg-[#b3f2da] p-6 ${platform ? "min-h-[212px]" : "min-h-[228px]"}`}
          >
            <Line width="w-2/5" />
            <div className="h-12 w-1/2 rounded-xl bg-black/10" />
            <Line width="w-3/4" />
          </div>
          {[1, 2].map((i) => (
            <div
              key={i}
              className="flex h-20 items-center justify-between rounded-[20px] bg-[#09232d] px-6 text-white"
            >
              <Line width="w-1/3" />
              <Line width="w-1/5" />
            </div>
          ))}
          <div className={card}>
            <Line width="w-1/3" />
            <div className="mx-auto mt-5 size-36 rounded-full border-[24px] border-slate-100" />
          </div>
        </div>
        <div className={card}>
          <Line width="w-2/3" />
          <div className="my-6 space-y-2">
            {["w-full", "w-4/5", "w-3/5", "w-2/5"].map((w) => (
              <div key={w} className={`mx-auto h-10 rounded-xl bg-teal-50 ${w}`} />
            ))}
          </div>
          <Rows count={platform ? 4 : 5} />
        </div>
      </div>
      <div aria-hidden="true" className={card}>
        <Rows count={4} />
      </div>
    </div>
  );
}

export function AnalyticsPageSkeleton() {
  return (
    <div className="exec-dashboard-canvas relative min-h-screen px-4 pt-5 sm:px-6 lg:px-10">
      <div className="exec-dashboard-hero-band absolute inset-x-0 top-0 h-[258px]" />
      <div className="relative mx-auto max-w-[1360px] space-y-5">
        <div aria-hidden="true" className="flex justify-between motion-safe:animate-pulse">
          <div className="h-10 w-2/5 rounded-full bg-white/10" />
          <div className="h-10 w-1/4 rounded-full bg-white/10" />
        </div>
        <AnalyticsSkeleton />
      </div>
    </div>
  );
}
