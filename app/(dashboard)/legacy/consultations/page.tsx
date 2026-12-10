"use client";

import { useMemo, useState } from "react";
import { LegacyDestination } from "@/components/legacy/legacy-destination";
import { CalendarCheck, CheckCheck, CreditCard, ExternalLink, HandCoins, Loader2, MessagesSquare, Send, Trash2, Video } from "lucide-react";
import { toast } from "sonner";
import { useLegacyAccess } from "@/components/legacy/legacy-access";
import { Card, DetailField, PageHeader, Pill, StatCard, TablePagination, dangerButtonClass, formatDate, formatDateTime, inputClass, primaryButtonClass, type PillTone } from "@/components/legacy/legacy-ui";
import { Field, FormModal, SearchBox, SegmentedTabs, fieldErrors, ghostButtonClass, textareaClass, useDebounced } from "@/components/legacy/legacy-form";
import { ConfirmActionModal } from "@/components/legacy/confirm-action-modal";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import {
  useBulkDeleteLegacyConsultations,
  useDeleteLegacyConsultation,
  useLegacyConsultation,
  useLegacyConsultations,
  useLegacyConsultationStats,
  useMarkLegacyConsultationPaid,
  useMarkLegacyMessageRead,
  useReplyLegacyConsultation,
  useScheduleLegacyConsultation,
  useSendLegacyPaymentInstructions,
} from "@/hooks/use-legacy-modules";
import { CONSULTATION_STAGE_LABELS, type ConsultationDetail, type ConsultationFilters, type ConsultationStage } from "@/lib/api/legacy-modules";
import { MarketingApiError } from "@/lib/api/marketing-engine";

const errorMessage = (err: unknown, fallback: string) => (err instanceof MarketingApiError ? err.message : fallback);
const STAGE_TONE: Record<ConsultationStage, PillTone> = { pending: "amber", payment_assistance: "violet", paid: "teal", scheduled: "green" };

function StagePill({ stage }: { stage: ConsultationStage }) {
  return <Pill tone={STAGE_TONE[stage]}>{CONSULTATION_STAGE_LABELS[stage]}</Pill>;
}

