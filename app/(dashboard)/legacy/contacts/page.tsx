"use client";

import { useEffect, useState } from "react";
import { LegacyDestination } from "@/components/legacy/legacy-destination";
import { Download, Inbox, Loader2, Mail, Phone, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useLegacyAccess } from "@/components/legacy/legacy-access";
import {
  Card,
  DetailField,
  PageHeader,
  Pill,
  StatCard,
  TablePagination,
  dangerButtonClass,
  formatDateTime,
  inputClass,
  secondaryButtonClass,
} from "@/components/legacy/legacy-ui";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { ConfirmActionModal } from "@/components/legacy/confirm-action-modal";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import {
  useBulkDeleteLegacyContacts,
  useDeleteLegacyContact,
  useLegacyContact,
  useLegacyContactStats,
  useLegacyContacts,
} from "@/hooks/use-legacy";
import { exportLegacyContacts, type ContactFilters, type LegacyContact } from "@/lib/api/legacy";
import { MarketingApiError } from "@/lib/api/marketing-engine";

function errorMessage(err: unknown, fallback: string) {
  return err instanceof MarketingApiError ? err.message : fallback;
}

function StatusPill({ status }: { status: string | null }) {
  return status === "draft" ? <Pill tone="amber">Draft</Pill> : <Pill tone="green">Submitted</Pill>;
}

