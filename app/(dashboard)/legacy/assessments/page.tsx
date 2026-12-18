"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  ClipboardCheck,
  Download,
  Gauge,
  Loader2,
  Mail,
  Phone,
  Rocket,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { LegacyDestination } from "@/components/legacy/legacy-destination";
import { useLegacyAccess } from "@/components/legacy/legacy-access";
import { FinishedIncompleteTabs, IncompleteFormsPanel } from "@/components/legacy/incomplete-forms-panel";
import {
  Card,
  DetailField,
  PageHeader,
  Pill,
  StatCard,
  TablePagination,
  formatDateTime,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  type PillTone,
} from "@/components/legacy/legacy-ui";
import { ghostButtonClass } from "@/components/legacy/legacy-form";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useLegacyAssessment, useLegacyAssessmentStats, useLegacyAssessments } from "@/hooks/use-legacy";
import {
  READINESS_TIERS,
  exportLegacyAssessments,
  type AssessmentFilters,
  type LegacyAssessment,
} from "@/lib/api/legacy";
import { MarketingApiError } from "@/lib/api/marketing-engine";

/** Same colours as the website's result gauge (red, amber, blue, green). */
const TIER_TONE: Record<string, PillTone> = { tier1: "red", tier2: "amber", tier3: "sky", tier4: "green" };
const BAND_TONE: Record<string, PillTone> = { red: "red", amber: "amber", green: "green" };

function errorMessage(err: unknown, fallback: string) {
  return err instanceof MarketingApiError ? err.message : fallback;
}

function scoreLabel(a: Pick<LegacyAssessment, "total_score" | "max_score" | "percentage">): string {
  if (a.total_score === null || !a.max_score) return "—";
  return `${a.total_score}/${a.max_score}${a.percentage !== null ? ` (${a.percentage}%)` : ""}`;
}

function TierPill({ tierId, name }: { tierId: string | null; name: string | null }) {
  if (!name) return <span className="text-[12px] text-[#94a3b8]">—</span>;
  return <Pill tone={TIER_TONE[tierId ?? ""] ?? "slate"}>{name}</Pill>;
}

