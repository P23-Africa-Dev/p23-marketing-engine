"use client";

import { useState } from "react";
import { Compass, Download, FileDown, Globe2, MapPin } from "lucide-react";
import { toast } from "sonner";
import { useLegacyAccess } from "@/components/legacy/legacy-access";
import {
  Card,
  PageHeader,
  Pill,
  StatCard,
  TablePagination,
  formatDateTime,
  primaryButtonClass,
} from "@/components/legacy/legacy-ui";
import { PeriodPicker } from "@/components/legacy/legacy-analytics";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { useLegacyExpansionReport } from "@/hooks/use-legacy-modules";
import { exportLegacyExpansion, type PeriodFilters } from "@/lib/api/legacy-modules";
import { MarketingApiError } from "@/lib/api/marketing-engine";

const errorMessage = (err: unknown, fallback: string) => (err instanceof MarketingApiError ? err.message : fallback);

export default function ExpansionGuidePage() {
  const { isAdmin } = useLegacyAccess();
  const [filters, setFilters] = useState<PeriodFilters>({ period: "all", page: 1, per_page: 25 });
  const incompleteRange = filters.period === "custom" && !(filters.start_date && filters.end_date);
  const query: PeriodFilters = { ...filters, period: incompleteRange ? "all" : filters.period };
  const report = useLegacyExpansionReport(query, isAdmin);
  const d = report.data;

  if (!isAdmin) {
    return (
      <div className="pt-8">
        <ErrorState
          title="Admins only"
          description="The African Expansion Guide report is restricted to admins, as on the old dashboard."
        />
      </div>
    );
  }

  const maxCountryVisits = Math.max(...(d?.countries ?? []).map((c) => c.visits), 1);

  return (
    <>
      <PageHeader
        eyebrow="P23 AFRICA · EXPANSION REPORT"
        title="African Expansion Guide"
        description="Visits to the “African expansion for manufacturers” landing page and opens of the guide."
        actions={
          <button
            type="button"
            onClick={() =>
              exportLegacyExpansion(query).catch((err) => toast.error(errorMessage(err, "Export failed.")))
            }
            className={primaryButtonClass}
          >
            <Download size={13} /> Export CSV
          </button>
        }
      />

      {report.isError ? (
        <ErrorState
          title="Could not load the report"
          description={errorMessage(report.error, "Please try again.")}
          onRetry={() => void report.refetch()}
        />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <StatCard
              variant="hero"
              icon={Globe2}
              label="Landing page visits"
              value={(d?.summary.visits ?? 0).toLocaleString()}
              hint="Manufacturers guide page"
              loading={report.isLoading}
            />
            <StatCard
              variant="dark"
              icon={FileDown}
              label="Guide opens"
              value={(d?.summary.downloads ?? 0).toLocaleString()}
              loading={report.isLoading}
              hint={
                d && d.summary.visits > 0
                  ? `${Math.round((d.summary.downloads / d.summary.visits) * 100)}% of visits`
                  : "PDF & guide reads"
              }
            />
            <StatCard
              variant="violet"
              icon={MapPin}
              label="Visitor countries"
              value={d?.summary.visit_countries ?? 0}
              hint="Geographic reach"
              loading={report.isLoading}
            />
            <StatCard
              variant="amber"
              icon={Compass}
              label="Guide countries"
              value={d?.summary.download_countries ?? 0}
              hint="Markets opening guide"
              loading={report.isLoading}
            />
          </div>

          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <PeriodPicker
                value={filters}
                onChange={(patch) => setFilters((f) => ({ ...f, ...patch, page: 1 }))}
                periods={["all", "today", "7days", "30days", "custom"]}
              />
              <span className="text-[12px] font-medium text-[#64748b]">
                Filter traffic and guide opens by timeframe
              </span>
            </div>
          </Card>

          <div className="grid gap-4 lg:grid-cols-5 items-start">
            <Card className="p-5 lg:col-span-2">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#09232d]/[0.07]">
                <h2 className="text-[15px] font-bold text-[#09232d]">By country</h2>
                <Pill tone="violet">{d?.countries.length ?? 0} markets</Pill>
              </div>
              {report.isLoading ? (
                <div className="mt-3 space-y-2.5">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="h-9 rounded-xl bg-slate-100 animate-pulse" />
                  ))}
                </div>
              ) : (d?.countries ?? []).length === 0 ? (
                <p className="mt-4 text-[12.5px] text-[#94a3b8]">No data for this period.</p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-[12.5px]">
                    <thead>
                      <tr className="border-b border-[#09232d]/[0.07]">
                        <th className="py-2 pr-2">Country</th>
                        <th className="py-2 px-2 text-right">Visits</th>
                        <th className="py-2 pl-2 text-right">Guide opens</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#09232d]/[0.06]">
                      {d?.countries.map((c) => (
                        <tr key={c.country} className="hover:bg-[#f4f9f8] transition-colors">
                          <td className="py-2.5 pr-2">
                            <p className="font-semibold text-[#09232d]">{c.country}</p>
                            <div className="mt-1 h-1.5 w-full max-w-[140px] rounded-full bg-[#e2e8f0]/80 overflow-hidden">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${Math.max(6, (c.visits / maxCountryVisits) * 100)}%`,
                                  background: "linear-gradient(90deg, #09232d 0%, #0d9488 55%, #2ae9c9 100%)",
                                }}
                              />
                            </div>
                          </td>
                          <td className="py-2.5 px-2 text-right font-semibold tabular-nums text-[#334155]">
                            {c.visits.toLocaleString()}
                          </td>
                          <td className="py-2.5 pl-2 text-right font-bold tabular-nums text-[#0b6b5c]">
                            {c.downloads.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card className="p-4 sm:p-5 lg:col-span-3">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#09232d]/[0.07]">
                <h2 className="text-[15px] font-bold text-[#09232d]">Activity</h2>
                <span className="text-[12px] text-[#64748b]">Visits & guide opens</span>
              </div>
              <div className="mt-3 overflow-x-auto">
                {report.isLoading ? (
                  <div className="space-y-2">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div key={i} className="h-11 rounded-xl bg-slate-100 animate-pulse" />
                    ))}
                  </div>
                ) : (d?.activity.data ?? []).length === 0 ? (
                  <EmptyState icon={Globe2} title="No activity" description="Nothing in this period." />
                ) : (
                  <table className="w-full min-w-[520px] text-left text-[12.5px]">
                    <thead>
                      <tr className="border-b border-[#09232d]/[0.07]">
                        <th className="py-2.5 pr-3">Type</th>
                        <th className="py-2.5 pr-3">Location</th>
                        <th className="py-2.5 pr-3">Device</th>
                        <th className="py-2.5 text-right">When</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#09232d]/[0.06]">
                      {d?.activity.data.map((v) => (
                        <tr key={v.id} className="hover:bg-[#f4f9f8] transition-colors">
                          <td className="py-2.5 pr-3">
                            {v.type === "download" ? (
                              <Pill tone="teal">
                                <FileDown size={10} /> Guide open
                              </Pill>
                            ) : (
                              <Pill tone="slate">Visit</Pill>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 font-medium text-[#09232d]">
                            {[v.city, v.country].filter(Boolean).join(", ") || "Unknown"}
                          </td>
                          <td className="py-2.5 pr-3 capitalize text-[#475569]">
                            {v.device_type || "—"}
                            {v.browser && <span className="text-[#94a3b8]"> · {v.browser}</span>}
                          </td>
                          <td className="py-2.5 text-[#475569] text-right whitespace-nowrap">
                            {formatDateTime(v.created_at)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
              <TablePagination
                result={d?.activity}
                fetching={report.isFetching}
                onPageChange={(page) => setFilters((f) => ({ ...f, page }))}
              />
            </Card>
          </div>
        </>
      )}
    </>
  );
}