function humanize(key: string) {
  return key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function renderValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  if (Array.isArray(value)) return value.map(renderValue).filter(Boolean).join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export default function LegacyContactsPage() {
  const { canReviewApplications, isAdmin } = useLegacyAccess();
  const [filters, setFilters] = useState<ContactFilters>({ page: 1, per_page: 15 });
  const [searchInput, setSearchInput] = useState("");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [openId, setOpenId] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<{ ids: number[] } | null>(null);
  const [exporting, setExporting] = useState(false);

  const list = useLegacyContacts(filters, canReviewApplications);
  const stats = useLegacyContactStats(canReviewApplications);
  const deleteOne = useDeleteLegacyContact();
  const deleteMany = useBulkDeleteLegacyContacts();

  // Debounced search → filters (and back to page 1).
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((f) => (f.search === (searchInput.trim() || undefined) ? f : { ...f, search: searchInput.trim() || undefined, page: 1 }));
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  if (!canReviewApplications) {
    return <ErrorState title="Admins and supervisors only" description="Contact submissions are restricted to admins and supervisors, as on the old dashboard." />;
  }

  const rows = list.data?.data ?? [];
  // Only rows visible on this page can be selected (stale ids are ignored).
  const selected = selectedIds.filter((id) => rows.some((r) => r.id === id));
  const setSelected = setSelectedIds;
  const allSelected = rows.length > 0 && rows.every((r) => selected.includes(r.id));
  const update = (patch: Partial<ContactFilters>) => setFilters((f) => ({ ...f, ...patch, page: 1 }));

  async function onExport() {
    setExporting(true);
    try {
      await exportLegacyContacts({
        status: filters.status,
        search: filters.search,
        service: filters.service,
        date_from: filters.date_from,
        date_to: filters.date_to,
      });
    } catch (err) {
      toast.error(errorMessage(err, "Export failed."));
    } finally {
      setExporting(false);
    }
  }

  async function onConfirmDelete() {
    if (!confirm) return;
    try {
      if (confirm.ids.length === 1) {
        await deleteOne.mutateAsync(confirm.ids[0]);
        toast.success("Contact submission deleted.");
      } else {
        const result = await deleteMany.mutateAsync(confirm.ids);
        toast.success(result.message);
      }
      if (openId !== null && confirm.ids.includes(openId)) setOpenId(null);
      setSelected([]);
      setConfirm(null);
    } catch (err) {
      toast.error(errorMessage(err, "Delete failed. Nothing was changed."));
    }
  }

  const hasFilters = Boolean(filters.search || filters.status || filters.service || filters.date_from || filters.date_to);

  return (
    <>
      <PageHeader
        title="Contact submissions"
        description="Enquiries sent through the P23 Africa website contact forms, including in-progress drafts."
        actions={
          <button type="button" onClick={onExport} disabled={exporting} className={secondaryButtonClass}>
            {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            Export CSV
          </button>
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="Total" value={stats.data?.total_contacts ?? 0} loading={stats.isLoading} />
        <StatCard label="Submitted" value={stats.data?.total_submitted ?? 0} loading={stats.isLoading} />
        <StatCard label="Drafts" value={stats.data?.total_drafts ?? 0} hint={`${stats.data?.active_drafts ?? 0} active in last 24h`} loading={stats.isLoading} />
        <StatCard label="This month" value={stats.data?.this_month_contacts ?? 0} hint={`${stats.data?.today_contacts ?? 0} today`} loading={stats.isLoading} />
      </div>

      <Card className="p-4">
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-[minmax(240px,1fr)_160px_200px_150px_150px_auto] gap-2 items-center">
          <div className="relative col-span-2 md:col-span-4 xl:col-span-1 min-w-0">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search name, company, email, phone, message…"
              aria-label="Search contacts"
              className={`${inputClass} pl-10`}
            />
          </div>
          <select
            aria-label="Status"
            value={filters.status ?? ""}
            onChange={(e) => update({ status: (e.target.value || undefined) as ContactFilters["status"] })}
            className={inputClass}
          >
            <option value="">All statuses</option>
            <option value="submitted">Submitted</option>
            <option value="draft">Drafts</option>
          </select>
          <select
            aria-label="Service"
            value={filters.service ?? ""}
            onChange={(e) => update({ service: e.target.value || undefined })}
            className={inputClass}
          >
            <option value="">All services</option>
            {(stats.data?.services ?? []).map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <input type="date" aria-label="From date" value={filters.date_from ?? ""} onChange={(e) => update({ date_from: e.target.value || undefined })} className={inputClass} />
          <input type="date" aria-label="To date" value={filters.date_to ?? ""} onChange={(e) => update({ date_to: e.target.value || undefined })} className={inputClass} />
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchInput("");
                setFilters({ page: 1, per_page: filters.per_page });
              }}
              className="text-[12px] font-semibold text-[#17586a] hover:underline whitespace-nowrap px-2 cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        {isAdmin && selected.length > 0 && (
          <div className="mt-3 flex items-center justify-between rounded-2xl bg-[#022228] px-4 py-2.5 text-white">
            <span className="text-[12px] font-semibold">{selected.length} selected</span>
            <button type="button" onClick={() => setConfirm({ ids: selected })} className={dangerButtonClass}>
              <Trash2 size={14} /> Delete selected
            </button>
          </div>
        )}

        <div className="mt-3 overflow-x-auto">
          {list.isError ? (
            <ErrorState title="Could not load contacts" description={errorMessage(list.error, "Please try again.")} onRetry={() => void list.refetch()} />
          ) : list.isLoading ? (
            <div className="space-y-2 py-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-12 rounded-xl bg-gray-50 animate-pulse" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <EmptyState icon={Inbox} title="No contact submissions" description={hasFilters ? "Nothing matches these filters." : "New website enquiries will appear here automatically."} />
          ) : (
            <table className="w-full min-w-[900px] border-separate border-spacing-y-1.5">
              <thead>
                <tr className="text-left text-[12px] text-[#667085]">
                  {isAdmin && (
                    <th className="w-10 px-3">
                      <input
                        type="checkbox"
                        aria-label="Select all on this page"
                        checked={allSelected}
                        onChange={() => setSelected(allSelected ? [] : rows.map((r) => r.id))}
                        className="h-4 w-4 accent-[#17586a]"
                      />
                    </th>
                  )}
                  <th className="font-medium px-3">Name</th>
                  <th className="font-medium px-3">Company</th>
                  <th className="font-medium px-3">Email</th>
                  <th className="font-medium px-3">Services</th>
                  <th className="font-medium px-3">Status</th>
                  <th className="font-medium px-3">Received</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <ContactRow
                    key={c.id}
                    contact={c}
                    selectable={isAdmin}
                    selected={selected.includes(c.id)}
                    onToggle={() => setSelected((ids) => (ids.includes(c.id) ? ids.filter((id) => id !== c.id) : [...ids, c.id]))}
                    onOpen={() => setOpenId(c.id)}
                  />
                ))}
              </tbody>
            </table>
          )}
        </div>

        <TablePagination result={list.data} fetching={list.isFetching} onPageChange={(page) => setFilters((f) => ({ ...f, page }))} />
      </Card>

      <ContactDrawer id={openId} onClose={() => setOpenId(null)} canDelete={isAdmin} onDelete={(id) => setConfirm({ ids: [id] })} />

      <ConfirmActionModal
        isOpen={confirm !== null}
        tone="danger"
        busy={deleteOne.isPending || deleteMany.isPending}
        onClose={() => setConfirm(null)}
        onConfirm={onConfirmDelete}
        title={confirm && confirm.ids.length > 1 ? `Delete ${confirm.ids.length} contact submissions?` : "Delete this contact submission?"}
        description="It will be permanently deleted from the P23 Africa website as well. This cannot be undone."
        confirmLabel="Delete"
      />
    </>
  );
}

