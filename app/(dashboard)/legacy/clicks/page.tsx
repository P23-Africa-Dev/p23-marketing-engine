"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Download, Globe2, Loader2, MapPinned, MousePointerClick } from "lucide-react";
import { toast } from "sonner";
import { Card, PageHeader, Pill, StatCard, TablePagination, formatDateTime, inputClass } from "@/components/legacy/legacy-ui";
import { SearchBox, useDebounced } from "@/components/legacy/legacy-form";
import { PeriodPicker, RankedList } from "@/components/legacy/legacy-analytics";
import { ConfirmActionModal } from "@/components/legacy/confirm-action-modal";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { useBackfillLegacyCountries, useLegacyClickReport } from "@/hooks/use-legacy-modules";
import { exportLegacyClicks, type ClickFilters } from "@/lib/api/legacy-modules";
import { MarketingApiError } from "@/lib/api/marketing-engine";

const errorMessage = (err: unknown, fallback: string) => (err instanceof MarketingApiError ? err.message : fallback);
const pretty = (route: string | null) => (route ? route.replace(/[_-]+/g, " ") : "—");

export default function ClickReportsPage() {
  const [filters, setFilters] = useState<ClickFilters>({ period: "30days", page: 1, per_page: 25 });
  const [search, setSearch] = useState("");
  const debounced = useDebounced(search.trim());
  const incompleteRange = filters.period === "custom" && !(filters.start_date && filters.end_date);
  const query: ClickFilters = { ...filters, period: incompleteRange ? "all" : filters.period, search: debounced || undefined };
  const report = useLegacyClickReport(query);
  const backfill = useBackfillLegacyCountries();
  const [confirmBackfill, setConfirmBackfill] = useState(false);
  const d = report.data;
  const set = (patch: Partial<ClickFilters>) => setFilters((f) => ({ ...f, ...patch, page: 1 }));

  return (
    <>
      <PageHeader
        title="Click reports"
        description="Page visits on the P23 Africa website. Tracking data is synced from the website every 10 minutes."
        actions={
          <>
            <button type="button" onClick={() => setConfirmBackfill(true)} disabled={backfill.isPending} className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-4 py-2 text-[12px] font-semibold text-white hover:bg-white/20 cursor-pointer disabled:opacity-50">
              {backfill.isPending ? <Loader2 size={13} className="animate-spin" /> : <MapPinned size={13} />} Fill in missing countries
            </button>
            <button type="button" onClick={() => exportLegacyClicks(query).catch((err) => toast.error(errorMessage(err, "Export failed.")))} className="inline-flex items-center gap-2 rounded-full bg-[#2ae9c9] px-4 py-2 text-[12px] font-semibold text-[#022228] hover:brightness-95 cursor-pointer">
              <Download size={13} /> Export CSV
            </button>
          </>
        }
      />

      <Card className="p-4">
        <div className="flex flex-col xl:flex-row gap-2 xl:items-center">
          <PeriodPicker value={filters} onChange={set} />
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 flex-1">
            {([
              ["device_type", "All devices", d?.filters.device_types],
              ["country", "All countries", d?.filters.countries],
              ["page_route", "All pages", d?.filters.page_routes],
              ["browser", "All browsers", d?.filters.browsers],
            ] as const).map(([key, label, options]) => (
              <select key={key} aria-label={label} value={filters[key] ?? ""} onChange={(e) => set({ [key]: e.target.value || undefined })} className={inputClass}>
                <option value="">{label}</option>
                {(options ?? []).map((o) => <option key={o} value={o}>{key === "page_route" ? pretty(o) : o}</option>)}
              </select>
            ))}
          </div>
        </div>
      </Card>

      {report.isError ? (
        <ErrorState title="Could not load the report" description={errorMessage(report.error, "Please try again.")} onRetry={() => void report.refetch()} />
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <StatCard label="Page visits" value={(d?.summary.total_visits ?? 0).toLocaleString()} loading={report.isLoading} />
            <StatCard label="Unique visitors" value={(d?.summary.unique_visitors ?? 0).toLocaleString()} loading={report.isLoading} />
            <StatCard label="Pages visited" value={d?.summary.total_pages ?? 0} loading={report.isLoading} />
            <StatCard label="Avg. time on page" value={d?.summary.avg_time_on_page != null ? `${Math.round(d.summary.avg_time_on_page)}s` : "—"} loading={report.isLoading} />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="p-5 lg:col-span-2">
              <h2 className="text-[14px] font-semibold text-[#101828]">Last 14 days</h2>
              <div className="mt-3 h-56">
                {report.isLoading ? (
                  <div className="h-full animate-pulse rounded-xl bg-slate-50" />
                ) : !d?.daily?.length ? (
                  <p className="grid h-full place-items-center text-sm text-slate-500">No visits for this period.</p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={d.daily.map((x) => ({ ...x, label: x.date.slice(5) }))} margin={{ left: -18, right: 4, top: 4 }}>
                      <CartesianGrid vertical={false} stroke="#F2F4F7" />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#98a2b3" }} tickLine={false} axisLine={false} />
                      <YAxis tick={{ fontSize: 11, fill: "#98a2b3" }} tickLine={false} axisLine={false} allowDecimals={false} />
                      <Tooltip cursor={{ fill: "#F2F4F7" }} contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                      <Bar dataKey="total" name="Visits" fill="#17586a" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="unique" name="Unique" fill="#2ae9c9" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </Card>
            <Card className="p-5">
              <h2 className="text-[14px] font-semibold text-[#101828]">Devices</h2>
              <RankedList rows={Object.entries(d?.devices ?? {}).map(([k, v]) => ({ label: k || "Unknown", value: v }))} loading={report.isLoading} />
              <h2 className="mt-5 text-[14px] font-semibold text-[#101828]">Browsers</h2>
              <RankedList rows={(d?.browsers ?? []).map((b) => ({ label: b.browser, value: b.total }))} loading={report.isLoading} />
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="p-5">
              <h2 className="text-[14px] font-semibold text-[#101828]">Top pages</h2>
              <RankedList rows={(d?.top_pages ?? []).map((p) => ({ label: p.page_title || pretty(p.route_name), value: p.total }))} loading={report.isLoading} limit={8} />
            </Card>
            <Card className="p-5">
              <h2 className="text-[14px] font-semibold text-[#101828]">Top countries</h2>
              <RankedList rows={(d?.top_countries ?? []).map((c) => ({ label: c.country, value: c.total }))} loading={report.isLoading} limit={8} />
            </Card>
            <Card className="p-5">
              <h2 className="text-[14px] font-semibold text-[#101828]">Top cities</h2>
              <RankedList rows={(d?.top_cities ?? []).map((c) => ({ label: `${c.city}${c.country ? `, ${c.country}` : ""}`, value: c.total }))} loading={report.isLoading} limit={8} />
            </Card>
          </div>

          <Card className="p-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="text-[14px] font-semibold text-[#101828]">Visits</h2>
              <div className="sm:w-96"><SearchBox value={search} onChange={(s) => { setSearch(s); setFilters((f) => ({ ...f, page: 1 })); }} placeholder="Search page, country, city, IP…" label="Search visits" /></div>
            </div>
            <div className="mt-3 overflow-x-auto">
              {report.isLoading ? (
                <div className="space-y-2">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-10 rounded-xl bg-gray-50 animate-pulse" />)}</div>
              ) : (d?.visits.data ?? []).length === 0 ? (
                <EmptyState icon={MousePointerClick} title="No visits" description="Nothing matches these filters." />
              ) : (
                <table className="w-full min-w-[760px] text-left text-[12px]">
                  <thead><tr className="text-[#667085]"><th className="py-2 pr-3 font-medium">Page</th><th className="py-2 pr-3 font-medium">Location</th><th className="py-2 pr-3 font-medium">Device</th><th className="py-2 pr-3 font-medium">Browser</th><th className="py-2 font-medium">When</th></tr></thead>
                  <tbody>
                    {d?.visits.data.map((v) => (
                      <tr key={v.id} className="border-t border-gray-100">
                        <td className="py-2 pr-3"><p className="font-semibold text-[#101828]">{v.page_title || pretty(v.route_name)}</p>{v.is_unique_visitor && <Pill tone="teal">Unique</Pill>}</td>
                        <td className="py-2 pr-3 text-[#475467]"><span className="inline-flex items-center gap-1"><Globe2 size={11} /> {[v.city, v.country].filter(Boolean).join(", ") || "Unknown"}</span><p className="font-mono text-[10px] text-[#98a2b3]">{v.ip_address}</p></td>
                        <td className="py-2 pr-3 capitalize text-[#475467]">{v.device_type || "—"}</td>
                        <td className="py-2 pr-3 text-[#475467]">{v.browser || "—"}</td>
                        <td className="py-2 text-[#475467] whitespace-nowrap">{formatDateTime(v.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <TablePagination result={d?.visits} fetching={report.isFetching} onPageChange={(page) => setFilters((f) => ({ ...f, page }))} />
          </Card>
        </>
      )}

      <ConfirmActionModal
        isOpen={confirmBackfill}
        tone="positive"
        title="Fill in missing countries?"
        description="The P23 Africa website looks up the country for up to 50 visits that have none (by IP address). Run it again to continue with the next batch."
        confirmLabel="Run now"
        busy={backfill.isPending}
        onClose={() => !backfill.isPending && setConfirmBackfill(false)}
        onConfirm={async () => {
          try {
            toast.success((await backfill.mutateAsync(50)).message);
            setConfirmBackfill(false);
          } catch (err) {
            toast.error(errorMessage(err, "The country lookup failed."));
          }
        }}
      />
    </>
  );
}
