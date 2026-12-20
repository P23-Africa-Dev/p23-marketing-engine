"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Flame, TrendingDown, TrendingUp } from "lucide-react";
import { ErrorState } from "@/components/ui/error-state";
import { InfoHint } from "@/components/dashboard/executive/widgets/info-hint";
import { LoadingRows, PageHeader, Panel, Segmented, StatCard } from "@/components/marketing-ops/ops-ui";
import { useInsights } from "@/hooks/use-insights";
import type { Anomaly, InsightsRange, InsightsReport } from "@/lib/api/insights";
import type { MetricDefinition } from "@/lib/api/campaigns";
import { formatCompactNumber, formatDate, formatGbp } from "@/lib/format";

const RANGES: ReadonlyArray<{ value: InsightsRange; label: string }> = [
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
  { value: "1y", label: "12 months" },
];

const pct = (v: number | null) => (v === null ? "—" : `${v}%`);
const gbp = (v: number | null) => (v === null ? "—" : formatGbp(v));

/** "45 min", "6.5 h", "3.2 days". */
export function hoursText(h: number | null): string {
  if (h === null) return "—";
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `${Math.round(h * 10) / 10} h`;
  return `${Math.round((h / 24) * 10) / 10} days`;
}

/** "under a day", "1 day", "4.5 days". */
export const daysText = (d: number | null) => (d === null ? "—" : d < 1 ? "under a day" : `${d} day${d === 1 ? "" : "s"}`);

/**
 * Insights: the "spot what you'd miss" page. What changed, how fast the team
 * answers new leads, how leads move to won, which sources and pages bring
 * leads that buy, and where demand is rising. Thresholds: Settings → Insights.
 */
export function InsightsView() {
  const [range, setRange] = useState<InsightsRange>("90d");
  const { data, isLoading, isError, refetch } = useInsights(range);

  return (
    <div className="p23-light-page w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-12" data-testid="insights-view">
      <PageHeader
        eyebrow="INSIGHTS"
        title="Insights"
        subtitle="What changed, who is waiting, where deals stall, and which sources, pages and countries bring customers, not just clicks."
        actions={<Segmented label="Period" value={range} onChange={setRange} options={RANGES} />}
      />

      {isError ? (
        <ErrorState description="We couldn't load Insights." onRetry={() => refetch()} />
      ) : isLoading || !data ? (
        <Panel title="Loading">
          <LoadingRows rows={6} />
        </Panel>
      ) : (
        <div className="space-y-6">
          <WhatChanged items={data.anomalies} definition={data.definitions["insights.anomalies"]} />
          <SpeedToLeadSection data={data} />
          <VelocitySection data={data} />
          <SourceQualitySection data={data} />
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <DemandSection data={data} />
            <ContentSection data={data} />
          </div>
          <MoreContentSection data={data} />
          <p className="text-[11.5px] text-[#94a3b8]">
            {data.meta.period.label} · {formatCompactNumber(data.meta.leads)} leads arrived in this period. Change the targets and alert thresholds in{" "}
            <Link href="/settings?section=rules-insights" className="underline hover:text-[#475569]">
              Settings → Insights
            </Link>
            .
          </p>
        </div>
      )}
    </div>
  );
}

function Title({ children, definition, id }: { children: ReactNode; definition?: MetricDefinition; id: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {children}
      {definition ? <InfoHint definition={definition} id={id} label={`About ${String(children).toLowerCase()}`} /> : null}
    </span>
  );
}

