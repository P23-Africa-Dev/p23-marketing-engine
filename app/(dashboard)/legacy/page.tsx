"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Inbox,
  MessagesSquare,
  Network,
  RefreshCw,
  AlertTriangle,
  type LucideIcon,
} from "lucide-react";
import { useLegacyAccess } from "@/components/legacy/legacy-access";
import {
  Card,
  PageHeader,
  Pill,
  timeAgo,
  type SurfaceVariant,
} from "@/components/legacy/legacy-ui";
import {
  useLegacyAssessmentStats,
  useLegacyBrnStats,
  useLegacyContactStats,
  useLegacySyncStatus,
} from "@/hooks/use-legacy";
import {
  useLegacyConsultationStats,
  useLegacyEbookStats,
  useLegacyEventStats,
} from "@/hooks/use-legacy-modules";

const SUMMARY_STYLES: Record<
  SurfaceVariant,
  {
    iconWrap: string;
    title: string;
    link: string;
    tile: string;
    tileLabel: string;
    tileValue: string;
    skeleton: string;
  }
> = {
  hero: {
    iconWrap: "bg-[#022228]/12 text-[#022228]",
    title: "text-[#022228]",
    link: "bg-[#022228] text-white hover:bg-[#0b3540]",
    tile: "bg-[#022228]/[0.08] border border-[#022228]/[0.08]",
    tileLabel: "text-[#022228]/75",
    tileValue: "text-[#022228]",
    skeleton: "bg-[#022228]/15",
  },
  violet: {
    iconWrap: "bg-[#493773]/14 text-[#493773]",
    title: "text-[#241b38]",
    link: "bg-[#241b38] text-[#e1f4b5] hover:bg-[#352752]",
    tile: "bg-white/55 border border-[#493773]/12",
    tileLabel: "text-[#493773]",
    tileValue: "text-[#241b38]",
    skeleton: "bg-[#493773]/15",
  },
  dark: {
    iconWrap: "bg-[#2ae9c9]/15 text-[#2ae9c9]",
    title: "text-white",
    link: "bg-[#2ae9c9] text-[#022228] hover:bg-[#55f0d6]",
    tile: "bg-white/[0.06] border border-white/10",
    tileLabel: "text-white/65",
    tileValue: "text-white",
    skeleton: "bg-white/15",
  },
  amber: {
    iconWrap: "bg-[#92400e]/14 text-[#92400e]",
    title: "text-[#462603]",
    link: "bg-[#462603] text-[#fde68a] hover:bg-[#5e3406]",
    tile: "bg-white/55 border border-[#92400e]/12",
    tileLabel: "text-[#854d0e]",
    tileValue: "text-[#462603]",
    skeleton: "bg-[#92400e]/15",
  },
  mint: {
    iconWrap: "bg-[#0d9488]/15 text-[#0b6b5c]",
    title: "text-[#043630]",
    link: "bg-[#043630] text-[#2ae9c9] hover:bg-[#094e46]",
    tile: "bg-white/60 border border-[#0d9488]/14",
    tileLabel: "text-[#0d6e6e]",
    tileValue: "text-[#043630]",
    skeleton: "bg-[#0d9488]/15",
  },
  rose: {
    iconWrap: "bg-[#be185d]/14 text-[#9d174d]",
    title: "text-[#501032]",
    link: "bg-[#501032] text-[#fbcfe8] hover:bg-[#6b1643]",
    tile: "bg-white/55 border border-[#be185d]/12",
    tileLabel: "text-[#86195a]",
    tileValue: "text-[#501032]",
    skeleton: "bg-[#be185d]/15",
  },
  sky: {
    iconWrap: "bg-[#0284c7]/14 text-[#0369a1]",
    title: "text-[#0b3352]",
    link: "bg-[#0b3352] text-[#bae6fd] hover:bg-[#104670]",
    tile: "bg-white/55 border border-[#0284c7]/12",
    tileLabel: "text-[#0369a1]",
    tileValue: "text-[#0b3352]",
    skeleton: "bg-[#0284c7]/15",
  },
  white: {
    iconWrap: "bg-[#09232d]/[0.07] text-[#0d6e6e]",
    title: "text-[#09232d]",
    link: "bg-[#09232d] text-white hover:bg-[#103846]",
    tile: "bg-[#f8fafb] border border-[#09232d]/[0.07]",
    tileLabel: "text-[#475569]",
    tileValue: "text-[#09232d]",
    skeleton: "bg-slate-200/80",
  },
};

function SummaryTile({
  label,
  value,
  loading,
  variant,
}: {
  label: string;
  value: ReactNode;
  loading?: boolean;
  variant: SurfaceVariant;
}) {
  const s = SUMMARY_STYLES[variant];
  return (
    <div className={`rounded-2xl px-2.5 sm:px-3.5 py-3 min-w-0 ${s.tile}`}>
      <p className={`text-[11px] font-semibold truncate ${s.tileLabel}`}>{label}</p>
      <p className={`mt-1.5 text-[22px] sm:text-[26px] font-bold tracking-tight leading-none tabular-nums ${s.tileValue}`}>
        {loading ? <span className={`inline-block h-6 w-12 rounded-md animate-pulse ${s.skeleton}`} /> : value}
      </p>
    </div>
  );
}

