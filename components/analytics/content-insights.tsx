"use client";

import type { ContentInsights, InsightRow } from "@/lib/api/contracts/social-platform-analytics";

function Rows({ title, rows, testId }: { title: string; rows: InsightRow[]; testId: string }) {
  return (
    <div data-testid={testId}>
      <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#09232d]/50">{title}</p>
      <ul className="mt-2 flex flex-col gap-1.5">
        {rows.map((r) => (
          <li key={r.label} className="grid grid-cols-[96px_1fr_auto] items-center gap-2 text-[11.5px]">
            <span className="truncate text-[#09232d]/75">{r.label}</span>
            <span className="h-1.5 rounded-full bg-[#09232d]/[0.07]" aria-hidden>
              <span className="block h-full rounded-full bg-[#2ae9c9]" style={{ width: `${r.share}%` }} />
            </span>
            <span className="tabular-nums font-semibold text-[#09232d]" title={`${r.posts} ${r.posts === 1 ? "post" : "posts"}`}>
              {r.avgFormatted}
              <span className="ml-1 font-normal text-[#09232d]/40">({r.posts})</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Best format, day and time to post, for any platform. Averages only; nothing predicted. */
export function ContentInsightsPanel({ insights, platformName }: { insights: ContentInsights; platformName: string }) {
  return (
    <div className="rounded-[16px] border border-[#09232d]/[0.08] bg-[#f4fbfa] p-4 text-[#09232d]" data-testid="content-insights" data-ready={insights.ready}>
      <p className="text-[13px] font-bold">What works on {platformName}</p>
      {!insights.ready ? (
        <p className="mt-1 text-[11.5px] text-[#09232d]/60" data-testid="insights-not-ready">
          {insights.message}
        </p>
      ) : (
        <>
          {insights.best && (
            <p className="mt-1 text-[12px] font-semibold text-[#0f9f8a]" data-testid="insights-best">
              {insights.best}
            </p>
          )}
          <div className="mt-3 grid gap-5 md:grid-cols-3">
            <Rows title="By format" rows={insights.byFormat} testId="insights-format" />
            <Rows title="By day" rows={insights.byWeekday} testId="insights-weekday" />
            <Rows title="By time (UTC)" rows={insights.byTime} testId="insights-time" />
          </div>
          <p className="mt-3 text-[10.5px] text-[#09232d]/50">{insights.basis} Figures are average engagements per post (number of posts).</p>
        </>
      )}
    </div>
  );
}
