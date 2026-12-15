"use client";

import { Suspense, useEffect, useState } from "react";
import { LegacyDestination } from "@/components/legacy/legacy-destination";
import { useSearchParams } from "next/navigation";
import { Award, Check, ExternalLink, Loader2, Network, Search, Trash2, X } from "lucide-react";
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
  primaryButtonClass,
  type PillTone,
} from "@/components/legacy/legacy-ui";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { ConfirmActionModal, type ConfirmTone } from "@/components/legacy/confirm-action-modal";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import {
  useApproveLegacyBrn,
  useDeclineLegacyBrn,
  useDeleteLegacyBrn,
  useLegacyBrn,
  useLegacyBrnList,
  useLegacyBrnStats,
} from "@/hooks/use-legacy";
import { BRN_TIERS, type BrnFilters, type BrnStatus, type BrnTier, type LegacyBrn } from "@/lib/api/legacy";
import { MarketingApiError } from "@/lib/api/marketing-engine";

const STATUS_TONE: Record<string, PillTone> = { pending: "amber", approved: "green", declined: "red" };
const TIER_TONE: Record<BrnTier, PillTone> = { silver: "slate", gold: "gold", platinum: "violet" };

function errorMessage(err: unknown, fallback: string) {
  return err instanceof MarketingApiError ? err.message : fallback;
}

function StatusPill({ status }: { status: string | null }) {
  const s = status || "pending";
  return <Pill tone={STATUS_TONE[s] ?? "slate"} capitalize>{s}</Pill>;
}

function TierPill({ tier }: { tier: BrnTier | null }) {
  if (!tier) return <span className="text-[12px] text-gray-400">—</span>;
  return (
    <Pill tone={TIER_TONE[tier]} capitalize>
      <Award size={11} /> {tier}
    </Pill>
  );
}

function isStatus(value: string | null): value is BrnStatus {
  return value === "pending" || value === "approved" || value === "declined";
}

export default function LegacyBrnPage() {
  return (
    <Suspense fallback={null}>
      <BrnWorkspace />
    </Suspense>
  );
}