function OverviewCard({
  icon: Icon,
  title,
  href,
  linkLabel,
  variant,
  cols = 2,
  children,
}: {
  icon: LucideIcon;
  title: string;
  href: string;
  linkLabel: string;
  variant: SurfaceVariant;
  cols?: 2 | 3;
  children: ReactNode;
}) {
  const s = SUMMARY_STYLES[variant];
  return (
    <Card variant={variant} className="relative overflow-hidden p-5 flex flex-col justify-between gap-4">
      {variant === "hero" && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-8 -bottom-8 h-32 w-32 rounded-[28px] rotate-12 bg-[#022228]/[0.07]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-6 top-4 h-16 w-16 rounded-full bg-white/30 blur-xl"
          />
        </>
      )}
      {variant === "dark" && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-[#2ae9c9]/10 blur-2xl"
        />
      )}

      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${s.iconWrap}`}>
            <Icon size={17} />
          </span>
          <h2 className={`text-[15.5px] font-bold tracking-tight truncate ${s.title}`}>{title}</h2>
        </div>
        <Link
          href={href}
          className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11.5px] font-bold transition-colors shrink-0 ${s.link}`}
        >
          {linkLabel} <ArrowRight size={12} />
        </Link>
      </div>

      <div
        className={`relative z-10 grid gap-2 sm:gap-2.5 ${
          cols === 3 ? "grid-cols-3" : "grid-cols-2"
        }`}
      >
        {children}
      </div>
    </Card>
  );
}

const RESOURCE_LABELS: Record<string, string> = {
  events: "Events",
  seats: "Event bookings",
  event_feedback: "Event feedback",
  blogs: "Resource hub posts",
  categories: "Resource hub categories",
  playbook_downloads: "Playbook downloads",
  sales_book_downloads: "Sales book downloads",
  ultimate_funding_downloads: "Funding guide downloads",
  contact_submissions: "Contact submissions",
  quiz_submissions: "Readiness assessments",
  consultation_applications: "Consultations",
  brn_submissions: "BRN applications",
  page_visits: "Page visits",
  clicks: "Clicks",
};