function ContactRow({
  contact: c,
  selectable,
  selected,
  onToggle,
  onOpen,
}: {
  contact: LegacyContact;
  selectable: boolean;
  selected: boolean;
  onToggle: () => void;
  onOpen: () => void;
}) {
  return (
    <tr
      onClick={onOpen}
      className={`cursor-pointer transition-colors ${selected ? "bg-[#e6fbf7]" : "bg-[#F9FAFB] hover:bg-[#f2f4f7]"}`}
    >
      {selectable && (
        <td className="px-3 py-3 rounded-l-xl" onClick={(e) => e.stopPropagation()}>
          <input type="checkbox" aria-label={`Select ${c.name ?? c.email ?? c.id}`} checked={selected} onChange={onToggle} className="h-4 w-4 accent-[#17586a]" />
        </td>
      )}
      <td className={`px-3 py-3 text-[13px] text-[#101828] font-semibold ${selectable ? "" : "rounded-l-xl"}`}>{c.name || "—"}</td>
      <td className="px-3 py-3 text-[12px] text-[#475467]">{c.company_name || "—"}</td>
      <td className="px-3 py-3 text-[12px] text-[#475467] max-w-[220px] truncate" title={c.email ?? undefined}>{c.email || "—"}</td>
      <td className="px-3 py-3 text-[12px] text-[#475467] max-w-[240px] truncate" title={c.services.join(", ")}>{c.services.join(", ") || "—"}</td>
      <td className="px-3 py-3"><StatusPill status={c.status} /></td>
      <td className="px-3 py-3 text-[12px] text-[#475467] rounded-r-xl whitespace-nowrap">{formatDateTime(c.created_at)}</td>
    </tr>
  );
}

function ContactDrawer({ id, onClose, canDelete, onDelete }: { id: number | null; onClose: () => void; canDelete: boolean; onDelete: (id: number) => void }) {
  const { data: c, isLoading, isError, error } = useLegacyContact(id);
  const details = Object.entries(c?.project_details ?? {}).filter(([, v]) => renderValue(v) !== "");

  return (
    <SlideOverDrawer
      isOpen={id !== null}
      onClose={onClose}
      widthClassName="max-w-[640px]"
      title={<h2 className="text-[17px] font-semibold truncate">{c?.name || c?.email || "Contact submission"}</h2>}
      subtitle={c ? `${c.company_name ?? "No company"} · #${c.id}` : undefined}
      headerActions={
        canDelete && c ? (
          <button type="button" onClick={() => onDelete(c.id)} className={dangerButtonClass}>
            <Trash2 size={14} /> Delete
          </button>
        ) : null
      }
    >
      <div className="flex-1 overflow-y-auto p-6">
        {id !== null && <LegacyDestination resource="contact_submissions" legacyId={id} />}
        {isLoading && <div className="flex items-center gap-2 text-[13px] text-gray-500"><Loader2 size={14} className="animate-spin" /> Loading…</div>}
        {isError && <ErrorState title="Could not load this submission" description={errorMessage(error, "It may have been deleted.")} />}
        {c && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill status={c.status} />
              <Pill tone="teal">{c.completion_percentage}% complete</Pill>
              {c.locale && <Pill>{c.locale}</Pill>}
              {c.email && (
                <a href={`mailto:${c.email}`} className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#17586a] hover:underline">
                  <Mail size={13} /> Email
                </a>
              )}
              {c.phone && (
                <a href={`tel:${c.country_code ?? ""}${c.phone}`} className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#17586a] hover:underline">
                  <Phone size={13} /> Call
                </a>
              )}
            </div>

            <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-4">
              <DetailField label="Name">{c.name}</DetailField>
              <DetailField label="Company">{c.company_name}</DetailField>
              <DetailField label="Email">{c.email}</DetailField>
              <DetailField label="Phone">{c.phone ? `${c.country_code ?? ""} ${c.phone}`.trim() : null}</DetailField>
              <DetailField label="Budget">{c.budget_range ? `$${c.budget_range.toLocaleString()}` : null}</DetailField>
              <DetailField label="Services">{c.services.join(", ")}</DetailField>
              <DetailField label="Message" wide>{c.message}</DetailField>
            </dl>

            {details.length > 0 && (
              <section>
                <h3 className="text-[13px] font-semibold text-[#101828] mb-3">Project details</h3>
                <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-4 rounded-2xl bg-[#F9FAFB] p-4">
                  {details.map(([key, value]) => (
                    <DetailField key={key} label={humanize(key)} wide={renderValue(value).length > 60}>
                      {renderValue(value)}
                    </DetailField>
                  ))}
                </dl>
              </section>
            )}

            <section>
              <h3 className="text-[13px] font-semibold text-[#101828] mb-3">Activity</h3>
              <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-4">
                <DetailField label="Received">{formatDateTime(c.created_at)}</DetailField>
                <DetailField label="Submitted">{formatDateTime(c.submitted_at)}</DetailField>
                <DetailField label="Confirmation email">{c.email_sent_at ? formatDateTime(c.email_sent_at) : "Not sent"}</DetailField>
                <DetailField label="Last activity">{formatDateTime(c.last_activity_at)}</DetailField>
                <DetailField label="IP address">{c.ip_address}</DetailField>
                <DetailField label="Keystrokes">{c.keystroke_count}</DetailField>
                <DetailField label="Browser" wide>{c.user_agent}</DetailField>
              </dl>
            </section>
          </div>
        )}
      </div>
    </SlideOverDrawer>
  );
}
