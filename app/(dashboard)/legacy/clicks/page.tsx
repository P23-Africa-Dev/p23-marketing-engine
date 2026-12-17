"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  Download,
  Globe2,
  Layers,
  Loader2,
  MapPinned,
  MonitorSmartphone,
  MousePointerClick,
  Timer,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  Card,
  PageHeader,
  Pill,
  StatCard,
  TablePagination,
  formatDateTime,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/legacy/legacy-ui";
import { SearchBox, useDebounced } from "@/components/legacy/legacy-form";
import { PeriodPicker, RankedList } from "@/components/legacy/legacy-analytics";
import { ConfirmActionModal } from "@/components/legacy/confirm-action-modal";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { SearchableSelect } from "@/components/ui/searchable-select";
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
  const query: ClickFilters = {
    ...filters,
    period: incompleteRange ? "all" : filters.period,
    search: debounced || undefined,
  };
  const report = useLegacyClickReport(query);
  const backfill = useBackfillLegacyCountries();
  const [confirmBackfill, setConfirmBackfill] = useState(false);
  const d = report.data;
  const set = (patch: Partial<ClickFilters>) => setFilters((f) => ({ ...f, ...patch, page: 1 }));

  return (
    <>
      <PageHeader
        eyebrow="P23 AFRICA · TRAFFIC TELEMETRY"
        title="Click reports"
        description="Page visits on the P23 Africa website. Tracking data is synced from the website every 10 minutes."
        actions={
          <>
            <button
              type="button"
              onClick={() => setConfirmBackfill(true)}
              disabled={backfill.isPending}
              className={secondaryButtonClass}
            >
              {backfill.isPending ? <Loader2 size={13} className="animate-spin" /> : <MapPinned size={13} />}
              Fill in missing countries
            </button>
            <button
              type="button"
              onClick={() =>
                exportLegacyClicks(query).catch((err) => toast.error(errorMessage(err, "Export failed.")))
              }
              className={primaryButtonClass}
            >
              <Download size={13} /> Export CSV
            </button>
          </>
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
              icon={MousePointerClick}
              label="Page visits"
              value={(d?.summary.total_visits ?? 0).toLocaleString()}
              hint="Total recorded sessions"
              loading={report.isLoading}
            />
            <StatCard
              variant="dark"
              icon={Users}
              label="Unique visitors"
              value={(d?.summary.unique_visitors ?? 0).toLocaleString()}
              hint="Distinct devices"
              loading={report.isLoading}
            />
            <StatCard
              variant="violet"
              icon={Layers}
              label="Pages visited"
              value={d?.summary.total_pages ?? 0}
              hint="Unique routes"
              loading={report.isLoading}
            />
            <StatCard
              variant="amber"
              icon={Timer}
              label="Avg. time on page"
              value={d?.summary.avg_time_on_page != null ? `${Math.round(d.summary.avg_time_on_page)}s` : "—"}
              hint="Engagement duration"
              loading={report.isLoading}
            />
          </div>

          <Card className="p-4">
            <div className="flex flex-col xl:flex-row gap-2.5 xl:items-center">
              <PeriodPicker value={filters} onChange={set} />
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 flex-1">
                {(
                  [
                    ["device_type", "All devices", d?.filters.device_types],
                    ["country", "All countries", d?.filters.countries],
                    ["page_route", "All pages", d?.filters.page_routes],
                    ["browser", "All browsers", d?.filters.browsers],
                  ] as const
                ).map(([key, label, options]) => (
                  <SearchableSelect
                    key={key}
                    aria-label={label}
                    value={filters[key] ?? ""}
                    onChange={(value) => set({ [key]: value || undefined })}
                    options={[
                      { value: "", label },
                      ...(options ?? []).map((o) => ({
                        value: o,
                        label: key === "page_route" ? pretty(o) : o,
                      })),
                    ]}
                    className={inputClass}
                  />
                ))}
              </div>
            </div>
          </Card>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card variant="dark" className="p-5 sm:p-6 lg:col-span-2 flex flex-col justify-between">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#2ae9c9]">
                    Traffic trend
                  </p>
                  <h2 className="mt-0.5 text-[16px] font-bold text-white">Last 14 days</h2>
                </div>
                <div className="flex items-center gap-3 text-[11px] font-semibold">
                  <span className="inline-flex items-center gap-1.5 text-white/80">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#2ae9c9]" /> Visits
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-white/80">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#b8f78e]" /> Unique
                  </span>
                </div>
              </div>

              <div className="mt-4 h-64">
                {report.isLoading ? (
                  <div className="h-full animate-pulse rounded-2xl bg-white/[0.06]" />
                ) : !d?.daily?.length ? (
                  <p className="grid h-full place-items-center text-sm text-white/60">
                    No visits for this period.
                  </p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={d.daily.map((x) => ({ ...x, label: x.date.slice(5) }))}
                      margin={{ left: -16, right: 6, top: 8, bottom: 0 }}
                    >
                      <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.08)" />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: "rgba(255,255,255,0.6)" }}
                        tickLine={false}
                        axisLine={{ stroke: "rgba(255,255,255,0.12)" }}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: "rgba(255,255,255,0.6)" }}
                        tickLine={false}
                        axisLine={false}
                        allowDecimals={false}
                      />
                      <Tooltip
                        cursor={{ fill: "rgba(42, 233, 201, 0.09)" }}
                        contentStyle={{
                          borderRadius: 14,
                          fontSize: 12,
                          backgroundColor: "#04141a",
                          borderColor: "rgba(42, 233, 201, 0.35)",
                          color: "#ffffff",
                        }}
                        labelStyle={{ color: "#2ae9c9", fontWeight: 700, marginBottom: 4 }}
                      />
                      <Bar dataKey="total" name="Visits" fill="#2ae9c9" radius={[8, 8, 2, 2]} />
                      <Bar dataKey="unique" name="Unique" fill="#b8f78e" radius={[8, 8, 2, 2]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </Card>

            <Card className="p-5">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-100 text-violet-700">
                  <MonitorSmartphone size={14} />
                </span>
                <h2 className="text-[14.5px] font-bold text-[#09232d]">Devices</h2>
              </div>
              <RankedList
                rows={Object.entries(d?.devices ?? {}).map(([k, v]) => ({ label: k || "Unknown", value: v }))}
                loading={report.isLoading}
                tone="violet"
              />
              <h2 className="mt-5 text-[14.5px] font-bold text-[#09232d]">Browsers</h2>
              <RankedList
                rows={(d?.browsers ?? []).map((b) => ({ label: b.browser, value: b.total }))}
                loading={report.isLoading}
                tone="sky"
              />
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="p-5">
              <h2 className="text-[14.5px] font-bold text-[#09232d]">Top pages</h2>
              <RankedList
                rows={(d?.top_pages ?? []).map((p) => ({
                  label: p.page_title || pretty(p.route_name),
                  value: p.total,
                }))}
                loading={report.isLoading}
                limit={8}
                tone="teal"
              />
            </Card>
            <Card className="p-5">
              <h2 className="text-[14.5px] font-bold text-[#09232d]">Top countries</h2>
              <RankedList
                rows={(d?.top_countries ?? []).map((c) => ({ label: c.country, value: c.total }))}
                loading={report.isLoading}
                limit={8}
                tone="amber"
              />
            </Card>
            <Card className="p-5">
              <h2 className="text-[14.5px] font-bold text-[#09232d]">Top cities</h2>
              <RankedList
                rows={(d?.top_cities ?? []).map((c) => ({
                  label: `${c.city}${c.country ? `, ${c.country}` : ""}`,
                  value: c.total,
                }))}
                loading={report.isLoading}
                limit={8}
                tone="rose"
              />
            </Card>
          </div>

          <Card className="p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#09232d]/[0.07]">
              <div>
                <h2 className="text-[15px] font-bold text-[#09232d]">Recent visits</h2>
                <p className="text-[12px] text-[#64748b]">Detailed page visit telemetry</p>
              </div>
              <div className="sm:w-96">
                <SearchBox
                  value={search}
                  onChange={(s) => {
                    setSearch(s);
                    setFilters((f) => ({ ...f, page: 1 }));
                  }}
                  placeholder="Search page, country, city, IP…"
                  label="Search visits"
                />
              </div>
            </div>
            <div className="mt-3 overflow-x-auto">
              {report.isLoading ? (
                <div className="space-y-2">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="h-12 rounded-xl bg-slate-100 animate-pulse" />
                  ))}
                </div>
              ) : (d?.visits.data ?? []).length === 0 ? (
                <EmptyState icon={MousePointerClick} title="No visits" description="Nothing matches these filters." />
              ) : (
                <table className="w-full min-w-[760px] text-left text-[12.5px]">
                  <thead>
                    <tr className="border-b border-[#09232d]/[0.07]">
                      <th className="py-2.5 pr-3">Page</th>
                      <th className="py-2.5 pr-3">Location</th>
                      <th className="py-2.5 pr-3">Device</th>
                      <th className="py-2.5 pr-3">Browser</th>
                      <th className="py-2.5 text-right">When</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#09232d]/[0.06]">
                    {d?.visits.data.map((v) => (
                      <tr key={v.id} className="hover:bg-[#f4f9f8] transition-colors">
                        <td className="py-3 pr-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-bold text-[#09232d]">{v.page_title || pretty(v.route_name)}</p>
                            {v.is_unique_visitor && <Pill tone="teal">Unique</Pill>}
                          </div>
                        </td>
                        <td className="py-3 pr-3 text-[#475569]">
                          <span className="inline-flex items-center gap-1.5 font-medium">
                            <Globe2 size={12} className="text-[#0d9488]" />
                            {[v.city, v.country].filter(Boolean).join(", ") || "Unknown"}
                          </span>
                          <p className="font-mono text-[10.5px] text-[#94a3b8] mt-0.5">{v.ip_address}</p>
                        </td>
                        <td className="py-3 pr-3 capitalize text-[#475569]">{v.device_type || "—"}</td>
                        <td className="py-3 pr-3 text-[#475569]">{v.browser || "—"}</td>
                        <td className="py-3 text-[#475569] text-right whitespace-nowrap">
                          {formatDateTime(v.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <TablePagination
              result={d?.visits}
              fetching={report.isFetching}
              onPageChange={(page) => setFilters((f) => ({ ...f, page }))}
            />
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