function BrnWorkspace() {
  const { canReviewApplications } = useLegacyAccess();
  const searchParams = useSearchParams();
  const initialStatus = searchParams.get("status");
  const [filters, setFilters] = useState<BrnFilters>({ page: 1, per_page: 20, status: isStatus(initialStatus) ? initialStatus : "" });
  const [searchInput, setSearchInput] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);

  const list = useLegacyBrnList(filters, canReviewApplications);
  const stats = useLegacyBrnStats(canReviewApplications);

  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((f) => (f.search === (searchInput.trim() || undefined) ? f : { ...f, search: searchInput.trim() || undefined, page: 1 }));
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  if (!canReviewApplications) {
    return <ErrorState title="Admins and supervisors only" description="BRN applications are restricted to admins and supervisors, as on the old dashboard." />;
  }

  const rows = list.data?.data ?? [];
  const tabs: Array<{ value: BrnStatus | ""; label: string; count?: number }> = [
    { value: "", label: "All", count: stats.data?.total },
    { value: "pending", label: "Pending", count: stats.data?.pending },
    { value: "approved", label: "Approved", count: stats.data?.approved },
    { value: "declined", label: "Declined", count: stats.data?.declined },
  ];

  return (
    <>
      <PageHeader
        title="BRN applications"
        description="NOEL54 business network applications from the P23 Africa website. Approving or declining sends the applicant the same email as the old dashboard."
      />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="Pending review" value={stats.data?.pending ?? 0} loading={stats.isLoading} />
        <StatCard label="Silver members" value={stats.data?.by_tier.silver ?? 0} loading={stats.isLoading} />
        <StatCard label="Gold members" value={stats.data?.by_tier.gold ?? 0} loading={stats.isLoading} />
        <StatCard label="Platinum members" value={stats.data?.by_tier.platinum ?? 0} loading={stats.isLoading} />
      </div>

      <Card className="p-4">
        <div className="flex flex-col lg:flex-row gap-2 lg:items-center justify-between">
          <div role="tablist" aria-label="Status" className="flex items-center gap-1 bg-[#F2F4F7] p-1 rounded-full w-fit max-w-full overflow-x-auto shrink-0">
            {tabs.map((tab) => {
              const active = (filters.status ?? "") === tab.value;
              return (
                <button
                  key={tab.label}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilters((f) => ({ ...f, status: tab.value, page: 1 }))}
                  className={`rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition cursor-pointer whitespace-nowrap ${
                    active ? "bg-[#022228] text-white" : "text-[#475467] hover:text-[#101828]"
                  }`}
                >
                  {tab.label}
                  {tab.count !== undefined && <span className={`ml-1.5 ${active ? "text-[#2ae9c9]" : "text-[#98a2b3]"}`}>{tab.count}</span>}
                </button>
              );
            })}
          </div>
          <div className="flex flex-col sm:flex-row gap-2 lg:w-[520px]">
            <div className="relative flex-1">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
              <input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search name, email, company, country…"
                aria-label="Search applications"
                className={`${inputClass} pl-10`}
              />
            </div>
            <select
              aria-label="Tier"
              value={filters.tier ?? ""}
              onChange={(e) => setFilters((f) => ({ ...f, tier: e.target.value as BrnFilters["tier"], page: 1 }))}
              className={`${inputClass} sm:w-36`}
            >
              <option value="">All tiers</option>
              {BRN_TIERS.map((t) => (
                <option key={t} value={t} className="capitalize">{t}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-3 overflow-x-auto">
          {list.isError ? (
            <ErrorState title="Could not load applications" description={errorMessage(list.error, "Please try again.")} onRetry={() => void list.refetch()} />
          ) : list.isLoading ? (
            <div className="space-y-2 py-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-12 rounded-xl bg-gray-50 animate-pulse" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <EmptyState icon={Network} title="No applications" description="Nothing matches these filters." />
          ) : (
            <table className="w-full min-w-[860px] border-separate border-spacing-y-1.5">
              <thead>
                <tr className="text-left text-[12px] text-[#667085]">
                  <th className="font-medium px-3">Applicant</th>
                  <th className="font-medium px-3">Company</th>
                  <th className="font-medium px-3">Country</th>
                  <th className="font-medium px-3">Status</th>
                  <th className="font-medium px-3">Tier</th>
                  <th className="font-medium px-3">Applied</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((b) => (
                  <tr key={b.id} onClick={() => setOpenId(b.id)} className="cursor-pointer bg-[#F9FAFB] hover:bg-[#f2f4f7] transition-colors">
                    <td className="px-3 py-3 rounded-l-xl">
                      <p className="text-[13px] font-semibold text-[#101828]">{b.full_name || "—"}</p>
                      <p className="text-[11px] text-[#667085]">{b.email}</p>
                    </td>
                    <td className="px-3 py-3 text-[12px] text-[#475467]">{b.company_name || "—"}</td>
                    <td className="px-3 py-3 text-[12px] text-[#475467]">{b.country || "—"}</td>
                    <td className="px-3 py-3"><StatusPill status={b.status} /></td>
                    <td className="px-3 py-3"><TierPill tier={b.tier} /></td>
                    <td className="px-3 py-3 text-[12px] text-[#475467] rounded-r-xl whitespace-nowrap">{formatDateTime(b.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <TablePagination result={list.data} fetching={list.isFetching} onPageChange={(page) => setFilters((f) => ({ ...f, page }))} />
      </Card>

      <BrnDrawer key={openId ?? "closed"} id={openId} onClose={() => setOpenId(null)} />
    </>
  );
}

type PendingAction = { kind: "approve"; tier: BrnTier } | { kind: "decline" } | { kind: "delete" } | null;

function BrnDrawer({ id, onClose }: { id: number | null; onClose: () => void }) {
  const { data: b, isLoading, isError, error } = useLegacyBrn(id);
  const approve = useApproveLegacyBrn();
  const decline = useDeclineLegacyBrn();
  const remove = useDeleteLegacyBrn();
  // The drawer is keyed by record id, so this resets per application.
  const [tierChoice, setTier] = useState<BrnTier | null>(null);
  const tier: BrnTier = tierChoice ?? b?.tier ?? "silver";
  const [pending, setPending] = useState<PendingAction>(null);

  const busy = approve.isPending || decline.isPending || remove.isPending;

  async function run() {
    if (!b || !pending) return;
    try {
      if (pending.kind === "approve") {
        const result = await approve.mutateAsync({ id: b.id, tier: pending.tier });
        if (result.email_sent) toast.success(result.message);
        else toast.warning(result.message);
      } else if (pending.kind === "decline") {
        const result = await decline.mutateAsync(b.id);
        if (result.email_sent) toast.success(result.message);
        else toast.warning(result.message);
      } else {
        await remove.mutateAsync(b.id);
        toast.success("BRN application deleted.");
        onClose();
      }
      setPending(null);
    } catch (err) {
      toast.error(errorMessage(err, "The P23 Africa website did not complete the action. Nothing was changed."));
    }
  }

  const confirmCopy: Record<NonNullable<PendingAction>["kind"], { title: string; description: string; label: string; tone: ConfirmTone }> = {
    approve: {
      title: `Approve as ${pending?.kind === "approve" ? pending.tier : tier} member?`,
      description: `${b?.full_name ?? "The applicant"} will be emailed their approval from the P23 Africa website.`,
      label: "Approve & email",
      tone: "positive",
    },
    decline: {
      title: "Decline this application?",
      description: `${b?.full_name ?? "The applicant"} will be emailed that their application was declined.`,
      label: "Decline & email",
      tone: "warning",
    },
    delete: {
      title: "Delete this application?",
      description: "It will be permanently deleted from the P23 Africa website as well. No email is sent. This cannot be undone.",
      label: "Delete",
      tone: "danger",
    },
  };
  const copy = pending ? confirmCopy[pending.kind] : null;

  return (
    <SlideOverDrawer
      isOpen={id !== null}
      onClose={onClose}
      widthClassName="max-w-[640px]"
      title={<h2 className="text-[17px] font-bold truncate">{b?.full_name || "BRN application"}</h2>}
      subtitle={b ? `${b.company_name ?? "No company"} · #${b.id}` : undefined}
      headerActions={
        b ? (
          <button type="button" onClick={() => setPending({ kind: "delete" })} aria-label="Delete application" className="rounded-full p-2 text-white/70 hover:bg-white/10 hover:text-red-300 transition-colors cursor-pointer">
            <Trash2 size={16} />
          </button>
        ) : null
      }
    >
      <div className="flex-1 overflow-y-auto p-6">
        {id !== null && <LegacyDestination resource="brn_submissions" legacyId={id} />}
        {isLoading && <div className="flex items-center gap-2 text-[13px] text-gray-500"><Loader2 size={14} className="animate-spin" /> Loading…</div>}
        {isError && <ErrorState title="Could not load this application" description={errorMessage(error, "It may have been deleted.")} />}
        {b && <BrnDetails brn={b} />}
      </div>

      {b && (
        <div className="shrink-0 border-t border-gray-100 bg-[#F9FAFB] px-6 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <StatusPill status={b.status} />
              <TierPill tier={b.tier} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="brn-tier">Tier</label>
              <select
                id="brn-tier"
                value={tier}
                onChange={(e) => setTier(e.target.value as BrnTier)}
                className="rounded-full border border-gray-200 bg-white px-3 py-2 text-[12px] font-semibold capitalize text-[#101828] outline-none focus:ring-2 focus:ring-[#2ae9c9]/40"
              >
                {BRN_TIERS.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
              <button type="button" disabled={busy} onClick={() => setPending({ kind: "approve", tier })} className={primaryButtonClass}>
                <Check size={14} /> {b.status === "approved" ? "Update tier" : "Approve"}
              </button>
              {b.status !== "declined" && (
                <button type="button" disabled={busy} onClick={() => setPending({ kind: "decline" })} className={dangerButtonClass}>
                  <X size={14} /> Decline
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmActionModal
        isOpen={copy !== null}
        tone={copy?.tone ?? "positive"}
        title={copy?.title ?? ""}
        description={copy?.description ?? ""}
        confirmLabel={copy?.label ?? "Confirm"}
        busy={busy}
        onConfirm={run}
        onClose={() => !busy && setPending(null)}
      />
    </SlideOverDrawer>
  );
}

function BrnDetails({ brn: b }: { brn: LegacyBrn }) {
  const link = (url: string | null | undefined) => {
    if (!url) return null;
    const href = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#17586a] hover:underline">
        {url} <ExternalLink size={11} />
      </a>
    );
  };

  return (
    <div className="space-y-6">
      <section>
        <h3 className="text-[13px] font-bold text-[#101828] mb-3">Applicant</h3>
        <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-4">
          <DetailField label="Full name">{b.full_name}</DetailField>
          <DetailField label="Position">{b.position}</DetailField>
          <DetailField label="Email">{b.email ? <a href={`mailto:${b.email}`} className="text-[#17586a] hover:underline">{b.email}</a> : null}</DetailField>
          <DetailField label="Phone">{b.phone ? `${b.country_code ?? ""} ${b.phone}`.trim() : null}</DetailField>
          <DetailField label="LinkedIn" wide>{link(b.linkedin)}</DetailField>
        </dl>
      </section>

      <section>
        <h3 className="text-[13px] font-bold text-[#101828] mb-3">Business</h3>
        <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-4">
          <DetailField label="Company">{b.company_name}</DetailField>
          <DetailField label="Registration no.">{b.reg_number}</DetailField>
          <DetailField label="Website">{link(b.website)}</DetailField>
          <DetailField label="Country">{b.country}</DetailField>
          <DetailField label="Industry">{b.industry}</DetailField>
          <DetailField label="Categories">{b.categories}</DetailField>
          <DetailField label="Year established">{b.year_established}</DetailField>
          <DetailField label="Years of operation">{b.years_of_operation}</DetailField>
          <DetailField label="Annual revenue">{b.annual_revenue}</DetailField>
          <DetailField label="Employees">{b.number_of_employees}</DetailField>
        </dl>
      </section>

      <section>
        <h3 className="text-[13px] font-bold text-[#101828] mb-3">Goals</h3>
        <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-4">
          <DetailField label="Desired outcome">{b.selected_outcome}</DetailField>
          <DetailField label="B2B interest">{b.b2b_interest}</DetailField>
          <DetailField label="What they offer" wide>{b.offer_value}</DetailField>
          <DetailField label="Goals" wide>{b.goals}</DetailField>
        </dl>
      </section>

      <section>
        <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-4">
          <DetailField label="Applied">{formatDateTime(b.created_at)}</DetailField>
          <DetailField label="Last updated">{formatDateTime(b.updated_at)}</DetailField>
          <DetailField label="Language">{b.locale}</DetailField>
        </dl>
      </section>
    </div>
  );
}