export default function LegacyOverviewPage() {
  const { canReviewApplications } = useLegacyAccess();
  const contacts = useLegacyContactStats(canReviewApplications);
  const brn = useLegacyBrnStats(canReviewApplications);
  const assessments = useLegacyAssessmentStats(canReviewApplications);
  const events = useLegacyEventStats();
  const ebooks = useLegacyEbookStats();
  const consultations = useLegacyConsultationStats(canReviewApplications);
  const sync = useLegacySyncStatus();

  const resources = (sync.data?.resources ?? []).filter((r) => RESOURCE_LABELS[r.resource]);

  return (
    <>
      <PageHeader
        eyebrow="P23 AFRICA · WEBSITE HUB"
        title="Back Office workspace"
        description="Manage website content, review applications and monitor live record synchronization across P23 Africa."
      />

      <div className={`grid gap-4 md:grid-cols-2 ${canReviewApplications ? "xl:grid-cols-3" : ""}`}>
        <OverviewCard
          icon={CalendarDays}
          title="Events"
          href="/legacy/events"
          linkLabel="Open"
          variant="hero"
        >
          <SummaryTile label="Upcoming" value={events.data?.upcoming ?? 0} loading={events.isLoading} variant="hero" />
          <SummaryTile label="Bookings" value={events.data?.bookings ?? 0} loading={events.isLoading} variant="hero" />
        </OverviewCard>

        <OverviewCard
          icon={Download}
          title="Ebook downloads"
          href="/legacy/ebooks"
          linkLabel="Open"
          variant="violet"
        >
          <SummaryTile
            label="Downloads"
            value={(ebooks.data?.total_downloads ?? 0).toLocaleString()}
            loading={ebooks.isLoading}
            variant="violet"
          />
          <SummaryTile
            label="Emails pending"
            value={ebooks.data?.sales_book_pending_emails ?? 0}
            loading={ebooks.isLoading}
            variant="violet"
          />
        </OverviewCard>

        {canReviewApplications && (
          <OverviewCard
            icon={MessagesSquare}
            title="Consultations"
            href="/legacy/consultations"
            linkLabel="Open"
            variant="dark"
          >
            <SummaryTile
              label="To schedule"
              value={consultations.data?.paid ?? 0}
              loading={consultations.isLoading}
              variant="dark"
            />
            <SummaryTile
              label="Unread messages"
              value={consultations.data?.unread_messages ?? 0}
              loading={consultations.isLoading}
              variant="dark"
            />
          </OverviewCard>
        )}
      </div>

      {canReviewApplications ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <OverviewCard
            icon={Inbox}
            title="Contact submissions"
            href="/legacy/contacts"
            linkLabel="Open"
            variant="amber"
            cols={3}
          >
            <SummaryTile
              label="Today"
              value={contacts.data?.today_contacts ?? 0}
              loading={contacts.isLoading}
              variant="amber"
            />
            <SummaryTile
              label="This week"
              value={contacts.data?.this_week_contacts ?? 0}
              loading={contacts.isLoading}
              variant="amber"
            />
            <SummaryTile
              label="Submitted"
              value={(contacts.data?.total_submitted ?? 0).toLocaleString()}
              loading={contacts.isLoading}
              variant="amber"
            />
          </OverviewCard>

          <OverviewCard
            icon={Network}
            title="BRN applications"
            href="/legacy/brn?status=pending"
            linkLabel="Review pending"
            variant="mint"
            cols={3}
          >
            <SummaryTile
              label="Pending"
              value={brn.data?.pending ?? 0}
              loading={brn.isLoading}
              variant="mint"
            />
            <SummaryTile
              label="Approved"
              value={brn.data?.approved ?? 0}
              loading={brn.isLoading}
              variant="mint"
            />
            <SummaryTile
              label="Declined"
              value={brn.data?.declined ?? 0}
              loading={brn.isLoading}
              variant="mint"
            />
          </OverviewCard>

          <OverviewCard
            icon={ClipboardCheck}
            title="Readiness assessments"
            href="/legacy/assessments"
            linkLabel="Open"
            variant="violet"
            cols={3}
          >
            <SummaryTile
              label="This week"
              value={assessments.data?.this_week ?? 0}
              loading={assessments.isLoading}
              variant="violet"
            />
            <SummaryTile
              label="Average"
              value={assessments.data?.average_percentage != null ? `${assessments.data.average_percentage}%` : "—"}
              loading={assessments.isLoading}
              variant="violet"
            />
            <SummaryTile
              label="Total"
              value={(assessments.data?.total ?? 0).toLocaleString()}
              loading={assessments.isLoading}
              variant="violet"
            />
          </OverviewCard>
        </div>
      ) : (
        <Card variant="sky" className="p-5 text-[13px] font-medium">
          Contacts, consultations, BRN applications and readiness assessments are available to admins and supervisors.
        </Card>
      )}

      <Card className="p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#09232d]/[0.07]">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#09232d] text-[#2ae9c9]">
              <RefreshCw size={16} />
            </span>
            <div>
              <h2 className="text-[15.5px] font-bold text-[#09232d]">Sync with the P23 Africa website</h2>
              <p className="mt-0.5 text-[12px] text-[#64748b]">
                New website submissions arrive within a minute. A full reconciliation runs every 10 minutes.
              </p>
            </div>
          </div>
          {sync.data?.last_synced_at && (
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[#e6fbf7] border border-[#2ae9c9]/45 px-3 py-1 text-[11.5px] font-semibold text-[#0b6b5c] shrink-0">
              <span className="size-1.5 rounded-full bg-[#0d9488]" />
              Last change {timeAgo(sync.data.last_synced_at)}
            </span>
          )}
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[540px] text-left">
            <thead>
              <tr className="border-b border-[#09232d]/[0.07]">
                <th className="py-2.5 pr-4">Data source</th>
                <th className="py-2.5 pr-4">Records</th>
                <th className="py-2.5 pr-4">Last update</th>
                <th className="py-2.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#09232d]/[0.06]">
              {resources.map((r) => {
                const last =
                  [r.last_webhook_at, r.last_reconciled_at, r.last_backfill_at]
                    .filter(Boolean)
                    .sort()
                    .at(-1) ?? null;
                return (
                  <tr key={r.resource} className="hover:bg-[#f4f9f8] transition-colors text-[13px]">
                    <td className="py-3 pr-4 font-semibold text-[#09232d]">
                      {RESOURCE_LABELS[r.resource]}
                    </td>
                    <td className="py-3 pr-4 font-semibold text-[#334155] tabular-nums">
                      {r.records.toLocaleString()}
                    </td>
                    <td className="py-3 pr-4 text-[#64748b]">{timeAgo(last)}</td>
                    <td className="py-3 text-right">
                      {r.last_error ? (
                        <span title={r.last_error}>
                          <Pill tone="amber">
                            <AlertTriangle size={11} /> Retrying
                          </Pill>
                        </span>
                      ) : (
                        <Pill tone="green">
                          <CheckCircle2 size={11} /> Healthy
                        </Pill>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!sync.isLoading && resources.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-[13px] text-[#64748b]">
                    {sync.isError ? "Sync status is unavailable." : "No records have synced yet."}
                  </td>
                </tr>
              )}
              {sync.isLoading && (
                <tr>
                  <td colSpan={4} className="py-6">
                    <div className="space-y-2">
                      {Array.from({ length: 4 }).map((_, idx) => (
                        <div key={idx} className="h-9 rounded-xl bg-slate-100 animate-pulse" />
                      ))}
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