export function WhatChanged({ items, definition, compact = false }: { items: Anomaly[]; definition?: MetricDefinition; compact?: boolean }) {
  return (
    <Panel title={<Title definition={definition} id="insights-anomalies">What changed</Title>} testId="insights-anomalies">
      {items.length === 0 ? (
        <p className="px-5 py-5 text-[12.5px] text-[#64748b]">
          Nothing unusual in the last {compact ? "week" : "two weeks"}: visits, leads, forms, social engagement and response times stayed in their normal range.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.slice(0, compact ? 4 : 20).map((a) => (
            <li key={a.id} className="flex items-start gap-3 px-5 py-3" data-testid={`anomaly-${a.id}`}>
              <span
                className={`mt-0.5 grid place-items-center w-7 h-7 rounded-full shrink-0 ${
                  a.direction === "up" ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600"
                }`}
              >
                {a.direction === "up" ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownRight className="w-4 h-4" />}
              </span>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-[#070b16]">
                  {a.label} {a.direction === "up" ? "up" : "down"}
                  {a.changePercent !== null ? ` ${Math.abs(a.changePercent)}%` : ""}
                </div>
                <p className="text-[12px] text-[#64748b]">{a.summary}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function SpeedToLeadSection({ data }: { data: InsightsReport }) {
  const s = data.speedToLead;
  const d = data.definitions;
  return (
    <section className="space-y-3" data-testid="insights-speed">
      <h2 className="text-[15px] font-bold text-[#070b16]">
        <Title definition={d["insights.speed_to_lead"]} id="insights-speed">
          Speed to lead
        </Title>
      </h2>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Typical first response" testId="insights-median-response" value={hoursText(s.medianHours)} sub={`Target ${s.targetHours} h`} />
        <StatCard
          label="Answered within target"
          testId="insights-within-target"
          value={pct(s.withinTargetRate)}
          definition={d["insights.within_target"]}
        />
        <StatCard label="Answered" value={`${formatCompactNumber(s.responded)} / ${formatCompactNumber(s.leads)}`} />
        <StatCard label="Waiting now" testId="insights-overdue-count" value={formatCompactNumber(s.overdue.length)} sub="past the target" definition={d["insights.overdue"]} />
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Panel title="Waiting for a first response">
          {s.overdue.length === 0 ? (
            <p className="px-5 py-5 text-[12.5px] text-[#64748b]">Every recent lead has been answered.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {s.overdue.map((l) => (
                <li key={l.id} className="flex items-center gap-3 px-5 py-2.5 text-[12.5px]" data-testid={`overdue-${l.id}`}>
                  {l.hot ? <Flame className="w-3.5 h-3.5 text-orange-500 shrink-0" aria-label="Hot lead" /> : <span className="w-3.5" />}
                  <Link href={`/crm/leads?leadId=${l.id}`} className="flex-1 min-w-0 truncate font-semibold text-[#070b16] hover:underline">
                    {l.name}
                    {l.company ? <span className="font-normal text-[#94a3b8]"> · {l.company}</span> : null}
                  </Link>
                  <span className="text-[#64748b] whitespace-nowrap">{l.owner ?? "Unassigned"}</span>
                  <span className="w-20 text-right font-semibold text-rose-600 whitespace-nowrap">{hoursText(l.waitingHours)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="By owner">
          <Table
            head={["Owner", "Leads", "Typical response", "Within target"]}
            rows={s.byOwner.map((o) => [o.name, formatCompactNumber(o.leads), hoursText(o.medianHours), pct(o.withinTargetRate)])}
          />
        </Panel>
      </div>
    </section>
  );
}

function VelocitySection({ data }: { data: InsightsReport }) {
  const v = data.velocity;
  const d = data.definitions;
  const steps: Array<{ label: string; count: number; rate: number | null; days: number | null; daysLabel: string }> = [
    { label: "Leads", count: v.stages.leads, rate: null, days: null, daysLabel: "" },
    { label: "Contacted", count: v.stages.engaged, rate: v.stepRates.engaged, days: v.medianDays.toFirstContact, daysLabel: "after arriving" },
    { label: "Qualified", count: v.stages.qualified, rate: v.stepRates.qualified, days: v.medianDays.toQualified, daysLabel: "after contact" },
    { label: "Won", count: v.stages.won, rate: v.stepRates.won, days: v.medianDays.toWon, daysLabel: "after qualifying" },
  ];
  return (
    <section className="space-y-3" data-testid="insights-velocity">
      <h2 className="text-[15px] font-bold text-[#070b16]">
        <Title definition={d["insights.velocity"]} id="insights-velocity">
          Pipeline velocity
        </Title>
      </h2>
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Panel title={`Lead to won: ${pct(v.stepRates.overall)} in a typical ${daysText(v.medianDays.leadToWon)}`}>
          <ol className="grid grid-cols-4 gap-2 p-4">
            {steps.map((s) => (
              <li key={s.label} className="rounded-xl bg-slate-50 px-3 py-2.5" data-testid={`stage-${s.label.toLowerCase()}`}>
                <div className="text-[11px] text-[#64748b]">{s.label}</div>
                <div className="text-[20px] font-bold text-[#070b16] tabular-nums">{formatCompactNumber(s.count)}</div>
                {s.rate !== null ? <div className="text-[11px] font-semibold text-[#0f766e]">{pct(s.rate)} of previous</div> : null}
                {s.days !== null ? (
                  <div className="text-[10.5px] text-[#94a3b8]">
                    {daysText(s.days)} {s.daysLabel}
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
          <p className="px-5 pb-4 text-[12px] text-[#64748b]">
            {v.lost.total === 0
              ? "No leads from this period have been lost."
              : `${v.lost.total} lost: ${v.lost.beforeContact} before first contact, ${v.lost.afterContact} after contact, ${v.lost.afterQualifying} after qualifying.`}
          </p>
        </Panel>
        <div className="xl:col-span-2">
          <Panel title={<Title definition={d["insights.stalled"]} id="insights-stalled">{`Stalled: ${v.stalledCount} open leads unchanged for ${v.stalledDays}+ days`}</Title>}>
            {v.stalled.length === 0 ? (
              <p className="px-5 py-5 text-[12.5px] text-[#64748b]">No open lead has been stuck that long.</p>
            ) : (
              <Table
                head={["Lead", "Stage", "Owner", "Days in stage"]}
                rows={v.stalled.map((l) => [
                  <Link key={l.id} href={`/crm/leads?leadId=${l.id}`} className="font-semibold text-[#070b16] hover:underline">
                    {l.name}
                    {l.company ? <span className="font-normal text-[#94a3b8]"> · {l.company}</span> : null}
                  </Link>,
                  l.stage,
                  l.owner ?? "Unassigned",
                  String(l.days),
                ])}
              />
            )}
          </Panel>
        </div>
      </div>
    </section>
  );
}

function SourceQualitySection({ data }: { data: InsightsReport }) {
  const q = data.sourceQuality;
  const d = data.definitions;
  const head = ["Source", "Leads", "Qualified", "Won", "Revenue", "Revenue per lead"];
  const row = (r: InsightsReport["sourceQuality"]["sources"][number] | InsightsReport["sourceQuality"]["websiteChannels"][number]) => [
    r.label,
    formatCompactNumber(r.leads),
    pct(r.qualifiedRate),
    pct(r.winRate),
    formatGbp(r.revenueGbp),
    gbp(r.revenuePerLeadGbp),
  ];
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6" data-testid="insights-sources">
      <Panel title={<Title definition={d["insights.source_quality"]} id="insights-source-quality">Lead-source quality</Title>}>
        <Table head={head} rows={q.sources.map(row)} empty="No leads in this period." />
      </Panel>
      <Panel title={<Title definition={d["insights.website_channels"]} id="insights-website-channels">Website form leads by traffic source</Title>}>
        <Table head={["Traffic source", ...head.slice(1)]} rows={q.websiteChannels.map(row)} empty="No website form leads in this period." />
      </Panel>
    </div>
  );
}

function DemandSection({ data }: { data: InsightsReport }) {
  const m = data.demand;
  return (
    <Panel title={<Title definition={data.definitions["insights.demand"]} id="insights-demand">Demand by country</Title>} testId="insights-demand">
      {m.rising.length > 0 ? (
        <p className="px-5 pt-3 text-[12.5px] text-[#0f766e] font-semibold">Rising: {m.rising.join(", ")}</p>
      ) : null}
      <Table
        head={["Country", "Visits", "vs before", "Leads", "Downloads", "Consultations", "Won", "Revenue"]}
        rows={m.countries.map((c) => [
          <span key={c.country} className="inline-flex items-center gap-1.5" data-testid={`country-${c.country}`}>
            {c.country}
            {c.signal === "rising" || c.signal === "new" ? <TrendingUp className="w-3.5 h-3.5 text-emerald-600" aria-label="Rising" /> : null}
            {c.signal === "falling" ? <TrendingDown className="w-3.5 h-3.5 text-rose-600" aria-label="Falling" /> : null}
            <span className="text-[10.5px] text-[#94a3b8]">{c.region}</span>
          </span>,
          formatCompactNumber(c.sessions),
          c.growthPercent === null ? (c.sessions > 0 ? "new" : "—") : `${c.growthPercent > 0 ? "+" : ""}${c.growthPercent}%`,
          formatCompactNumber(c.leads),
          formatCompactNumber(c.guideDownloads),
          formatCompactNumber(c.consultations),
          formatCompactNumber(c.won),
          formatGbp(c.revenueGbp),
        ])}
        empty="No visits with a known country in this period."
      />
    </Panel>
  );
}

function ContentSection({ data }: { data: InsightsReport }) {
  const c = data.content;
  return (
    <Panel title={<Title definition={data.definitions["insights.content"]} id="insights-content">Pages that bring customers</Title>} testId="insights-content">
      <Table
        head={["Landing page", "Visits", "Leads", "Lead rate", "Won", "Revenue"]}
        rows={c.pages.map((p) => [
          <span key={p.route} className="font-medium text-[#070b16]" title={p.route}>
            {p.title}
          </span>,
          formatCompactNumber(p.sessions),
          formatCompactNumber(p.leads),
          p.leadRate === null ? "—" : `${p.leadRate}%`,
          formatCompactNumber(p.won),
          formatGbp(p.revenueGbp),
        ])}
        empty="No landing pages in this period."
      />
      {c.missedOpportunities.length > 0 ? (
        <div className="px-5 py-3 border-t border-slate-100 text-[12px] text-[#64748b]">
          <span className="font-semibold text-[#070b16]">Many visits, no leads: </span>
          {c.missedOpportunities.map((p) => `${p.title} (${formatCompactNumber(p.sessions)} visits)`).join(", ")}. Add a clear call to action there.
        </div>
      ) : null}
    </Panel>
  );
}

/** Content beyond the website's pages: ebooks, events and social posts, judged by the leads and revenue they brought. */
function MoreContentSection({ data }: { data: InsightsReport }) {
  const c = data.content;
  const d = data.definitions;
  const outcome = (r: { leads: number; won: number; revenueGbp: number }) => [
    formatCompactNumber(r.leads),
    formatCompactNumber(r.won),
    formatGbp(r.revenueGbp),
  ];
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-6" data-testid="insights-more-content">
      <Panel title={<Title definition={d["insights.guides"]} id="insights-guides">Ebooks</Title>} testId="insights-guides">
        <Table
          head={["Ebook", "Downloads", "Leads", "Won", "Revenue"]}
          rows={c.guides.map((g) => [
            <span key={g.key} className="font-medium text-[#070b16]">
              {g.title}
            </span>,
            formatCompactNumber(g.downloads),
            ...outcome(g),
          ])}
          empty="No ebook downloads in this period."
        />
      </Panel>
      <Panel title={<Title definition={d["insights.events"]} id="insights-events">Events</Title>} testId="insights-events">
        <Table
          head={["Event", "Seats", "Leads", "Won", "Revenue"]}
          rows={c.events.map((e) => [
            <span key={e.key} className="font-medium text-[#070b16]">
              {e.title}
              {e.date ? <span className="block text-[10.5px] font-normal text-[#94a3b8]">{formatDate(e.date)}</span> : null}
            </span>,
            formatCompactNumber(e.seats),
            ...outcome(e),
          ])}
          empty="No seats booked in this period."
        />
      </Panel>
      <Panel title={<Title definition={d["insights.social_posts"]} id="insights-social-posts">Social posts</Title>} testId="insights-social-posts">
        <Table
          head={["Post", "Visits", "Leads", "Won", "Revenue"]}
          rows={c.socialPosts.map((p) => [
            <span key={p.key} className="font-medium text-[#070b16]">
              {p.url ? (
                <a href={p.url} target="_blank" rel="noopener noreferrer" className="hover:underline">
                  {p.title}
                </a>
              ) : (
                p.title
              )}
              <span className="block text-[10.5px] font-normal text-[#94a3b8] capitalize">
                {[p.platform, p.account].filter(Boolean).join(" · ")}
              </span>
            </span>,
            formatCompactNumber(p.visits),
            ...outcome(p),
          ])}
          empty="No visits through a tracked post link in this period."
        />
      </Panel>
    </div>
  );
}

function Table({ head, rows, empty = "Nothing to show." }: { head: string[]; rows: ReactNode[][]; empty?: string }) {
  if (rows.length === 0) return <p className="px-5 py-5 text-[12.5px] text-[#64748b]">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[12.5px]">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wide text-[#94a3b8]">
            {head.map((h, i) => (
              <th key={h} className={`px-4 py-2.5 font-semibold ${i === 0 ? "pl-5" : "text-right"}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-slate-100">
              {r.map((cell, j) => (
                <td key={j} className={`px-4 py-2.5 ${j === 0 ? "pl-5" : "text-right tabular-nums text-[#334155]"}`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
