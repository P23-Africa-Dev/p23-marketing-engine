"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Clock,
  Download,
  Hourglass,
  Loader2,
  Mail,
  MailCheck,
  Phone,
  Search,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import {
  Card,
  DetailField,
  Pill,
  StatCard,
  TablePagination,
  formatDateTime,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  timeAgo,
} from "@/components/legacy/legacy-ui";
import { ghostButtonClass } from "@/components/legacy/legacy-form";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  useIncompleteForm,
  useIncompleteForms,
  useIncompleteStats,
} from "@/hooks/use-legacy";
import {
  exportIncompleteForms,
  type IncompleteFilters,
  type IncompleteForm,
  type IncompleteFormRow,
} from "@/lib/api/legacy";
import { MarketingApiError } from "@/lib/api/marketing-engine";

const COPY: Record<IncompleteForm, { noun: string; empty: string }> = {
  assessments: {
    noun: "assessments",
    empty:
      "Readiness assessments people start but don't finish will appear here.",
  },
  contacts: {
    noun: "contact forms",
    empty: "Contact forms people start but don't send will appear here.",
  },
};

function errorMessage(err: unknown, fallback: string) {
  return err instanceof MarketingApiError ? err.message : fallback;
}

function StepProgress({ row }: { row: IncompleteFormRow }) {
  const pct = Math.round(
    (Math.max(0, row.reachedStep) / Math.max(1, row.totalSteps)) * 100,
  );
  return (
    <div className="min-w-[120px]">
      <div className="text-[12px] font-semibold text-[#09232d]">
        Step {row.reachedStep || 1} of {row.totalSteps}
        {row.questionsAnswered ? (
          <span className="font-normal text-[#64748b]">
            {" "}
            · {row.questionsAnswered}/14 answered
          </span>
        ) : null}
      </div>
      <div
        className="mt-1 h-1.5 rounded-full bg-slate-100 overflow-hidden"
        aria-hidden
      >
        <div
          className="h-full rounded-full bg-[#0d9488]"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function StatusPill({ row }: { row: IncompleteFormRow }) {
  if (row.status === "submitted") return <Pill tone="green">Finished</Pill>;
  if (row.lead) return <Pill tone="violet">Lead created</Pill>;
  if (!row.email) return <Pill tone="slate">No email yet</Pill>;
  return <Pill tone="amber">In progress</Pill>;
}

/**
 * The Incomplete tab of Readiness assessments and Contact submissions:
 * forms started on the website but not finished, mirrored step by step.
 */
export function IncompleteFormsPanel({ form }: { form: IncompleteForm }) {
  const [filters, setFilters] = useState<IncompleteFilters>({
    page: 1,
    per_page: 20,
    status: "in_progress",
  });
  const [searchInput, setSearchInput] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);
  const list = useIncompleteForms(form, filters);
  const stats = useIncompleteStats(form);
  const rows = list.data?.data ?? [];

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

  async function onExport() {
    setExporting(true);
    try {
      await exportIncompleteForms(form, {
        search: filters.search,
        status: filters.status,
      });
    } catch (err) {
      toast.error(errorMessage(err, "Export failed."));
    } finally {
      setExporting(false);
    }
  }

  const hours = stats.data?.abandon_hours ?? 24;

  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          variant="hero"
          icon={Hourglass}
          label="Unfinished"
          value={(stats.data?.in_progress ?? 0).toLocaleString()}
          hint={`${stats.data?.this_week ?? 0} started this week`}
          loading={stats.isLoading}
        />
        <StatCard
          variant="dark"
          icon={Mail}
          label="With an email"
          value={(stats.data?.with_email ?? 0).toLocaleString()}
          hint="Can be followed up"
          loading={stats.isLoading}
        />
        <StatCard
          variant="amber"
          icon={UserPlus}
          label="Became leads"
          value={(stats.data?.became_leads ?? 0).toLocaleString()}
          hint={`After ${hours}h without activity`}
          loading={stats.isLoading}
        />
        <StatCard
          variant="violet"
          icon={Clock}
          label="Lead after"
          value={`${hours}h`}
          hint="Change in Settings › Business rules"
          loading={stats.isLoading}
        />
      </div>

      <Card className="p-4 sm:p-5">
        <div className="grid grid-cols-1 sm:grid-cols-[minmax(240px,1fr)_200px_auto] gap-2.5 items-center pb-4 border-b border-[#09232d]/[0.07]">
          <div className="relative min-w-0">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748b]"
              size={15}
            />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search name, email, company…"
              aria-label={`Search unfinished ${COPY[form].noun}`}
              className={`${inputClass} pl-10`}
            />
          </div>
          <SearchableSelect
            aria-label="Status"
            value={filters.status ?? "in_progress"}
            onChange={(value) =>
              setFilters((f) => ({
                ...f,
                status: (value || "in_progress") as IncompleteFilters["status"],
                page: 1,
              }))
            }
            options={[
              { value: "in_progress", label: "Not finished" },
              { value: "submitted", label: "Finished later" },
              { value: "all", label: "All" },
            ]}
            className={inputClass}
          />
          <button
            type="button"
            onClick={onExport}
            disabled={exporting}
            className={secondaryButtonClass}
          >
            {exporting ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Download size={14} />
            )}
            Export CSV
          </button>
        </div>

        <div className="mt-3 overflow-x-auto">
          {list.isError ? (
            <ErrorState
              title={`Could not load unfinished ${COPY[form].noun}`}
              description={errorMessage(list.error, "Please try again.")}
              onRetry={() => void list.refetch()}
            />
          ) : list.isLoading ? (
            <div className="space-y-2 py-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className="h-14 rounded-2xl bg-slate-100 animate-pulse"
                />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <EmptyState
              icon={Hourglass}
              title={`No unfinished ${COPY[form].noun}`}
              description={
                filters.search
                  ? "Nothing matches this search."
                  : COPY[form].empty
              }
            />
          ) : (
            <table className="w-full min-w-[900px] border-collapse">
              <thead>
                <tr className="border-b border-[#09232d]/[0.07] text-left">
                  <th className="py-3 px-3">Name</th>
                  <th className="py-3 px-3">Company</th>
                  <th className="py-3 px-3">Progress</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">CRM lead</th>
                  <th className="py-3 px-3 text-right">Last activity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#09232d]/[0.06]">
                {rows.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => setOpenId(r.id)}
                    className="cursor-pointer transition-colors hover:bg-[#f4f9f8]"
                  >
                    <td className="px-3 py-3">
                      <div className="text-[13px] font-bold text-[#09232d] truncate max-w-[220px]">
                        {r.name || "—"}
                      </div>
                      <div className="text-[11.5px] text-[#64748b] truncate max-w-[220px]">
                        {r.email || "No email yet"}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-[12.5px] text-[#475569]">
                      {r.company || "—"}
                    </td>
                    <td className="px-3 py-3">
                      <StepProgress row={r} />
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusPill row={r} />
                        {r.followedUpAt && (
                          <Pill tone="sky">
                            <MailCheck size={11} /> Followed up
                          </Pill>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-[12.5px]">
                      {r.lead ? (
                        <Link
                          href={`/crm/leads/${r.lead.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="font-semibold text-[#0d9488] hover:underline"
                        >
                          Open lead
                        </Link>
                      ) : (
                        <span className="text-[#94a3b8]">—</span>
                      )}
                    </td>
                    <td
                      className="px-3 py-3 text-[12px] text-[#475569] text-right whitespace-nowrap"
                      title={formatDateTime(r.lastActivityAt)}
                    >
                      {timeAgo(r.lastActivityAt)}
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

      <IncompleteDrawer
        form={form}
        id={openId}
        onClose={() => setOpenId(null)}
      />
    </>
  );
}

function IncompleteDrawer({
  form,
  id,
  onClose,
}: {
  form: IncompleteForm;
  id: number | null;
  onClose: () => void;
}) {
  const { data: r, isLoading, isError, error } = useIncompleteForm(form, id);
  const label =
    form === "assessments"
      ? "Unfinished readiness assessment"
      : "Unfinished contact form";

  return (
    <SlideOverDrawer
      isOpen={id !== null}
      onClose={onClose}
      widthClassName="max-w-[600px]"
      eyebrow={`P23 Africa · ${label}`}
      title={
        <h2 className="text-[17px] font-bold text-white truncate">
          {r?.name || r?.email || label}
        </h2>
      }
      subtitle={r ? `${r.company ?? "No company"} · #${r.id}` : undefined}
      footer={
        r ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {r.lead && (
              <Link
                href={`/crm/leads/${r.lead.id}`}
                className={ghostButtonClass}
              >
                <UserPlus size={13} /> Open CRM lead
              </Link>
            )}
            {r.phone && (
              <a
                href={`tel:${r.phone.replace(/\s+/g, "")}`}
                className={ghostButtonClass}
              >
                <Phone size={13} /> Call
              </a>
            )}
            {r.email && (
              <a href={`mailto:${r.email}`} className={primaryButtonClass}>
                <Mail size={13} /> Email
              </a>
            )}
          </div>
        ) : undefined
      }
    >
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain legacy-scroll p-5 sm:p-6">
        {isLoading && (
          <div className="flex items-center gap-2 text-[13px] text-[#64748b]">
            <Loader2 size={14} className="animate-spin text-[#0d9488]" />{" "}
            Loading…
          </div>
        )}
        {isError && (
          <ErrorState
            title="Could not load this form"
            description={errorMessage(error, "It may have been deleted.")}
          />
        )}
        {r && (
          <div className="space-y-4">
            <section className="rounded-2xl border border-[#09232d]/[0.08] bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between gap-3 mb-3.5">
                <StepProgress row={r} />
                <StatusPill row={r} />
              </div>
              <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-4">
                <DetailField label="Name">{r.name}</DetailField>
                <DetailField label="Company">{r.company}</DetailField>
                <DetailField label="Email">{r.email}</DetailField>
                <DetailField label="Phone">{r.phone}</DetailField>
                <DetailField label="Started">
                  {formatDateTime(r.startedAt)}
                </DetailField>
                <DetailField label="Last activity">
                  {formatDateTime(r.lastActivityAt)}
                </DetailField>
                {r.followedUpAt && (
                  <DetailField label="Followed up on the website">
                    {formatDateTime(r.followedUpAt)}
                  </DetailField>
                )}
              </dl>
            </section>
            {(r.fields ?? []).length > 0 && (
              <section className="rounded-2xl border border-[#09232d]/[0.08] bg-white p-5 shadow-xs">
                <h3 className="text-[12px] font-bold uppercase tracking-wider text-[#0d6e6e] mb-3.5">
                  What they filled in
                </h3>
                <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-4">
                  {(r.fields ?? []).map((f) => (
                    <DetailField
                      key={f.label}
                      label={f.label}
                      wide={f.value.length > 60}
                    >
                      {f.value}
                    </DetailField>
                  ))}
                </dl>
              </section>
            )}
          </div>
        )}
      </div>
    </SlideOverDrawer>
  );
}

/** Finished / Incomplete switch shown under the page header. */
export function FinishedIncompleteTabs({
  value,
  onChange,
}: {
  value: "finished" | "incomplete";
  onChange: (v: "finished" | "incomplete") => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Finished or incomplete"
      className="inline-flex rounded-2xl border border-[#09232d]/[0.08] bg-white p-1 shadow-xs"
    >
      {(["finished", "incomplete"] as const).map((v) => (
        <button
          key={v}
          type="button"
          role="tab"
          aria-selected={value === v}
          onClick={() => onChange(v)}
          className={`rounded-xl px-4 py-1.5 text-[12.5px] font-bold transition-colors cursor-pointer ${
            value === v
              ? "bg-[#09232d] text-white"
              : "text-[#475569] hover:bg-[#f4f9f8]"
          }`}
        >
          {v === "finished" ? "Finished" : "Incomplete"}
        </button>
      ))}
    </div>
  );
}
