"use client";

import Link from "next/link";
import { ArrowUpRight, Loader2 } from "lucide-react";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { useAnalyticsDetails } from "@/hooks/use-channel-analytics";
import type { AnalyticsDateRange, AnalyticsDetailRef } from "@/lib/api/contracts/channel-analytics";
import type { SocialPlatformSlug } from "@/lib/api/contracts/social-platform-analytics";

/**
 * What is behind one analytics table row: each figure with its formula filled
 * in, the CRM leads that make up the stated budget, where the visits landed and
 * the exact tags they carried (GET /api/v1/analytics/details).
 */
export function AnalyticsDetailsDrawer({
  detail,
  range,
  onClose,
  onOpenPlatform,
}: {
  detail: AnalyticsDetailRef | null;
  range: AnalyticsDateRange;
  onClose: () => void;
  /** Opens a platform's own tab (Social rows); omitted where that makes no sense. */
  onOpenPlatform?: (platform: SocialPlatformSlug) => void;
}) {
  const query = useAnalyticsDetails(detail, range);
  const d = query.data;

  return (
    <SlideOverDrawer
      isOpen={detail !== null}
      onClose={onClose}
      widthClassName="max-w-[640px]"
      eyebrow="Row details"
      title={<h2 className="text-[17px] font-bold leading-snug truncate">{d?.title ?? "Loading…"}</h2>}
      subtitle={d ? `${d.period} · ${d.subtitle}` : undefined}
      footer={
        d && d.actions.length > 0 && onOpenPlatform ? (
          <div className="flex justify-end">
            {d.actions.map((a) => (
              <button
                key={a.platform}
                type="button"
                data-testid="details-open-platform"
                onClick={() => onOpenPlatform(a.platform as SocialPlatformSlug)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#09232d] px-4 py-2 text-[12px] font-semibold text-white hover:bg-[#0d9488] transition-colors cursor-pointer"
              >
                {a.label} <ArrowUpRight size={14} />
              </button>
            ))}
          </div>
        ) : undefined
      }
    >
      <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-6" data-testid="analytics-details">
        {query.isLoading && (
          <p className="flex items-center gap-2 text-[13px] text-[#64748b]">
            <Loader2 size={14} className="animate-spin" /> Loading the details…
          </p>
        )}
        {query.isError && (
          <p role="alert" className="rounded-xl bg-red-50 p-3 text-[13px] text-red-700">
            {query.error.message}
          </p>
        )}

        {d && (
          <>
            <section>
              <h3 className="text-[13px] font-bold text-[#09232d] mb-2">How each figure is worked out</h3>
              <dl className="grid gap-2 sm:grid-cols-2">
                {d.figures.map((f) => (
                  <div key={f.key} data-testid={`details-figure-${f.key}`} className="rounded-xl border border-[#09232d]/[0.08] bg-white px-3.5 py-3">
                    <dt className="text-[10.5px] font-bold uppercase tracking-wider text-[#64748b]">{f.label}</dt>
                    <dd className="mt-0.5 text-[18px] font-bold tabular-nums text-[#09232d]">{f.value}</dd>
                    <dd className="mt-1 text-[11.5px] leading-snug text-[#475569]">{f.formula}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section>
              <h3 className="text-[13px] font-bold text-[#09232d]">
                Leads behind these figures <span className="font-semibold text-[#64748b]">({d.leads.length})</span>
              </h3>
              <p className="mt-0.5 text-[11.5px] text-[#64748b]">
                Stated budget is what each lead typed into the website form; lost leads are not counted in the total.
              </p>
              {d.leads.length === 0 ? (
                <p className="mt-2 text-[12px] text-[#64748b]">No CRM lead was matched to these visits in this period.</p>
              ) : (
                <ul className="mt-2 divide-y divide-[#09232d]/[0.06] rounded-xl border border-[#09232d]/[0.08] bg-white">
                  {d.leads.map((l) => (
                    <li key={l.id} data-testid={`details-lead-${l.id}`}>
                      <Link href={l.href} className="flex items-start justify-between gap-3 px-3.5 py-2.5 hover:bg-[#f4f7f8] transition-colors">
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-semibold text-[#09232d]">{l.name}</span>
                          <span className="block truncate text-[11px] text-[#64748b]">
                            {[l.company, l.origin, l.stage, l.matchedBy].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className={`block text-[13px] font-bold tabular-nums ${l.lost ? "text-[#94a3b8] line-through" : "text-[#15803d]"}`}>
                            {l.budgetFormatted}
                          </span>
                          {l.lost && <span className="block text-[10.5px] font-semibold text-[#b45309]">lost · not counted</span>}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {d.landingPages.length > 0 && (
              <section>
                <h3 className="text-[13px] font-bold text-[#09232d] mb-2">Where these visits landed</h3>
                <ul className="space-y-1.5">
                  {d.landingPages.map((p) => (
                    <li key={p.route} className="flex items-center justify-between gap-3 text-[12px]">
                      <span className="truncate text-[#09232d]">{p.title}</span>
                      <span className="shrink-0 tabular-nums font-semibold text-[#09232d]">
                        {p.visits.toLocaleString("en-US")} <span className="font-normal text-[#64748b]">({p.share}%)</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {(d.tags.length > 0 || d.referrers.length > 0) && (
              <section>
                <h3 className="text-[13px] font-bold text-[#09232d] mb-2">How these visits were recognised</h3>
                {d.tags.length > 0 && (
                  <ul className="space-y-1.5" data-testid="details-tags">
                    {d.tags.map((t, i) => (
                      <li key={i} className="flex items-center justify-between gap-3 text-[12px]">
                        <code className="truncate rounded bg-[#09232d]/[0.05] px-1.5 py-0.5 text-[11px] text-[#09232d]">
                          {[
                            t.utmSource && `utm_source=${t.utmSource}`,
                            t.utmMedium && `utm_medium=${t.utmMedium}`,
                            t.utmCampaign && `utm_campaign=${t.utmCampaign}`,
                          ]
                            .filter(Boolean)
                            .join("&")}
                        </code>
                        <span className="shrink-0 tabular-nums text-[#475569]">{t.visits.toLocaleString("en-US")} visits</span>
                      </li>
                    ))}
                  </ul>
                )}
                {d.referrers.length > 0 && (
                  <p className="mt-2 text-[12px] text-[#475569]">
                    Sent from: {d.referrers.map((r) => `${r.host} (${r.visits.toLocaleString("en-US")})`).join(", ")}
                  </p>
                )}
              </section>
            )}

            {d.note && <p className="rounded-xl bg-amber-50 p-3 text-[12px] text-amber-800">{d.note}</p>}
          </>
        )}
      </div>
    </SlideOverDrawer>
  );
}