function initials(name?: string | null, email?: string | null): string {
  const src = (name || email || "?").trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

export default function LegacyAssessmentsPage() {
  const [tab, setTab] = useState<"finished" | "incomplete">("finished");
  const { canReviewApplications } = useLegacyAccess();
  const [filters, setFilters] = useState<AssessmentFilters>({ page: 1, per_page: 20 });
  const [searchInput, setSearchInput] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);

  const list = useLegacyAssessments(filters, canReviewApplications);
  const stats = useLegacyAssessmentStats(canReviewApplications);

  // Debounced search → filters (and back to page 1).
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((f) =>
        f.search === (searchInput.trim() || undefined)
          ? f
          : { ...f, search: searchInput.trim() || undefined, page: 1 },
      );
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  if (!canReviewApplications) {
    return (
      <div className="pt-8">
        <ErrorState
          title="Admins and supervisors only"
          description="Readiness assessments are restricted to admins and supervisors, like the other website applications."
        />
      </div>
    );
  }

  const rows = list.data?.data ?? [];
  const update = (patch: Partial<AssessmentFilters>) => setFilters((f) => ({ ...f, ...patch, page: 1 }));
  const readyCount = (stats.data?.by_tier ?? [])
    .filter((t) => t.id === "tier3" || t.id === "tier4")
    .reduce((sum, t) => sum + t.count, 0);

  async function onExport() {
    setExporting(true);
    try {
      await exportLegacyAssessments({
        tier: filters.tier,
        search: filters.search,
        date_from: filters.date_from,
        date_to: filters.date_to,
      });
    } catch (err) {
      toast.error(errorMessage(err, "Export failed."));
    } finally {
      setExporting(false);
    }
  }

  const hasFilters = Boolean(filters.search || filters.tier || filters.date_from || filters.date_to);

  return (
    <>
      <PageHeader
        eyebrow="P23 AFRICA · APPLICATIONS"
        title="Readiness assessments"
        description="Finished African Market Entry Readiness Assessments from the website. Each one also becomes a CRM lead."
        actions={
          tab === "finished" ? (
            <button type="button" onClick={onExport} disabled={exporting} className={secondaryButtonClass}>
              {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
              Export CSV
            </button>
          ) : undefined
        }
      />

      <FinishedIncompleteTabs value={tab} onChange={setTab} />

      {tab === "incomplete" ? (
        <IncompleteFormsPanel form="assessments" />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <StatCard
              variant="hero"
              icon={ClipboardCheck}
              label="Assessments"
              value={(stats.data?.total ?? 0).toLocaleString()}
              hint={`${stats.data?.today ?? 0} today`}
              loading={stats.isLoading}
            />
            <StatCard
              variant="dark"
              icon={Gauge}
              label="Average score"
              value={stats.data?.average_percentage != null ? `${stats.data.average_percentage}%` : "—"}
              hint="Of the maximum score"
              loading={stats.isLoading}
            />
            <StatCard
              variant="amber"
              icon={Rocket}
              label="Market-ready"
              value={readyCount.toLocaleString()}
              hint="Almost Market-Ready or Ready to Execute"
              loading={stats.isLoading}
            />
            <StatCard
              variant="violet"
              icon={CalendarDays}
              label="This month"
              value={(stats.data?.this_month ?? 0).toLocaleString()}
              hint={`${stats.data?.this_week ?? 0} this week`}
              loading={stats.isLoading}
            />
          </div>

          <Card className="p-4 sm:p-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 xl:grid-cols-[minmax(240px,1fr)_210px_150px_150px_auto] gap-2.5 items-center pb-4 border-b border-[#09232d]/[0.07]">
              <div className="relative sm:col-span-2 md:col-span-4 xl:col-span-1 min-w-0">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748b]" size={15} />
                <input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search name, company, email, industry, risk…"
                  aria-label="Search assessments"
                  className={`${inputClass} pl-10`}
                />
              </div>
              <SearchableSelect
                aria-label="Tier"
                value={filters.tier ?? ""}
                onChange={(value) => update({ tier: (value || undefined) as AssessmentFilters["tier"] })}
                options={[
                  { value: "", label: "All tiers" },
                  ...READINESS_TIERS.map((t) => ({ value: t.id, label: t.name })),
                ]}
                className={inputClass}
              />
              <input
                type="date"
                aria-label="From date"
                value={filters.date_from ?? ""}
                onChange={(e) => update({ date_from: e.target.value || undefined })}
                className={inputClass}
              />
              <input
                type="date"
                aria-label="To date"
                value={filters.date_to ?? ""}
                onChange={(e) => update({ date_to: e.target.value || undefined })}
                className={inputClass}
              />
              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput("");
                    setFilters({ page: 1, per_page: filters.per_page });
                  }}
                  className="text-[12px] font-bold text-[#0d9488] hover:underline whitespace-nowrap px-2 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="mt-3 overflow-x-auto">
              {list.isError ? (
                <ErrorState
                  title="Could not load assessments"
                  description={errorMessage(list.error, "Please try again.")}
                  onRetry={() => void list.refetch()}
                />
              ) : list.isLoading ? (
                <div className="space-y-2 py-2">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="h-14 rounded-2xl bg-slate-100 animate-pulse" />
                  ))}
                </div>
              ) : rows.length === 0 ? (
                <EmptyState
                  icon={ClipboardCheck}
                  title="No readiness assessments"
                  description={hasFilters ? "Nothing matches these filters." : "Finished assessments from the website will appear here automatically."}
                />
              ) : (
                <table className="w-full min-w-[960px] border-collapse">
                  <thead>
                    <tr className="border-b border-[#09232d]/[0.07] text-left">
                      <th className="py-3 px-3">Name</th>
                      <th className="py-3 px-3">Company</th>
                      <th className="py-3 px-3">Score</th>
                      <th className="py-3 px-3">Tier</th>
                      <th className="py-3 px-3">Biggest risk</th>
                      <th className="py-3 px-3 text-right">Received</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#09232d]/[0.06]">
                    {rows.map((a) => (
                      <tr key={a.id} onClick={() => setOpenId(a.id)} className="cursor-pointer transition-colors hover:bg-[#f4f9f8]">
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-[11px] font-bold text-sky-700">
                              {initials(a.full_name, a.email)}
                            </span>
                            <div className="min-w-0">
                              <div className="text-[13px] font-bold text-[#09232d] truncate">{a.full_name || "—"}</div>
                              <div className="text-[11.5px] text-[#64748b] truncate max-w-[220px]" title={a.email ?? undefined}>
                                {a.email || "—"}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-[12.5px] text-[#475569]">{a.company_name || "—"}</td>
                        <td className="px-3 py-3 text-[12.5px] font-semibold text-[#09232d] whitespace-nowrap">{scoreLabel(a)}</td>
                        <td className="px-3 py-3">
                          <TierPill tierId={a.tier_id} name={a.tier_name} />
                        </td>
                        <td className="px-3 py-3 text-[12.5px] text-[#475569] max-w-[240px] truncate" title={a.biggest_risk_category ?? undefined}>
                          {a.biggest_risk_category || "—"}
                        </td>
                        <td className="px-3 py-3 text-[12px] text-[#475569] text-right whitespace-nowrap">
                          {formatDateTime(a.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <TablePagination
              result={list.data}
              fetching={list.isFetching}
              onPageChange={(page) => setFilters((f) => ({ ...f, page }))}
            />
          </Card>

          <AssessmentDrawer id={openId} onClose={() => setOpenId(null)} />
        </>
      )}
    </>
  );
}

function AssessmentDrawer({ id, onClose }: { id: number | null; onClose: () => void }) {
  const { data: a, isLoading, isError, error } = useLegacyAssessment(id);
  const categories = (a?.category_scores ?? []).filter((c): c is NonNullable<typeof c> => c !== null);

  return (
    <SlideOverDrawer
      isOpen={id !== null}
      onClose={onClose}
      widthClassName="max-w-[660px]"
      eyebrow="P23 Africa · Readiness assessment"
      title={<h2 className="text-[17px] font-bold text-white truncate">{a?.full_name || a?.email || "Readiness assessment"}</h2>}
      subtitle={a ? `${a.company_name ?? "No company"} · #${a.id}` : undefined}
      footer={
        a ? (
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <TierPill tierId={a.tier_id} name={a.tier_name} />
            <div className="flex flex-wrap items-center gap-2">
              {a.phone && (
                <a href={`tel:${a.phone}`} className={ghostButtonClass}>
                  <Phone size={13} /> Call
                </a>
              )}
              {a.email && (
                <a href={`mailto:${a.email}`} className={primaryButtonClass}>
                  <Mail size={13} /> Email contact
                </a>
              )}
              <button type="button" onClick={onClose} className={ghostButtonClass}>
                Close
              </button>
            </div>
          </div>
        ) : undefined
      }
    >
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain legacy-scroll p-5 sm:p-6">
        {id !== null && <LegacyDestination resource="quiz_submissions" legacyId={id} />}
        {isLoading && (
          <div className="flex items-center gap-2 text-[13px] text-[#64748b]">
            <Loader2 size={14} className="animate-spin text-[#0d9488]" /> Loading…
          </div>
        )}
        {isError && (
          <ErrorState title="Could not load this assessment" description={errorMessage(error, "It may have been deleted.")} />
        )}
        {a && (
          <div className="space-y-4">
            <section
              className="rounded-2xl border border-[#2ae9c9]/40 p-5"
              style={{ background: "linear-gradient(135deg, #ecfdf9 0%, #d4faf0 100%)" }}
            >
              <h3 className="text-[12px] font-bold uppercase tracking-wider text-[#0d6e6e] mb-3.5">Result</h3>
              <dl className="grid sm:grid-cols-3 gap-x-6 gap-y-4">
                <DetailField label="Score">{scoreLabel(a)}</DetailField>
                <DetailField label="Tier">
                  <TierPill tierId={a.tier_id} name={a.tier_name} />
                </DetailField>
                <DetailField label="Category 5">{a.cat5_na ? "Not applicable" : "Scored"}</DetailField>
                <DetailField label="Biggest risk" wide>
                  {a.biggest_risk_category ? (
                    <span className="inline-flex items-center gap-1.5">
                      <AlertTriangle size={13} className="text-rose-600" /> {a.biggest_risk_category}
                    </span>
                  ) : (
                    "No priority gap"
                  )}
                </DetailField>
              </dl>
            </section>

            {categories.length > 0 && (
              <section className="rounded-2xl border border-[#09232d]/[0.08] bg-white p-5 shadow-xs">
                <h3 className="text-[12px] font-bold uppercase tracking-wider text-[#0d6e6e] mb-3.5">Categories</h3>
                <ul className="space-y-2.5">
                  {categories.map((c, i) => (
                    <li key={c.id ?? i} className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[#09232d]">{c.title}</div>
                        {c.next_step && <div className="text-[12px] text-[#64748b]">{c.next_step}</div>}
                      </div>
                      <Pill tone={BAND_TONE[c.band ?? ""] ?? "slate"}>{c.score !== null ? `${c.score}/6` : "—"}</Pill>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="rounded-2xl border border-[#09232d]/[0.08] bg-white p-5 shadow-xs">
              <h3 className="text-[12px] font-bold uppercase tracking-wider text-[#0d6e6e] mb-3.5">Business profile</h3>
              <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-4">
                <DetailField label="Name">{a.full_name}</DetailField>
                <DetailField label="Company">{a.company_name}</DetailField>
                <DetailField label="Email">{a.email}</DetailField>
                <DetailField label="Phone">{a.phone}</DetailField>
                <DetailField label="Role">{a.role}</DetailField>
                <DetailField label="Industry">{a.industry}</DetailField>
                <DetailField label="Website">{a.website}</DetailField>
                <DetailField label="Target markets">{a.target_markets.join(", ")}</DetailField>
                <DetailField label="Expansion plans" wide>
                  {a.expansion_plans}
                </DetailField>
              </dl>
            </section>

            <section className="rounded-2xl border border-[#09232d]/[0.08] bg-white p-5 shadow-xs">
              <h3 className="text-[12px] font-bold uppercase tracking-wider text-[#64748b] mb-3.5">Metadata</h3>
              <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-4">
                <DetailField label="Received">{formatDateTime(a.created_at)}</DetailField>
                <DetailField label="Language">{a.locale?.toUpperCase()}</DetailField>
                <DetailField label="Visitor id">{a.visitor_id}</DetailField>
                <DetailField label="Visit session">{a.visit_session_id}</DetailField>
                <DetailField label="IP address">{a.ip_address}</DetailField>
                <DetailField label="Browser" wide>
                  {a.user_agent}
                </DetailField>
              </dl>
            </section>
          </div>
        )}
      </div>
    </SlideOverDrawer>
  );
}
