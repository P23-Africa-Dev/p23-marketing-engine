"use client";

import { useState } from "react";
import {
  BookOpen,
  Check,
  CheckCircle2,
  Download,
  Loader2,
  MailWarning,
  Pencil,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useLegacyAccess } from "@/components/legacy/legacy-access";
import {
  Card,
  PageHeader,
  Pill,
  StatCard,
  TablePagination,
  formatDateTime,
  inputClass,
  primaryButtonClass,
} from "@/components/legacy/legacy-ui";
import { SearchBox, SegmentedTabs, ghostButtonClass, useDebounced } from "@/components/legacy/legacy-form";
import { ConfirmActionModal } from "@/components/legacy/confirm-action-modal";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import {
  useDeleteLegacyEbook,
  useLegacyEbooks,
  useLegacyEbookStats,
  useResendLegacySalesBookPending,
  useUpdateLegacySalesBookPhone,
} from "@/hooks/use-legacy-modules";
import {
  EBOOK_TYPES,
  exportLegacyEbooks,
  type EbookDownload,
  type EbookFilters,
  type EbookType,
} from "@/lib/api/legacy-modules";
import { MarketingApiError } from "@/lib/api/marketing-engine";

const errorMessage = (err: unknown, fallback: string) => (err instanceof MarketingApiError ? err.message : fallback);
const money = (n: number | null | undefined) =>
  n === null || n === undefined
    ? "—"
    : `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function initials(name?: string | null, email?: string | null): string {
  const src = (name || email || "?").trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

export default function EbooksPage() {
  const { canReviewApplications } = useLegacyAccess();
  const stats = useLegacyEbookStats();
  const types = EBOOK_TYPES.filter((t) => !t.restricted || canReviewApplications);
  const [type, setType] = useState<EbookType>("playbook");
  const [filters, setFilters] = useState<EbookFilters>({ page: 1, per_page: 20, status: "" });
  const [search, setSearch] = useState("");
  const debounced = useDebounced(search.trim());
  const query = { ...filters, search: debounced || undefined };
  const list = useLegacyEbooks(type, query);
  const [deleting, setDeleting] = useState<EbookDownload | null>(null);
  const [confirmResend, setConfirmResend] = useState(false);
  const remove = useDeleteLegacyEbook();
  const resend = useResendLegacySalesBookPending();
  const rows = list.data?.data ?? [];

  const counts: Record<EbookType, number | undefined> = {
    playbook: stats.data?.playbook_downloads,
    "sales-book": stats.data?.sales_book_downloads,
    "ultimate-funding": stats.data?.ultimate_funding_downloads,
  };
  const statusOptions: Array<{ value: NonNullable<EbookFilters["status"]>; label: string }> = [
    { value: "", label: "All" },
    ...(type === "ultimate-funding"
      ? [
          { value: "paid" as const, label: "Paid" },
          { value: "unpaid" as const, label: "Unpaid" },
        ]
      : []),
    { value: "email_sent", label: "Email sent" },
    { value: "email_pending", label: "Email pending" },
  ];

  return (
    <>
      <PageHeader
        eyebrow="P23 AFRICA · LEAD MAGNETS"
        title="Ebook downloads"
        description="People who downloaded the P23 Africa playbooks, readiness guides and paid funding guides."
        actions={
          <button
            type="button"
            disabled={resend.isPending || !stats.data?.sales_book_pending_emails}
            onClick={() => setConfirmResend(true)}
            className={primaryButtonClass}
          >
            {resend.isPending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            <span>Resend pending guide emails</span>
            {!!stats.data?.sales_book_pending_emails && (
              <span className="rounded-full bg-[#022228] px-2 py-0.5 text-[10px] font-bold text-[#2ae9c9]">
                {stats.data.sales_book_pending_emails}
              </span>
            )}
          </button>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          variant="hero"
          icon={Download}
          label="Total downloads"
          value={(stats.data?.total_downloads ?? 0).toLocaleString()}
          hint="Across all guides"
          loading={stats.isLoading}
        />
        <StatCard
          variant="dark"
          icon={BookOpen}
          label="Founders playbook"
          value={(stats.data?.playbook_downloads ?? 0).toLocaleString()}
          hint="Free downloads"
          loading={stats.isLoading}
        />
        <StatCard
          variant="amber"
          icon={MailWarning}
          label="Funding readiness"
          value={(stats.data?.sales_book_downloads ?? 0).toLocaleString()}
          loading={stats.isLoading}
          hint={stats.data ? `${stats.data.sales_book_pending_emails} email(s) pending` : undefined}
        />
        <StatCard
          variant="violet"
          icon={Sparkles}
          label="Ultimate funding"
          value={(stats.data?.ultimate_funding_downloads ?? 0).toLocaleString()}
          loading={stats.isLoading}
          hint={
            stats.data
              ? `${stats.data.ultimate_funding_paid} paid · ${money(stats.data.total_revenue)} revenue`
              : undefined
          }
        />
      </div>

      <Card className="p-4 sm:p-5">
        <div className="flex flex-col xl:flex-row gap-3 xl:items-center justify-between pb-4 border-b border-[#09232d]/[0.07]">
          <SegmentedTabs
            label="Ebook"
            value={type}
            onChange={(t) => {
              setType(t);
              setFilters((f) => ({ ...f, status: "", page: 1 }));
            }}
            tabs={types.map((t) => ({ value: t.value, label: t.label, count: counts[t.value] }))}
          />
          <div className="flex flex-col sm:flex-row gap-2 xl:w-[560px]">
            <SearchBox
              value={search}
              onChange={(s) => {
                setSearch(s);
                setFilters((f) => ({ ...f, page: 1 }));
              }}
              placeholder="Search name, email, company…"
              label="Search downloads"
            />
            <select
              aria-label="Status"
              value={filters.status ?? ""}
              onChange={(e) =>
                setFilters((f) => ({ ...f, status: e.target.value as EbookFilters["status"], page: 1 }))
              }
              className={`${inputClass} sm:w-40`}
            >
              {statusOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() =>
                exportLegacyEbooks(type, query).catch((err) => toast.error(errorMessage(err, "Export failed.")))
              }
              className={ghostButtonClass}
            >
              <Download size={13} /> CSV
            </button>
          </div>
        </div>

        <div className="mt-3 overflow-x-auto">
          {list.isError ? (
            <ErrorState
              title="Could not load downloads"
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
            <EmptyState icon={Download} title="No downloads" description="Nothing matches these filters." />
          ) : (
            <table className="w-full min-w-[820px] border-collapse">
              <thead>
                <tr className="border-b border-[#09232d]/[0.07] text-left">
                  <th className="py-3 px-3">Person</th>
                  <th className="py-3 px-3">Company</th>
                  {type === "sales-book" && <th className="py-3 px-3">Phone</th>}
                  {type === "ultimate-funding" && (
                    <>
                      <th className="py-3 px-3">Country</th>
                      <th className="py-3 px-3">Payment</th>
                    </>
                  )}
                  <th className="py-3 px-3">Guide email</th>
                  <th className="py-3 px-3">Downloaded</th>
                  <th className="py-3 px-3 text-right" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#09232d]/[0.06]">
                {rows.map((d) => (
                  <tr key={d.id} className="hover:bg-[#f4f9f8] transition-colors">
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e6fbf7] text-[11px] font-bold text-[#0b6b5c]">
                          {initials(d.name, d.email)}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[13px] font-bold text-[#09232d] truncate">{d.name || "—"}</p>
                          <p className="text-[11px] text-[#64748b] truncate">{d.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-[12.5px] text-[#475569]">{d.company || "—"}</td>
                    {type === "sales-book" && (
                      <td className="px-3 py-3">
                        <PhoneCell download={d} />
                      </td>
                    )}
                    {type === "ultimate-funding" && (
                      <>
                        <td className="px-3 py-3 text-[12.5px] text-[#475569]">{d.country || "—"}</td>
                        <td className="px-3 py-3 text-[12px]">
                          {d.payment_completed ? (
                            <Pill tone="green">Paid {money(d.amount_paid)}</Pill>
                          ) : (
                            <Pill tone="amber">{d.payment_status || "Unpaid"}</Pill>
                          )}
                          {d.payment_reference && (
                            <p className="mt-0.5 text-[10px] font-mono text-[#94a3b8]">{d.payment_reference}</p>
                          )}
                        </td>
                      </>
                    )}
                    <td className="px-3 py-3 text-[12px]">
                      {d.email_sent_at ? (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                          <CheckCircle2 size={12} /> {formatDateTime(d.email_sent_at)}
                        </span>
                      ) : (
                        <Pill tone="amber">
                          <MailWarning size={11} /> Pending
                        </Pill>
                      )}
                    </td>
                    <td className="px-3 py-3 text-[12px] text-[#475569] whitespace-nowrap">
                      {formatDateTime(d.created_at)}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <button
                        type="button"
                        aria-label={`Delete ${d.email}`}
                        onClick={() => setDeleting(d)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[#64748b] hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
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

      <ConfirmActionModal
        isOpen={deleting !== null}
        tone="danger"
        title="Delete this download record?"
        description={`The record for ${deleting?.email ?? "this person"} will be deleted from the P23 Africa website. This cannot be undone.`}
        confirmLabel="Delete"
        busy={remove.isPending}
        onClose={() => !remove.isPending && setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          try {
            toast.success((await remove.mutateAsync({ type, id: deleting.id })).message);
            setDeleting(null);
          } catch (err) {
            toast.error(errorMessage(err, "Could not delete the record."));
          }
        }}
      />
      <ConfirmActionModal
        isOpen={confirmResend}
        tone="positive"
        title="Resend the funding readiness guide?"
        description={`${stats.data?.sales_book_pending_emails ?? 0} person(s) never received their guide email. The P23 Africa website will email it to them now.`}
        confirmLabel="Send emails"
        busy={resend.isPending}
        onClose={() => !resend.isPending && setConfirmResend(false)}
        onConfirm={async () => {
          try {
            const result = await resend.mutateAsync(undefined);
            if (result.data.failed_count > 0) toast.warning(result.message);
            else toast.success(result.message);
            setConfirmResend(false);
          } catch (err) {
            toast.error(errorMessage(err, "Could not resend the emails."));
          }
        }}
      />
    </>
  );
}

function PhoneCell({ download }: { download: EbookDownload }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(download.phone ?? "");
  const update = useUpdateLegacySalesBookPhone();

  if (!editing) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[12px] text-[#475569]">
        {download.phone || "—"}
        <button
          type="button"
          aria-label="Edit phone"
          onClick={() => {
            setValue(download.phone ?? "");
            setEditing(true);
          }}
          className="rounded-full p-1 text-[#94a3b8] hover:bg-[#e6fbf7] hover:text-[#0b6b5c] transition-colors cursor-pointer"
        >
          <Pencil size={12} />
        </button>
      </span>
    );
  }

  async function save() {
    try {
      toast.success((await update.mutateAsync({ id: download.id, phone: value.trim() })).message);
      setEditing(false);
    } catch (err) {
      toast.error(errorMessage(err, "Could not update the phone number."));
    }
  }

  return (
    <span className="inline-flex items-center gap-1">
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        maxLength={50}
        aria-label="Phone number"
        className="w-36 rounded-full border border-[#09232d]/15 bg-white px-3 py-1 text-[12px] text-[#09232d] outline-none focus:border-[#0d9488] focus:ring-2 focus:ring-[#2ae9c9]/35"
        autoFocus
        onKeyDown={(e) => e.key === "Enter" && void save()}
      />
      <button
        type="button"
        aria-label="Save phone"
        disabled={update.isPending || !value.trim()}
        onClick={save}
        className="rounded-full p-1 text-emerald-700 hover:bg-emerald-50 disabled:opacity-40 cursor-pointer"
      >
        {update.isPending ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
      </button>
      <button
        type="button"
        aria-label="Cancel"
        onClick={() => setEditing(false)}
        className="rounded-full p-1 text-[#94a3b8] hover:bg-slate-100 cursor-pointer"
      >
        <X size={13} />
      </button>
    </span>
  );
}
