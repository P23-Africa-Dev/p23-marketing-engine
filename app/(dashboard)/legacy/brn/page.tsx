"use client";

import { Suspense, useEffect, useState } from "react";
import { LegacyDestination } from "@/components/legacy/legacy-destination";
import { useSearchParams } from "next/navigation";
import { Award, Check, ExternalLink, Loader2, Network, Trash2, X } from "lucide-react";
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
import { SearchBox, SegmentedTabs } from "@/components/legacy/legacy-form";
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
const TIER_TONE: Record<BrnTier, PillTone> = { silver: "sky", gold: "gold", platinum: "violet" };

function errorMessage(err: unknown, fallback: string) {
  return err instanceof MarketingApiError ? err.message : fallback;
}

function StatusPill({ status }: { status: string | null }) {
  const s = status || "pending";
  return (
    <Pill tone={STATUS_TONE[s] ?? "slate"} capitalize>
      {s}
    </Pill>
  );
}

function TierPill({ tier }: { tier: BrnTier | null }) {
  if (!tier) return <span className="text-[12px] text-[#94a3b8]">—</span>;
  return (
    <Pill tone={TIER_TONE[tier]} capitalize>
      <Award size={11} /> {tier}
    </Pill>
  );
}

function initials(name?: string | null, email?: string | null): string {
  const src = (name || email || "?").trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return src.slice(0, 2).toUpperCase();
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
  const [filters, setFilters] = useState<BrnFilters>({
    page: 1,
    per_page: 20,
    status: isStatus(initialStatus) ? initialStatus : "",
  });
  const [searchInput, setSearchInput] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);

  const list = useLegacyBrnList(filters, canReviewApplications);
  const stats = useLegacyBrnStats(canReviewApplications);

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
          description="BRN applications are restricted to admins and supervisors, as on the old dashboard."
        />
      </div>
    );
  }

  const rows = list.data?.data ?? [];

  return (
    <>
      <PageHeader
        eyebrow="P23 AFRICA · NOEL54 NETWORK"
        title="BRN applications"
        description="Review NOEL54 business network applications. Applicants receive an email when you approve or decline."
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          variant="hero"
          icon={Network}
          label="Pending review"
          value={stats.data?.pending ?? 0}
          hint="Awaiting decision"
          loading={stats.isLoading}
        />
        <StatCard
          variant="sky"
          icon={Award}
          label="Silver members"
          value={stats.data?.by_tier.silver ?? 0}
          hint="Approved tier"
          loading={stats.isLoading}
        />
        <StatCard
          variant="amber"
          icon={Award}
          label="Gold members"
          value={stats.data?.by_tier.gold ?? 0}
          hint="Approved tier"
          loading={stats.isLoading}
        />
        <StatCard
          variant="violet"
          icon={Award}
          label="Platinum members"
          value={stats.data?.by_tier.platinum ?? 0}
          hint="Top-tier members"
          loading={stats.isLoading}
        />
      </div>

      <Card className="p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row gap-3 lg:items-center justify-between pb-4 border-b border-[#09232d]/[0.07]">
          <SegmentedTabs
            label="Status"
            value={filters.status ?? ""}
            onChange={(status) => setFilters((f) => ({ ...f, status, page: 1 }))}
            tabs={[
              { value: "", label: "All", count: stats.data?.total },
              { value: "pending", label: "Pending", count: stats.data?.pending },
              { value: "approved", label: "Approved", count: stats.data?.approved },
              { value: "declined", label: "Declined", count: stats.data?.declined },
            ]}
          />
          <div className="flex flex-col sm:flex-row gap-2 lg:w-[480px]">
            <SearchBox
              value={searchInput}
              onChange={setSearchInput}
              placeholder="Search name, email, company, country…"
              label="Search applications"
            />
            <select
              aria-label="Tier"
              value={filters.tier ?? ""}
              onChange={(e) => setFilters((f) => ({ ...f, tier: e.target.value as BrnFilters["tier"], page: 1 }))}
              className={`${inputClass} sm:w-36`}
            >
              <option value="">All tiers</option>
              {BRN_TIERS.map((t) => (
                <option key={t} value={t} className="capitalize">
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-3 overflow-x-auto">
          {list.isError ? (
            <ErrorState
              title="Could not load applications"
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
            <EmptyState icon={Network} title="No applications" description="Nothing matches these filters." />
          ) : (
            <table className="w-full min-w-[860px] border-collapse">
              <thead>
                <tr className="border-b border-[#09232d]/[0.07] text-left">
                  <th className="py-3 px-3">Applicant</th>
                  <th className="py-3 px-3">Company</th>
                  <th className="py-3 px-3">Country</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Tier</th>
                  <th className="py-3 px-3 text-right">Applied</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#09232d]/[0.06]">
                {rows.map((b) => (
                  <tr
                    key={b.id}
                    onClick={() => setOpenId(b.id)}
                    className="cursor-pointer hover:bg-[#f4f9f8] transition-colors"
                  >
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-[11px] font-bold text-amber-800">
                          {initials(b.full_name, b.email)}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[13px] font-bold text-[#09232d] truncate">{b.full_name || "—"}</p>
                          <p className="text-[11px] text-[#64748b] truncate">{b.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-[12.5px] text-[#475569]">{b.company_name || "—"}</td>
                    <td className="px-3 py-3 text-[12.5px] text-[#475569]">{b.country || "—"}</td>
                    <td className="px-3 py-3">
                      <StatusPill status={b.status} />
                    </td>
                    <td className="px-3 py-3">
                      <TierPill tier={b.tier} />
                    </td>
                    <td className="px-3 py-3 text-[12px] text-[#475569] text-right whitespace-nowrap">
                      {formatDateTime(b.created_at)}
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

  const confirmCopy: Record<
    NonNullable<PendingAction>["kind"],
    { title: string; description: string; label: string; tone: ConfirmTone }
  > = {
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
      description:
        "It will be permanently deleted from the P23 Africa website as well. No email is sent. This cannot be undone.",
      label: "Delete",
      tone: "danger",
    },
  };
  const copy = pending ? confirmCopy[pending.kind] : null;

  return (
    <SlideOverDrawer
      isOpen={id !== null}
      onClose={onClose}
      widthClassName="max-w-[660px]"
      eyebrow="P23 Africa · BRN Application"
      title={<h2 className="text-[17px] font-bold text-white truncate">{b?.full_name || "BRN application"}</h2>}
      subtitle={b ? `${b.company_name ?? "No company"} · #${b.id}` : undefined}
      headerActions={
        b ? (
          <button
            type="button"
            onClick={() => setPending({ kind: "delete" })}
            aria-label="Delete application"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white/85 hover:bg-rose-500/30 hover:text-rose-200 transition-colors cursor-pointer"
          >
            <Trash2 size={14} />
          </button>
        ) : null
      }
      footer={
        b ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <StatusPill status={b.status} />
              <TierPill tier={b.tier} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="brn-tier">
                Tier
              </label>
              <select
                id="brn-tier"
                value={tier}
                onChange={(e) => setTier(e.target.value as BrnTier)}
                className="rounded-full border border-[#09232d]/14 bg-white px-3.5 py-2 text-[12px] font-semibold capitalize text-[#09232d] outline-none focus:border-[#0d9488] focus:ring-2 focus:ring-[#2ae9c9]/35"
              >
                {BRN_TIERS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy}
                onClick={() => setPending({ kind: "approve", tier })}
                className={primaryButtonClass}
              >
                <Check size={14} /> {b.status === "approved" ? "Update tier" : "Approve"}
              </button>
              {b.status !== "declined" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPending({ kind: "decline" })}
                  className={dangerButtonClass}
                >
                  <X size={14} /> Decline
                </button>
              )}
            </div>
          </div>
        ) : undefined
      }
    >
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain legacy-scroll p-5 sm:p-6">
        {id !== null && <LegacyDestination resource="brn_submissions" legacyId={id} />}
        {isLoading && (
          <div className="flex items-center gap-2 text-[13px] text-[#64748b]">
            <Loader2 size={14} className="animate-spin text-[#0d9488]" /> Loading…
          </div>
        )}
        {isError && (
          <ErrorState
            title="Could not load this application"
            description={errorMessage(error, "It may have been deleted.")}
          />
        )}
        {b && <BrnDetails brn={b} />}
      </div>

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
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-[#0d9488] hover:underline break-all"
      >
        {url} <ExternalLink size={11} />
      </a>
    );
  };

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-[#09232d]/[0.08] bg-white p-5 shadow-xs">
        <h3 className="text-[12px] font-bold uppercase tracking-wider text-[#0d6e6e] mb-3.5">Applicant</h3>
        <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-4">
          <DetailField label="Full name">{b.full_name}</DetailField>
          <DetailField label="Position">{b.position}</DetailField>
          <DetailField label="Email">
            {b.email ? (
              <a href={`mailto:${b.email}`} className="text-[#0d9488] hover:underline">
                {b.email}
              </a>
            ) : null}
          </DetailField>
          <DetailField label="Phone">
            {b.phone ? `${b.country_code ?? ""} ${b.phone}`.trim() : null}
          </DetailField>
          <DetailField label="LinkedIn" wide>
            {link(b.linkedin)}
          </DetailField>
        </dl>
      </section>

      <section className="rounded-2xl border border-[#09232d]/[0.08] bg-white p-5 shadow-xs">
        <h3 className="text-[12px] font-bold uppercase tracking-wider text-[#493773] mb-3.5">Business</h3>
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

      <section
        className="rounded-2xl border border-[#0d9488]/20 p-5"
        style={{ background: "linear-gradient(135deg, #f0fdf9 0%, #e1faf3 100%)" }}
      >
        <h3 className="text-[12px] font-bold uppercase tracking-wider text-[#043630] mb-3.5">Goals</h3>
        <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-4">
          <DetailField label="Desired outcome">{b.selected_outcome}</DetailField>
          <DetailField label="B2B interest">{b.b2b_interest}</DetailField>
          <DetailField label="What they offer" wide>
            {b.offer_value}
          </DetailField>
          <DetailField label="Goals" wide>
            {b.goals}
          </DetailField>
        </dl>
      </section>

      <section className="rounded-2xl border border-[#09232d]/[0.08] bg-white p-5 shadow-xs">
        <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-4">
          <DetailField label="Applied">{formatDateTime(b.created_at)}</DetailField>
          <DetailField label="Last updated">{formatDateTime(b.updated_at)}</DetailField>
          <DetailField label="Language">{b.locale}</DetailField>
        </dl>
      </section>
    </div>
  );
}
