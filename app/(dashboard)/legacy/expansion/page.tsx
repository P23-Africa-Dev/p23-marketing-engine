"use client";

import { useState } from "react";
import { Download, FileDown, Globe2 } from "lucide-react";
import { toast } from "sonner";
import { useLegacyAccess } from "@/components/legacy/legacy-access";
import { Card, PageHeader, Pill, StatCard, TablePagination, formatDateTime } from "@/components/legacy/legacy-ui";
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
    return <ErrorState title="Admins only" description="The African Expansion Guide report is restricted to admins, as on the old dashboard." />;
  }

  return (
    <>
      <PageHeader
        title="African Expansion Guide"
        description="Visits to the “African expansion for manufacturers” landing page and opens of the guide."
        actions={
          <button type="button" onClick={() => exportLegacyExpansion(query).catch((err) => toast.error(errorMessage(err, "Export failed.")))} className="inline-flex items-center gap-2 rounded-full bg-[#2ae9c9] px-4 py-2 text-[12px] font-semibold text-[#022228] hover:brightness-95 cursor-pointer">
            <Download size={13} /> Export CSV
          </button>
        }
      />

      <Card className="p-4">
        <PeriodPicker value={filters} onChange={(patch) => setFilters((f) => ({ ...f, ...patch, page: 1 }))} periods={["all", "today", "7days", "30days", "custom"]} />
      </Card>

      {report.isError ? (
        <ErrorState title="Could not load the report" description={errorMessage(report.error, "Please try again.")} onRetry={() => void report.refetch()} />
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <StatCard label="Landing page visits" value={d?.summary.visits ?? 0} loading={report.isLoading} />
            <StatCard label="Guide opens" value={d?.summary.downloads ?? 0} loading={report.isLoading} hint={d && d.summary.visits > 0 ? `${Math.round((d.summary.downloads / d.summary.visits) * 100)}% of visits` : undefined} />
            <StatCard label="Visitor countries" value={d?.summary.visit_countries ?? 0} loading={report.isLoading} />
            <StatCard label="Guide countries" value={d?.summary.download_countries ?? 0} loading={report.isLoading} />
          </div>

          <div className="grid gap-4 lg:grid-cols-5">
            <Card className="p-5 lg:col-span-2">
              <h2 className="text-[14px] font-semibold text-[#101828]">By country</h2>
              {report.isLoading ? <div className="mt-3 h-40 rounded-xl bg-gray-50 animate-pulse" /> : (d?.countries ?? []).length === 0 ? (
                <p className="mt-3 text-[12px] text-[#98a2b3]">No data for this period.</p>
              ) : (
                <table className="mt-3 w-full text-left text-[12px]">
                  <thead><tr className="text-[#667085]"><th className="py-1.5 font-medium">Country</th><th className="py-1.5 font-medium text-right">Visits</th><th className="py-1.5 font-medium text-right">Guide opens</th></tr></thead>
                  <tbody>
                    {d?.countries.map((c) => (
                      <tr key={c.country} className="border-t border-gray-100">
                        <td className="py-1.5 text-[#101828]">{c.country}</td>
                        <td className="py-1.5 text-right tabular-nums text-[#475467]">{c.visits}</td>
                        <td className="py-1.5 text-right tabular-nums text-[#475467]">{c.downloads}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>

            <Card className="p-4 lg:col-span-3">
              <h2 className="px-1 text-[14px] font-semibold text-[#101828]">Activity</h2>
              <div className="mt-2 overflow-x-auto">
                {report.isLoading ? <div className="h-40 rounded-xl bg-gray-50 animate-pulse" /> : (d?.activity.data ?? []).length === 0 ? (
                  <EmptyState icon={Globe2} title="No activity" description="Nothing in this period." />
                ) : (
                  <table className="w-full min-w-[520px] text-left text-[12px]">
                    <thead><tr className="text-[#667085]"><th className="py-2 pr-3 font-medium">Type</th><th className="py-2 pr-3 font-medium">Location</th><th className="py-2 pr-3 font-medium">Device</th><th className="py-2 font-medium">When</th></tr></thead>
                    <tbody>
                      {d?.activity.data.map((v) => (
                        <tr key={v.id} className="border-t border-gray-100">
                          <td className="py-2 pr-3">{v.type === "download" ? <Pill tone="teal"><FileDown size={10} /> Guide open</Pill> : <Pill tone="slate">Visit</Pill>}</td>
                          <td className="py-2 pr-3 text-[#475467]">{[v.city, v.country].filter(Boolean).join(", ") || "Unknown"}</td>
                          <td className="py-2 pr-3 capitalize text-[#475467]">{v.device_type || "—"}{v.browser && <span className="text-[#98a2b3]"> · {v.browser}</span>}</td>
                          <td className="py-2 text-[#475467] whitespace-nowrap">{formatDateTime(v.created_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
              <TablePagination result={d?.activity} fetching={report.isFetching} onPageChange={(page) => setFilters((f) => ({ ...f, page }))} />
            </Card>
          </div>
        </>
      )}
    </>
  );
}
