"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, CalendarDays, Download, Inbox, MessagesSquare, Network, type LucideIcon } from "lucide-react";
import { useLegacyAccess } from "@/components/legacy/legacy-access";
import { Card, PageHeader, StatCard, timeAgo } from "@/components/legacy/legacy-ui";
import { useLegacyBrnStats, useLegacyContactStats, useLegacySyncStatus } from "@/hooks/use-legacy";
import { useLegacyConsultationStats, useLegacyEbookStats, useLegacyEventStats } from "@/hooks/use-legacy-modules";

function OverviewCard({ icon: Icon, title, href, linkLabel, children }: { icon: LucideIcon; title: string; href: string; linkLabel: string; children: ReactNode }) {
  return (
    <Card className="legacy-summary p-5">
      <div className="flex flex-wrap gap-2 items-center justify-between">
        <div className="flex items-center gap-2 text-[#101828]">
          <Icon size={18} className="text-[#17586a]" />
          <h2 className="text-[15px] font-semibold">{title}</h2>
        </div>
        <Link href={href} className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#17586a] hover:underline">
          {linkLabel} <ArrowRight size={13} />
        </Link>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">{children}</div>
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
  consultation_applications: "Consultations",
  brn_submissions: "BRN applications",
  page_visits: "Page visits",
  clicks: "Clicks",
};

export default function LegacyOverviewPage() {
  const { canReviewApplications } = useLegacyAccess();
  const contacts = useLegacyContactStats(canReviewApplications);
  const brn = useLegacyBrnStats(canReviewApplications);
  const events = useLegacyEventStats();
  const ebooks = useLegacyEbookStats();
  const consultations = useLegacyConsultationStats(canReviewApplications);
  const sync = useLegacySyncStatus();

  return (
    <>
      <PageHeader
        title="Legacy workspace"
        description="Manage website content, review applications and check when records last synced."
      />

      <div className={`grid gap-4 md:grid-cols-2 ${canReviewApplications ? "xl:grid-cols-3" : ""}`}>
        <OverviewCard icon={CalendarDays} title="Events" href="/legacy/events" linkLabel="Open">
          <StatCard label="Upcoming" value={events.data?.upcoming ?? 0} loading={events.isLoading} />
          <StatCard label="Bookings" value={events.data?.bookings ?? 0} loading={events.isLoading} />
        </OverviewCard>
        <OverviewCard icon={Download} title="Ebook downloads" href="/legacy/ebooks" linkLabel="Open">
          <StatCard label="Downloads" value={ebooks.data?.total_downloads ?? 0} loading={ebooks.isLoading} />
          <StatCard label="Emails pending" value={ebooks.data?.sales_book_pending_emails ?? 0} loading={ebooks.isLoading} />
        </OverviewCard>
        {canReviewApplications && (
          <OverviewCard icon={MessagesSquare} title="Consultations" href="/legacy/consultations" linkLabel="Open">
            <StatCard label="To schedule" value={consultations.data?.paid ?? 0} loading={consultations.isLoading} />
            <StatCard label="Unread messages" value={consultations.data?.unread_messages ?? 0} loading={consultations.isLoading} />
          </OverviewCard>
        )}
      </div>

      {canReviewApplications ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="legacy-summary p-5">
            <div className="flex flex-wrap gap-2 items-center justify-between">
              <div className="flex items-center gap-2 text-[#101828]">
                <Inbox size={18} className="text-[#17586a]" />
                <h2 className="text-[15px] font-semibold">Contact submissions</h2>
              </div>
              <Link href="/legacy/contacts" className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#17586a] hover:underline">
                Open <ArrowRight size={13} />
              </Link>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-3">
              <StatCard label="Today" value={contacts.data?.today_contacts ?? 0} loading={contacts.isLoading} />
              <StatCard label="This week" value={contacts.data?.this_week_contacts ?? 0} loading={contacts.isLoading} />
              <StatCard label="Submitted" value={contacts.data?.total_submitted ?? 0} loading={contacts.isLoading} />
            </div>
          </Card>

          <Card className="legacy-summary p-5">
            <div className="flex flex-wrap gap-2 items-center justify-between">
              <div className="flex items-center gap-2 text-[#101828]">
                <Network size={18} className="text-[#17586a]" />
                <h2 className="text-[15px] font-semibold">BRN applications</h2>
              </div>
              <Link href="/legacy/brn?status=pending" className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#17586a] hover:underline">
                Review pending <ArrowRight size={13} />
              </Link>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-3">
              <StatCard label="Pending" value={brn.data?.pending ?? 0} loading={brn.isLoading} />
              <StatCard label="Approved" value={brn.data?.approved ?? 0} loading={brn.isLoading} />
              <StatCard label="Declined" value={brn.data?.declined ?? 0} loading={brn.isLoading} />
            </div>
          </Card>
        </div>
      ) : (
        <Card className="p-6 text-[13px] text-[#475467]">
          Contacts, consultations and BRN applications are available to admins and supervisors.
        </Card>
      )}

      <Card className="p-5">
        <div className="flex flex-wrap gap-2 items-center justify-between">
          <h2 className="text-[15px] font-semibold text-[#101828]">Sync with the P23 Africa website</h2>
          <span className="text-[12px] text-[#667085]">{sync.data?.last_synced_at && `Last change received ${timeAgo(sync.data.last_synced_at)}`}</span>
        </div>
        <p className="mt-1 text-[12px] text-[#667085]">
          New website submissions arrive within a minute. A full check runs every 10 minutes as a safety net.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[520px] text-left">
            <thead>
              <tr className="text-[11px] uppercase tracking-wide text-[#98a2b3]">
                <th className="py-2 pr-4 font-semibold">Data</th>
                <th className="py-2 pr-4 font-semibold">Records</th>
                <th className="py-2 pr-4 font-semibold">Last update</th>
                <th className="py-2 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {(sync.data?.resources ?? [])
                .filter((r) => RESOURCE_LABELS[r.resource])
                .map((r) => {
                  const last = [r.last_webhook_at, r.last_reconciled_at, r.last_backfill_at].filter(Boolean).sort().at(-1) ?? null;
                  return (
                    <tr key={r.resource} className="border-t border-gray-100 text-[13px]">
                      <td className="py-2 pr-4 text-[#101828] font-medium">{RESOURCE_LABELS[r.resource]}</td>
                      <td className="py-2 pr-4 text-[#475467] tabular-nums">{r.records.toLocaleString()}</td>
                      <td className="py-2 pr-4 text-[#475467]">{timeAgo(last)}</td>
                      <td className="py-2">
                        {r.last_error ? (
                          <span className="text-[12px] text-amber-700" title={r.last_error}>Issue — retrying</span>
                        ) : (
                          <span className="text-[12px] text-emerald-700">OK</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              {!sync.isLoading && !sync.data?.resources?.length && (
                <tr>
                  <td colSpan={4} className="py-5 text-center text-[13px] text-slate-500">
                    {sync.isError ? "Sync status is unavailable." : "No records have synced yet."}
                  </td>
                </tr>
              )}
              {sync.isLoading && (
                <tr>
                  <td colSpan={4} className="py-4 text-[13px] text-gray-400">Loading…</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
