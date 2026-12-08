"use client";

import Link from "next/link";
import { ArrowRight, Inbox, Network } from "lucide-react";
import { useLegacyAccess } from "@/components/legacy/legacy-access";
import { Card, PageHeader, StatCard, timeAgo } from "@/components/legacy/legacy-ui";
import { useLegacyBrnStats, useLegacyContactStats, useLegacySyncStatus } from "@/hooks/use-legacy";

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
  const { user, canReviewApplications } = useLegacyAccess();
  const contacts = useLegacyContactStats(canReviewApplications);
  const brn = useLegacyBrnStats(canReviewApplications);
  const sync = useLegacySyncStatus();

  return (
    <>
      <PageHeader
        title="Legacy workspace"
        description={`Everything from the P23 Africa website's control dashboard — Content and Applications — kept in sync. Signed in as ${user.name}.`}
      />

      {canReviewApplications ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#101828]">
                <Inbox size={18} className="text-[#17586a]" />
                <h2 className="text-[15px] font-bold">Contact submissions</h2>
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

          <Card className="p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#101828]">
                <Network size={18} className="text-[#17586a]" />
                <h2 className="text-[15px] font-bold">BRN applications</h2>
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
          Contacts and BRN applications are available to admins and supervisors. More Content sections (events, resource
          hub, ebooks) are coming to this workspace soon.
        </Card>
      )}

      <Card className="p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-bold text-[#101828]">Sync with the P23 Africa website</h2>
          <span className="text-[12px] text-[#667085]">Last change received {timeAgo(sync.data?.last_synced_at)}</span>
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