export default function ConsultationsPage() {
  const { canReviewApplications } = useLegacyAccess();
  // Same rule as the old dashboard: admins and supervisors can delete bookings.
  const canDelete = canReviewApplications;
  const [filters, setFilters] = useState<ConsultationFilters>({ page: 1, per_page: 15, stage: "" });
  const [search, setSearch] = useState("");
  const debounced = useDebounced(search.trim());
  const list = useLegacyConsultations({ ...filters, search: debounced || undefined }, canReviewApplications);
  const stats = useLegacyConsultationStats(canReviewApplications);
  const [openId, setOpenId] = useState<number | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [confirmBulk, setConfirmBulk] = useState(false);
  const bulk = useBulkDeleteLegacyConsultations();

  if (!canReviewApplications) {
    return <ErrorState title="Admins and supervisors only" description="Consultation bookings are restricted to admins and supervisors, as on the old dashboard." />;
  }

  const rows = list.data?.data ?? [];
  const allSelected = rows.length > 0 && rows.every((r) => selected.includes(r.id));

  return (
    <>
      <PageHeader title="Consultations" description="Paid 90-minute consultation bookings from the P23 Africa website: payments, client messages and Google Meet scheduling." />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="Paid · to schedule" value={stats.data?.paid ?? 0} loading={stats.isLoading} />
        <StatCard label="Needs payment help" value={stats.data?.payment_assistance ?? 0} loading={stats.isLoading} />
        <StatCard label="Scheduled" value={stats.data?.scheduled ?? 0} loading={stats.isLoading} />
        <StatCard label="Unread client messages" value={stats.data?.unread_messages ?? 0} loading={stats.isLoading} hint={stats.data ? `${stats.data.last_30_days} booking(s) in the last 30 days` : undefined} />
      </div>

      <Card className="p-4">
        <div className="flex flex-col lg:flex-row gap-2 lg:items-center justify-between">
          <SegmentedTabs
            label="Stage"
            value={filters.stage ?? ""}
            onChange={(stage) => { setFilters((f) => ({ ...f, stage, page: 1 })); setSelected([]); }}
            tabs={[
              { value: "", label: "All", count: stats.data?.total },
              { value: "pending", label: "Awaiting payment", count: stats.data?.pending },
              { value: "payment_assistance", label: "Payment help", count: stats.data?.payment_assistance },
              { value: "paid", label: "To schedule", count: stats.data?.paid },
              { value: "scheduled", label: "Scheduled", count: stats.data?.scheduled },
            ]}
          />
          <div className="flex gap-2 lg:w-[420px]">
            <SearchBox value={search} onChange={(s) => { setSearch(s); setFilters((f) => ({ ...f, page: 1 })); }} placeholder="Search name, email, company…" label="Search consultations" />
          </div>
        </div>

        {selected.length > 0 && canDelete && (
          <div className="mt-3 flex items-center justify-between rounded-2xl bg-red-50 px-4 py-2 text-[12px] text-red-700">
            {selected.length} selected
            <button type="button" onClick={() => setConfirmBulk(true)} className={dangerButtonClass}><Trash2 size={13} /> Delete selected</button>
          </div>
        )}

        <div className="mt-3 overflow-x-auto">
          {list.isError ? (
            <ErrorState title="Could not load consultations" description={errorMessage(list.error, "Please try again.")} onRetry={() => void list.refetch()} />
          ) : list.isLoading ? (
            <div className="space-y-2 py-2">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-12 rounded-xl bg-gray-50 animate-pulse" />)}</div>
          ) : rows.length === 0 ? (
            <EmptyState icon={MessagesSquare} title="No consultations" description="Nothing matches these filters." />
          ) : (
            <table className="w-full min-w-[820px] border-separate border-spacing-y-1.5">
              <thead>
                <tr className="text-left text-[12px] text-[#667085]">
                  {canDelete && (
                    <th className="w-8 px-3">
                      <input type="checkbox" aria-label="Select all" checked={allSelected} onChange={(e) => setSelected(e.target.checked ? rows.map((r) => r.id) : [])} className="h-4 w-4 accent-[#17586a]" />
                    </th>
                  )}
                  <th className="font-medium px-3">Client</th>
                  <th className="font-medium px-3">Company</th>
                  <th className="font-medium px-3">Stage</th>
                  <th className="font-medium px-3">Messages</th>
                  <th className="font-medium px-3">Booked</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id} onClick={() => setOpenId(c.id)} className="cursor-pointer bg-[#F9FAFB] hover:bg-[#f2f4f7] transition-colors">
                    {canDelete && (
                      <td className="px-3 py-3 rounded-l-xl" onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" aria-label={`Select ${c.name}`} checked={selected.includes(c.id)} onChange={(e) => setSelected((s) => (e.target.checked ? [...s, c.id] : s.filter((x) => x !== c.id)))} className="h-4 w-4 accent-[#17586a]" />
                      </td>
                    )}
                    <td className={`px-3 py-3 ${canDelete ? "" : "rounded-l-xl"}`}>
                      <p className="text-[13px] font-semibold text-[#101828]">{c.name || "—"}</p>
                      <p className="text-[11px] text-[#667085]">{c.email}</p>
                    </td>
                    <td className="px-3 py-3 text-[12px] text-[#475467]">{c.company || "—"}<p className="text-[11px] text-[#98a2b3]">{c.industry}</p></td>
                    <td className="px-3 py-3"><StagePill stage={c.stage} /></td>
                    <td className="px-3 py-3 text-[12px]">{c.unread_messages_count > 0 ? <Pill tone="red">{c.unread_messages_count} unread</Pill> : <span className="text-[#98a2b3]">—</span>}</td>
                    <td className="px-3 py-3 text-[12px] text-[#475467] rounded-r-xl whitespace-nowrap">{formatDateTime(c.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <TablePagination result={list.data} fetching={list.isFetching} onPageChange={(page) => setFilters((f) => ({ ...f, page }))} />
      </Card>

      <ConsultationDrawer key={openId ?? "closed"} id={openId} canDelete={canDelete} onClose={() => setOpenId(null)} />
      <ConfirmActionModal
        isOpen={confirmBulk}
        tone="danger"
        title={`Delete ${selected.length} consultation(s)?`}
        description="They will be deleted from the P23 Africa website with their payments, sessions and messages. This cannot be undone."
        confirmLabel="Delete"
        busy={bulk.isPending}
        onClose={() => !bulk.isPending && setConfirmBulk(false)}
        onConfirm={async () => {
          try {
            toast.success((await bulk.mutateAsync(selected)).message);
            setSelected([]);
            setConfirmBulk(false);
          } catch (err) {
            toast.error(errorMessage(err, "Could not delete the consultations."));
          }
        }}
      />
    </>
  );
}

type Dialog = "instructions" | "paid" | "schedule" | "delete" | null;

function ConsultationDrawer({ id, canDelete, onClose }: { id: number | null; canDelete: boolean; onClose: () => void }) {
  const { data: c, isLoading, isError, error } = useLegacyConsultation(id);
  const [dialog, setDialog] = useState<Dialog>(null);
  const remove = useDeleteLegacyConsultation();

  return (
    <SlideOverDrawer
      isOpen={id !== null}
      onClose={onClose}
      widthClassName="max-w-[760px]"
      title={<h2 className="text-[17px] font-bold truncate">{c?.name || "Consultation"}</h2>}
      subtitle={c ? `${c.company ?? "No company"} · #${c.id}` : undefined}
      headerActions={
        c && canDelete ? (
          <button type="button" onClick={() => setDialog("delete")} aria-label="Delete consultation" className="rounded-full p-2 text-white/70 hover:bg-white/10 hover:text-red-300 cursor-pointer"><Trash2 size={16} /></button>
        ) : null
      }
    >
      <div className="flex-1 overflow-y-auto p-6">
        {id !== null && <LegacyDestination resource="consultation_applications" legacyId={id} />}
        {isLoading && <div className="flex items-center gap-2 text-[13px] text-gray-500"><Loader2 size={14} className="animate-spin" /> Loading…</div>}
        {isError && <ErrorState title="Could not load this consultation" description={errorMessage(error, "It may have been deleted.")} />}
        {c && <ConsultationBody c={c} />}
      </div>
      {c && (
        <div className="shrink-0 border-t border-gray-100 bg-[#F9FAFB] px-6 py-4 flex flex-wrap items-center justify-between gap-2">
          <StagePill stage={c.stage} />
          <div className="flex flex-wrap gap-2">
            {c.stage !== "scheduled" && c.stage !== "paid" && (
              <>
                <button type="button" onClick={() => setDialog("instructions")} className={ghostButtonClass}><HandCoins size={13} /> Payment instructions</button>
                <button type="button" onClick={() => setDialog("paid")} className={ghostButtonClass}><CreditCard size={13} /> Mark payment received</button>
              </>
            )}
            <button type="button" onClick={() => setDialog("schedule")} className={primaryButtonClass}><CalendarCheck size={13} /> {c.sessions.length ? "Reschedule" : "Schedule session"}</button>
          </div>
        </div>
      )}

      {c && dialog === "instructions" && <PaymentInstructionsModal c={c} onClose={() => setDialog(null)} />}
      {c && dialog === "paid" && <MarkPaidModal c={c} onClose={() => setDialog(null)} />}
      {c && dialog === "schedule" && <ScheduleModal c={c} onClose={() => setDialog(null)} />}
      <ConfirmActionModal
        isOpen={dialog === "delete"}
        tone="danger"
        title="Delete this consultation?"
        description="It will be deleted from the P23 Africa website with its payments, sessions and messages. This cannot be undone."
        confirmLabel="Delete"
        busy={remove.isPending}
        onClose={() => !remove.isPending && setDialog(null)}
        onConfirm={async () => {
          if (!c) return;
          try {
            toast.success((await remove.mutateAsync(c.id)).message);
            onClose();
          } catch (err) {
            toast.error(errorMessage(err, "Could not delete the consultation."));
          }
        }}
      />
    </SlideOverDrawer>
  );
}

function ConsultationBody({ c }: { c: ConsultationDetail }) {
  return (
    <div className="space-y-6">
      {c.sessions.length > 0 && (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
          {c.sessions.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[13px] text-emerald-900"><Video size={14} className="inline mr-1" /><strong>{formatDate(s.session_date)} at {s.session_time}</strong> ({s.timezone})</p>
              <div className="flex gap-3 text-[12px]">
                {s.meet_link && <a href={s.meet_link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-emerald-800 hover:underline">Google Meet <ExternalLink size={11} /></a>}
                {s.calendar_link && <a href={s.calendar_link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-emerald-800 hover:underline">Calendar <ExternalLink size={11} /></a>}
              </div>
            </div>
          ))}
        </section>
      )}

      <section>
        <h3 className="text-[13px] font-bold text-[#101828] mb-3">Client</h3>
        <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-4">
          <DetailField label="Email">{c.email ? <a href={`mailto:${c.email}`} className="text-[#17586a] hover:underline">{c.email}</a> : null}</DetailField>
          <DetailField label="Phone">{c.phone}</DetailField>
          <DetailField label="Company">{c.company}</DetailField>
          <DetailField label="Industry">{c.industry}</DetailField>
          <DetailField label="Website / handle">{c.website_or_handle}</DetailField>
          <DetailField label="Booked">{formatDateTime(c.created_at)}</DetailField>
          <DetailField label="Business" wide>{c.business_description}</DetailField>
          <DetailField label="Goals" wide>{c.selected_goals.join(", ")}</DetailField>
          <DetailField label="Challenges" wide>{c.selected_challenges.join(", ")}</DetailField>
          <DetailField label="Desired outcomes" wide>{c.desired_outcomes}</DetailField>
        </dl>
      </section>

      {(c.payment_assistance_note || c.payment_assistance_admin_note || c.payments.length > 0) && (
        <section>
          <h3 className="text-[13px] font-bold text-[#101828] mb-3">Payment</h3>
          {c.payment_assistance_note && <p className="mb-2 rounded-xl bg-violet-50 p-3 text-[12px] text-violet-900"><strong>Client asked for help:</strong> {c.payment_assistance_note}</p>}
          {c.payment_assistance_admin_note && <p className="mb-2 rounded-xl bg-[#F9FAFB] p-3 text-[12px] text-[#475467] whitespace-pre-line"><strong>Instructions sent:</strong> {c.payment_assistance_admin_note}</p>}
          {c.payments.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 py-2 text-[12px]">
              <span className="text-[#101828]">{p.currency} {p.amount?.toFixed(2)} · <span className="capitalize">{p.method}</span> <span className="font-mono text-[#98a2b3]">{p.reference}</span></span>
              <span className="flex items-center gap-2"><Pill tone={p.status === "successful" ? "green" : "amber"} capitalize>{p.status}</Pill> {formatDateTime(p.paid_at)}</span>
            </div>
          ))}
        </section>
      )}

      <ChatThread c={c} />
    </div>
  );
}

function ChatThread({ c }: { c: ConsultationDetail }) {
  const [message, setMessage] = useState("");
  const reply = useReplyLegacyConsultation();
  const markRead = useMarkLegacyMessageRead();

  async function send() {
    try {
      const result = await reply.mutateAsync({ id: c.id, message: message.trim() });
      if (result.email_sent) toast.success(result.message);
      else toast.warning(result.message);
      setMessage("");
    } catch (err) {
      toast.error(errorMessage(err, "Could not send the reply."));
    }
  }

  return (
    <section>
      <h3 className="text-[13px] font-bold text-[#101828] mb-3">Messages</h3>
      {c.messages.length === 0 ? (
        <p className="text-[12px] text-[#98a2b3]">No messages yet.</p>
      ) : (
        <ol className="space-y-2">
          {c.messages.map((m) => {
            const mine = m.sender_type === "admin";
            return (
              <li key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${mine ? "bg-[#022228] text-white" : "bg-[#F2F4F7] text-[#101828]"} ${!mine && !m.is_read ? "ring-2 ring-red-300" : ""}`}>
                  <p className="text-[13px] whitespace-pre-line break-words">{m.message}</p>
                  <div className={`mt-1 flex items-center gap-2 text-[10px] ${mine ? "text-white/60" : "text-[#98a2b3]"}`}>
                    <span>{m.sender_name} · {formatDateTime(m.sent_at)}</span>
                    {!mine && !m.is_read && (
                      <button type="button" disabled={markRead.isPending} onClick={() => markRead.mutateAsync({ id: c.id, messageId: m.id }).catch((err) => toast.error(errorMessage(err, "Could not update the message.")))} className="inline-flex items-center gap-0.5 font-semibold text-red-600 hover:underline cursor-pointer">
                        <CheckCheck size={11} /> Mark read
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <div className="mt-3 flex items-end gap-2">
        <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={2} maxLength={1000} placeholder={`Reply to ${c.name ?? "the client"} (sent by email)…`} aria-label="Reply" className={textareaClass} />
        <button type="button" onClick={send} disabled={reply.isPending || !message.trim()} className={`${primaryButtonClass} shrink-0`}>{reply.isPending ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />} Send</button>
      </div>
    </section>
  );
}

function PaymentInstructionsModal({ c, onClose }: { c: ConsultationDetail; onClose: () => void }) {
  const [text, setText] = useState(c.payment_assistance_admin_note ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const send = useSendLegacyPaymentInstructions();

  return (
    <FormModal
      isOpen
      title="Send payment instructions"
      onClose={() => !send.isPending && onClose()}
      width="max-w-[560px]"
      footer={
        <>
          <button type="button" onClick={onClose} disabled={send.isPending} className={ghostButtonClass}>Cancel</button>
          <button
            type="button"
            disabled={send.isPending || text.trim().length < 10}
            className={primaryButtonClass}
            onClick={async () => {
              try {
                const result = await send.mutateAsync({ id: c.id, instructions: text.trim() });
                if (result.email_sent) toast.success(result.message);
                else toast.warning(result.message);
                onClose();
              } catch (err) {
                setErrors(fieldErrors(err));
                toast.error(errorMessage(err, "Could not send the instructions."));
              }
            }}
          >
            {send.isPending && <Loader2 size={13} className="animate-spin" />} Email {c.email}
          </button>
        </>
      }
    >
      <Field label="Instructions" required hint="Bank transfer details or another way to pay the £75 consultation fee (10–5000 characters)." error={errors.instructions}>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} maxLength={5000} className={textareaClass} />
      </Field>
    </FormModal>
  );
}

function MarkPaidModal({ c, onClose }: { c: ConsultationDetail; onClose: () => void }) {
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const mark = useMarkLegacyConsultationPaid();

  return (
    <FormModal
      isOpen
      title="Record assisted payment"
      onClose={() => !mark.isPending && onClose()}
      width="max-w-[520px]"
      footer={
        <>
          <button type="button" onClick={onClose} disabled={mark.isPending} className={ghostButtonClass}>Cancel</button>
          <button
            type="button"
            disabled={mark.isPending}
            className={primaryButtonClass}
            onClick={async () => {
              try {
                toast.success((await mark.mutateAsync({ id: c.id, reference: reference.trim() || undefined, notes: notes.trim() || undefined })).message);
                onClose();
              } catch (err) {
                toast.error(errorMessage(err, "Could not record the payment."));
              }
            }}
          >
            {mark.isPending && <Loader2 size={13} className="animate-spin" />} Record £75.00 payment
          </button>
        </>
      }
    >
      <p className="mb-4 text-[12px] text-[#667085]">Use this when {c.name ?? "the client"} paid outside Stripe (e.g. bank transfer). The booking moves to &ldquo;To schedule&rdquo;.</p>
      <div className="space-y-4">
        <Field label="Payment reference" hint="Optional — one is generated if left blank."><input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={255} className={inputClass} /></Field>
        <Field label="Notes"><textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={1000} className={textareaClass} /></Field>
      </div>
    </FormModal>
  );
}

function ScheduleModal({ c, onClose }: { c: ConsultationDetail; onClose: () => void }) {
  const timezones = useMemo(() => {
    try {
      return Intl.supportedValuesOf("timeZone");
    } catch {
      return ["Africa/Lagos", "Europe/London", "UTC"];
    }
  }, []);
  const existing = c.sessions[0];
  const [date, setDate] = useState(existing?.session_date ?? "");
  const [time, setTime] = useState(existing?.session_time ?? "");
  const [tz, setTz] = useState(existing?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "Africa/Lagos");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const schedule = useScheduleLegacyConsultation();

  return (
    <FormModal
      isOpen
      title={existing ? "Reschedule consultation" : "Schedule consultation"}
      onClose={() => !schedule.isPending && onClose()}
      width="max-w-[520px]"
      footer={
        <>
          <button type="button" onClick={onClose} disabled={schedule.isPending} className={ghostButtonClass}>Cancel</button>
          <button
            type="button"
            disabled={schedule.isPending || !date || !time || !tz}
            className={primaryButtonClass}
            onClick={async () => {
              setErrors({});
              try {
                const result = await schedule.mutateAsync({ id: c.id, session_date: date, session_time: time, timezone: tz });
                toast.success(result.message);
                onClose();
              } catch (err) {
                setErrors(fieldErrors(err));
                toast.error(errorMessage(err, "Scheduling failed."));
              }
            }}
          >
            {schedule.isPending ? <Loader2 size={13} className="animate-spin" /> : <Video size={13} />} Create Google Meet & email
          </button>
        </>
      }
    >
      <p className="mb-4 text-[12px] text-[#667085]">
        Creates a 90-minute Google Meet on the P23 Africa calendar and emails {c.email} an invitation (.ics), plus a notification to the P23 team.
      </p>
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Date" required error={errors.session_date}><input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} /></Field>
        <Field label="Time" required error={errors.session_time}><input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={inputClass} /></Field>
        <Field label="Timezone" required error={errors.timezone} className="sm:col-span-2">
          <select value={tz} onChange={(e) => setTz(e.target.value)} className={inputClass}>
            {timezones.map((z) => <option key={z} value={z}>{z}</option>)}
          </select>
        </Field>
      </div>
    </FormModal>
  );
}
