"use client";

import { useMemo, useState } from "react";
import {
  BellRing,
  CalendarDays,
  Clock,
  Download,
  ExternalLink,
  Loader2,
  Lock,
  MapPin,
  MessageSquareHeart,
  Pencil,
  Plus,
  Star,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Card, DetailField, PageHeader, Pill, StatCard, TablePagination, formatDate, formatDateTime, inputClass, primaryButtonClass } from "@/components/legacy/legacy-ui";
import { Field, FilePicker, FormModal, HtmlEditor, HtmlPreview, SearchBox, SegmentedTabs, TranslationsEditor, fieldErrors, ghostButtonClass, useDebounced } from "@/components/legacy/legacy-form";
import { ConfirmActionModal, type ConfirmTone } from "@/components/legacy/confirm-action-modal";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import {
  useDeleteLegacyEvent,
  useLegacyBookingFields,
  useLegacyEvent,
  useLegacyEventBookings,
  useLegacyEventClicks,
  useLegacyEventFeedback,
  useLegacyEventHistory,
  useLegacyEvents,
  useLegacyEventStats,
  useSaveLegacyEvent,
  useSendLegacyEventFeedback,
  useSendLegacyEventReminder,
} from "@/hooks/use-legacy-modules";
import { EVENT_DISPLAY_LABELS, exportLegacyEventBookings, type EventDisplay, type EventFilters, type EventFormValues, type LegacyEvent } from "@/lib/api/legacy-modules";
import { MarketingApiError } from "@/lib/api/marketing-engine";

const errorMessage = (err: unknown, fallback: string) => (err instanceof MarketingApiError ? err.message : fallback);

export default function LegacyEventsPage() {
  const [filters, setFilters] = useState<EventFilters>({ page: 1, per_page: 12, period: "" });
  const [search, setSearch] = useState("");
  const debounced = useDebounced(search.trim());
  const query = useMemo(() => ({ ...filters, search: debounced || undefined }), [filters, debounced]);

  const list = useLegacyEvents(query);
  const stats = useLegacyEventStats();
  const [openId, setOpenId] = useState<number | null>(null);
  const [editing, setEditing] = useState<LegacyEvent | "new" | null>(null);

  const rows = list.data?.data ?? [];

  return (
    <>
      <PageHeader
        title="Events"
        description="Events published on the P23 Africa website. Changes here go live on the website, with the same attendee emails as the old dashboard."
        actions={
          <button type="button" onClick={() => setEditing("new")} className={primaryButtonClass}>
            <Plus size={14} /> New event
          </button>
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="Upcoming" value={stats.data?.upcoming ?? 0} loading={stats.isLoading} />
        <StatCard label="Past" value={stats.data?.past ?? 0} loading={stats.isLoading} />
        <StatCard label="Bookings" value={stats.data?.bookings ?? 0} loading={stats.isLoading} />
        <StatCard label="Feedback" value={stats.data?.feedback ?? 0} loading={stats.isLoading} />
      </div>

      <Card className="p-4">
        <div className="flex flex-col lg:flex-row gap-2 lg:items-center justify-between">
          <SegmentedTabs
            label="Period"
            value={filters.period ?? ""}
            onChange={(period) => setFilters((f) => ({ ...f, period, page: 1 }))}
            tabs={[
              { value: "", label: "All", count: stats.data?.total },
              { value: "upcoming", label: "Upcoming", count: stats.data?.upcoming },
              { value: "past", label: "Past", count: stats.data?.past },
            ]}
          />
          <div className="flex flex-col sm:flex-row gap-2 lg:w-[480px]">
            <SearchBox value={search} onChange={(s) => { setSearch(s); setFilters((f) => ({ ...f, page: 1 })); }} placeholder="Search title or venue…" label="Search events" />
            <select
              aria-label="Visibility"
              value={filters.visibility ?? ""}
              onChange={(e) => setFilters((f) => ({ ...f, visibility: e.target.value as EventFilters["visibility"], page: 1 }))}
              className={`${inputClass} sm:w-36`}
            >
              <option value="">All types</option>
              <option value="public">Public</option>
              <option value="private">Private</option>
            </select>
          </div>
        </div>

        <div className="mt-4">
          {list.isError ? (
            <ErrorState title="Could not load events" description={errorMessage(list.error, "Please try again.")} onRetry={() => void list.refetch()} />
          ) : list.isLoading ? (
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-64 rounded-2xl bg-gray-50 animate-pulse" />)}
            </div>
          ) : rows.length === 0 ? (
            <EmptyState icon={CalendarDays} title="No events" description="Nothing matches these filters." />
          ) : (
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {rows.map((e) => <EventCard key={e.id} event={e} onOpen={() => setOpenId(e.id)} />)}
            </div>
          )}
        </div>

        <TablePagination result={list.data} fetching={list.isFetching} onPageChange={(page) => setFilters((f) => ({ ...f, page }))} />
      </Card>

      <EventDrawer key={`drawer-${openId ?? "closed"}`} id={openId} onClose={() => setOpenId(null)} onEdit={(e) => setEditing(e)} />
      {editing && <EventFormModal key={`form-${editing === "new" ? "new" : editing.id}`} event={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={(id) => setOpenId(id)} />}
    </>
  );
}

function EventCard({ event: e, onOpen }: { event: LegacyEvent; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="group text-left rounded-2xl border border-gray-100 bg-[#F9FAFB] overflow-hidden hover:shadow-md hover:border-[#2ae9c9]/50 transition cursor-pointer">
      <div className="relative h-32 bg-[linear-gradient(135deg,#103f4c,#17586a)]">
        {e.image_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={e.image_url} alt="" className="h-full w-full object-cover" loading="lazy" />
        )}
        <div className="absolute left-3 top-3 flex gap-1.5">
          {e.is_past ? <Pill tone="slate">Past</Pill> : <Pill tone="green">Upcoming</Pill>}
          {e.visibility === "private" && <Pill tone="violet"><Lock size={10} /> Private</Pill>}
        </div>
      </div>
      <div className="p-4">
        <p className="text-[14px] font-bold text-[#101828] line-clamp-2 group-hover:text-[#17586a]">{e.title}</p>
        {e.subtitle && <p className="mt-0.5 text-[12px] text-[#667085] line-clamp-1">{e.subtitle}</p>}
        <div className="mt-3 space-y-1 text-[12px] text-[#475467]">
          <p className="flex items-center gap-1.5"><CalendarDays size={12} /> {formatDate(e.event_date)} {e.event_time && <><Clock size={12} className="ml-1" /> {e.event_time}</>}</p>
          <p className="flex items-center gap-1.5 truncate"><MapPin size={12} /> {e.venue || "—"}</p>
          <p className="flex items-center gap-1.5"><Users size={12} /> {e.bookings_count ?? 0} booking(s) · {e.feedback_count ?? 0} feedback</p>
        </div>
      </div>
    </button>
  );
}

type DrawerTab = "details" | "bookings" | "feedback" | "clicks" | "history";
type PendingAction = { kind: "reminder"; type: "24hr" | "15min" } | { kind: "feedback" } | { kind: "delete" } | null;

function EventDrawer({ id, onClose, onEdit }: { id: number | null; onClose: () => void; onEdit: (e: LegacyEvent) => void }) {
  const { data: e, isLoading, isError, error } = useLegacyEvent(id);
  const [tab, setTab] = useState<DrawerTab>("details");
  const [pending, setPending] = useState<PendingAction>(null);
  const reminder = useSendLegacyEventReminder();
  const feedback = useSendLegacyEventFeedback();
  const remove = useDeleteLegacyEvent();
  const busy = reminder.isPending || feedback.isPending || remove.isPending;

  async function run() {
    if (!e || !pending) return;
    try {
      if (pending.kind === "reminder") toast.success((await reminder.mutateAsync({ id: e.id, type: pending.type })).message);
      else if (pending.kind === "feedback") toast.success((await feedback.mutateAsync(e.id)).message);
      else {
        await remove.mutateAsync(e.id);
        toast.success("Event deleted.");
        onClose();
      }
      setPending(null);
    } catch (err) {
      toast.error(errorMessage(err, "The P23 Africa website did not complete the action."));
    }
  }

  const attendees = e?.bookings_count ?? 0;
  const copy: Record<NonNullable<PendingAction>["kind"], { title: string; description: string; label: string; tone: ConfirmTone }> = {
    reminder: {
      title: `Send the ${pending?.kind === "reminder" ? pending.type : ""} reminder?`,
      description: `All ${attendees} registered attendee(s) will be emailed a reminder with the event link.`,
      label: "Send reminder",
      tone: "positive",
    },
    feedback: { title: "Ask attendees for feedback?", description: `All ${attendees} attendee(s) will be emailed a feedback form.`, label: "Send emails", tone: "positive" },
    delete: { title: "Delete this event?", description: "It will be removed from the P23 Africa website together with its bookings and feedback. This cannot be undone.", label: "Delete", tone: "danger" },
  };
  const c = pending ? copy[pending.kind] : null;

  return (
    <SlideOverDrawer
      isOpen={id !== null}
      onClose={onClose}
      widthClassName="max-w-[760px]"
      title={<h2 className="text-[17px] font-bold truncate">{e?.title || "Event"}</h2>}
      subtitle={e ? `${formatDate(e.event_date)} · ${e.event_time ?? ""} · #${e.id}` : undefined}
      headerActions={
        e ? (
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => onEdit(e)} aria-label="Edit event" className="rounded-full p-2 text-white/70 hover:bg-white/10 hover:text-white cursor-pointer"><Pencil size={16} /></button>
            <button type="button" onClick={() => setPending({ kind: "delete" })} aria-label="Delete event" className="rounded-full p-2 text-white/70 hover:bg-white/10 hover:text-red-300 cursor-pointer"><Trash2 size={16} /></button>
          </div>
        ) : null
      }
    >
      <div className="shrink-0 border-b border-gray-100 px-6 pt-4 pb-3 overflow-x-auto">
        <SegmentedTabs
          label="Event sections"
          value={tab}
          onChange={setTab}
          tabs={[
            { value: "details", label: "Details" },
            { value: "bookings", label: "Bookings", count: e?.bookings_count },
            { value: "feedback", label: "Feedback", count: e?.feedback_count },
            { value: "clicks", label: "Clicks" },
            { value: "history", label: "Updates" },
          ]}
        />
      </div>
      <div className="flex-1 overflow-y-auto p-6">
        {isLoading && <div className="flex items-center gap-2 text-[13px] text-gray-500"><Loader2 size={14} className="animate-spin" /> Loading…</div>}
        {isError && <ErrorState title="Could not load this event" description={errorMessage(error, "It may have been deleted.")} />}
        {e && tab === "details" && <EventDetails event={e} />}
        {e && tab === "bookings" && <EventBookings id={e.id} />}
        {e && tab === "feedback" && <EventFeedbackList id={e.id} />}
        {e && tab === "clicks" && <EventClickStats id={e.id} />}
        {e && tab === "history" && <EventHistoryList id={e.id} />}
      </div>
      {e && (
        <div className="shrink-0 border-t border-gray-100 bg-[#F9FAFB] px-6 py-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-[#667085]">
            24h reminder: {e.reminder_24hr_sent_at ? formatDateTime(e.reminder_24hr_sent_at) : "not sent"} · 15min: {e.reminder_15min_sent_at ? formatDateTime(e.reminder_15min_sent_at) : "not sent"}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy || attendees === 0} onClick={() => setPending({ kind: "reminder", type: "24hr" })} className={ghostButtonClass}><BellRing size={13} /> 24h reminder</button>
            <button type="button" disabled={busy || attendees === 0} onClick={() => setPending({ kind: "reminder", type: "15min" })} className={ghostButtonClass}><BellRing size={13} /> 15min reminder</button>
            <button type="button" disabled={busy || attendees === 0} onClick={() => setPending({ kind: "feedback" })} className={primaryButtonClass}><MessageSquareHeart size={13} /> Request feedback</button>
          </div>
        </div>
      )}
      <ConfirmActionModal isOpen={c !== null} tone={c?.tone ?? "positive"} title={c?.title ?? ""} description={c?.description ?? ""} confirmLabel={c?.label ?? "Confirm"} busy={busy} onConfirm={run} onClose={() => !busy && setPending(null)} />
    </SlideOverDrawer>
  );
}

function EventDetails({ event: e }: { event: LegacyEvent }) {
  const translations = Object.entries(e.translations ?? {}).filter(([, v]) => v && Object.values(v).some(Boolean));
  return (
    <div className="space-y-6">
      {e.image_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={e.image_url} alt="" className="w-full max-h-64 object-cover rounded-2xl border border-gray-100" />
      )}
      <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-4">
        <DetailField label="Subtitle" wide>{e.subtitle}</DetailField>
        <DetailField label="Date">{formatDate(e.event_date)}</DetailField>
        <DetailField label="Time">{e.event_time}</DetailField>
        <DetailField label="Venue">{e.venue}</DetailField>
        <DetailField label="Visibility"><span className="capitalize">{e.visibility}</span></DetailField>
        <DetailField label="Shown on">{e.display ? EVENT_DISPLAY_LABELS[e.display] : null}</DetailField>
        <DetailField label="Event link">{e.link ? <a href={e.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#17586a] hover:underline break-all">{e.link} <ExternalLink size={11} /></a> : null}</DetailField>
        <DetailField label="Booking form fields" wide>{e.booking_fields.join(", ")}</DetailField>
        <DetailField label="Translations">{translations.length ? translations.map(([l]) => l.toUpperCase()).join(", ") : "English only"}</DetailField>
        <DetailField label="Last updated">{formatDateTime(e.updated_at)}</DetailField>
      </dl>
      <section>
        <h3 className="text-[13px] font-bold text-[#101828] mb-2">Description</h3>
        <HtmlPreview html={e.description} height={300} title="Event description" />
      </section>
    </div>
  );
}

function EventBookings({ id }: { id: number }) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const debounced = useDebounced(search.trim());
  const q = useLegacyEventBookings(id, { search: debounced || undefined, page });
  const rows = q.data?.data ?? [];

  return (
    <div>
      <div className="flex gap-2">
        <SearchBox value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search name, email, organization…" label="Search bookings" />
        <button type="button" onClick={() => exportLegacyEventBookings(id).catch((err) => toast.error(errorMessage(err, "Export failed.")))} className={ghostButtonClass}><Download size={13} /> CSV</button>
      </div>
      {q.isLoading ? <p className="mt-4 text-[13px] text-gray-500">Loading…</p> : rows.length === 0 ? (
        <EmptyState icon={Users} title="No bookings" description="Nobody has booked a seat yet." />
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[620px] text-left text-[12px]">
            <thead><tr className="text-[#667085]"><th className="py-2 pr-3 font-medium">Attendee</th><th className="py-2 pr-3 font-medium">Organization</th><th className="py-2 pr-3 font-medium">Phone</th><th className="py-2 pr-3 font-medium">Seat</th><th className="py-2 font-medium">Booked</th></tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id} className="border-t border-gray-100 align-top">
                  <td className="py-2 pr-3"><p className="font-semibold text-[#101828]">{s.name}</p><p className="text-[#667085]">{s.email}</p>{s.job_title && <p className="text-[#98a2b3]">{s.job_title}</p>}</td>
                  <td className="py-2 pr-3 text-[#475467]">{s.organization || "—"}{s.location && <p className="text-[#98a2b3]">{s.location}</p>}</td>
                  <td className="py-2 pr-3 text-[#475467]">{s.phone || "—"}</td>
                  <td className="py-2 pr-3 font-mono text-[#475467]">{s.seat_code || "—"}</td>
                  <td className="py-2 text-[#475467] whitespace-nowrap">{formatDateTime(s.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <TablePagination result={q.data} fetching={q.isFetching} onPageChange={setPage} />
    </div>
  );
}

function EventFeedbackList({ id }: { id: number }) {
  const q = useLegacyEventFeedback(id, true);
  if (q.isLoading) return <p className="text-[13px] text-gray-500">Loading…</p>;
  const rows = q.data?.data ?? [];
  if (rows.length === 0) return <EmptyState icon={MessageSquareHeart} title="No feedback yet" description="Send a feedback request after the event." />;
  return (
    <div className="space-y-3">
      {q.data?.meta.average_rating !== null && (
        <p className="text-[13px] text-[#475467]">Average rating <strong className="text-[#101828]">{q.data?.meta.average_rating}</strong> from {q.data?.meta.count} response(s)</p>
      )}
      {rows.map((f) => (
        <div key={f.id} className="rounded-2xl border border-gray-100 bg-[#F9FAFB] p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[12px] font-semibold text-[#101828]">{f.email || "Anonymous"}</p>
            <span className="inline-flex items-center gap-1 text-[12px] text-amber-600"><Star size={12} fill="currentColor" /> {f.rating ?? "—"}</span>
          </div>
          {f.comments && <p className="mt-2 text-[13px] text-[#475467] whitespace-pre-line">{f.comments}</p>}
          <p className="mt-2 text-[11px] text-[#98a2b3]">{formatDateTime(f.created_at)}</p>
        </div>
      ))}
    </div>
  );
}

function EventClickStats({ id }: { id: number }) {
  const [filter, setFilter] = useState("all");
  const q = useLegacyEventClicks(id, filter, true);
  return (
    <div>
      <SegmentedTabs label="Period" value={filter} onChange={setFilter} tabs={[{ value: "all", label: "All time" }, { value: "today", label: "Today" }, { value: "7days", label: "7 days" }, { value: "30days", label: "30 days" }]} />
      <div className="mt-4 grid grid-cols-2 gap-3">
        <StatCard label="Unique devices" value={q.data?.unique_clicks ?? 0} loading={q.isLoading} />
        <StatCard label="All clicks (incl. revisits)" value={q.data?.all_clicks ?? 0} loading={q.isLoading} />
        <StatCard label="Mobile" value={q.data?.mobile_clicks ?? 0} loading={q.isLoading} />
        <StatCard label="Desktop" value={q.data?.desktop_clicks ?? 0} loading={q.isLoading} />
      </div>
      <p className="mt-3 text-[11px] text-[#98a2b3]">Click tracking is synced from the website every 10 minutes.</p>
    </div>
  );
}

function EventHistoryList({ id }: { id: number }) {
  const q = useLegacyEventHistory(id, true);
  if (q.isLoading) return <p className="text-[13px] text-gray-500">Loading…</p>;
  const rows = q.data ?? [];
  if (rows.length === 0) return <EmptyState icon={Clock} title="No updates recorded" description="Edits made after the event was created appear here." />;
  return (
    <ol className="space-y-3">
      {rows.map((h) => (
        <li key={h.id} className="rounded-2xl border border-gray-100 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[12px] font-semibold text-[#101828]">{h.changed_fields.length ? `Changed ${h.changed_fields.join(", ")}` : "Saved without attendee-facing changes"}</p>
            <span className="text-[11px] text-[#98a2b3]">{formatDateTime(h.created_at)}</span>
          </div>
          {h.changed_fields.filter((f) => f !== "description").map((f) => (
            <p key={f} className="mt-1 text-[12px] text-[#475467]"><span className="capitalize">{f.replace("_", " ")}</span>: <s className="text-[#98a2b3]">{h.old_values[f] || "—"}</s> → {h.new_values[f] || "—"}</p>
          ))}
          {h.notifications_requested && <p className="mt-1 text-[11px] text-emerald-700">Attendees notified: {h.notified_attendees_count}</p>}
        </li>
      ))}
    </ol>
  );
}

function emptyForm(e: LegacyEvent | null): EventFormValues {
  return {
    title: e?.title ?? "",
    subtitle: e?.subtitle ?? "",
    description: e?.description ?? "",
    link: e?.link ?? "",
    event_date: e?.event_date ?? "",
    event_time: e?.event_time ?? "",
    venue: e?.venue ?? "",
    visibility: e ? undefined : "public",
    display: (e?.display as EventDisplay) ?? "open_to_all",
    booking_fields: e?.booking_fields ?? ["name", "email"],
    translations: e?.translations ?? {},
    image: null,
    remove_image: false,
    notify_attendees: false,
  };
}

function EventFormModal({ event, onClose, onSaved }: { event: LegacyEvent | null; onClose: () => void; onSaved: (id: number) => void }) {
  // The list row has no description/translations; load the full record when editing.
  const detail = useLegacyEvent(event?.id ?? null);
  if (event && !detail.data) {
    return (
      <FormModal isOpen title="Edit event" onClose={onClose} footer={null}>
        {detail.isError ? <ErrorState title="Could not load the event" description={errorMessage(detail.error, "Please try again.")} /> : <p className="flex items-center gap-2 text-[13px] text-gray-500"><Loader2 size={14} className="animate-spin" /> Loading…</p>}
      </FormModal>
    );
  }
  return <EventForm event={detail.data ?? null} onClose={onClose} onSaved={onSaved} />;
}

function EventForm({ event, onClose, onSaved }: { event: LegacyEvent | null; onClose: () => void; onSaved: (id: number) => void }) {
  const [v, setV] = useState<EventFormValues>(() => emptyForm(event));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useSaveLegacyEvent();
  const fields = useLegacyBookingFields();
  const set = <K extends keyof EventFormValues>(k: K, value: EventFormValues[K]) => setV((s) => ({ ...s, [k]: value }));

  async function submit() {
    setErrors({});
    try {
      const result = await save.mutateAsync({ id: event?.id ?? null, values: v });
      toast.success(result.message);
      onClose();
      if (result.data?.id) onSaved(result.data.id);
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errorMessage(err, "Could not save the event."));
    }
  }

  return (
    <FormModal
      isOpen
      title={event ? "Edit event" : "New event"}
      onClose={() => !save.isPending && onClose()}
      width="max-w-[820px]"
      footer={
        <>
          {event && (
            <label className="mr-auto flex items-center gap-2 text-[12px] text-[#344054]">
              <input type="checkbox" checked={!!v.notify_attendees} onChange={(e) => set("notify_attendees", e.target.checked)} className="h-4 w-4 accent-[#17586a]" />
              Email attendees about date, time, venue or link changes
            </label>
          )}
          <button type="button" onClick={onClose} disabled={save.isPending} className={ghostButtonClass}>Cancel</button>
          <button type="button" onClick={submit} disabled={save.isPending} className={primaryButtonClass}>
            {save.isPending && <Loader2 size={13} className="animate-spin" />} {event ? "Save changes" : "Publish event"}
          </button>
        </>
      }
    >
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Title" required error={errors.title} className="sm:col-span-2"><input value={v.title} onChange={(e) => set("title", e.target.value)} className={inputClass} maxLength={255} /></Field>
        <Field label="Subtitle" error={errors.subtitle} className="sm:col-span-2"><input value={v.subtitle} onChange={(e) => set("subtitle", e.target.value)} className={inputClass} maxLength={255} /></Field>
        <Field label="Date" required error={errors.event_date}><input type="date" value={v.event_date} onChange={(e) => set("event_date", e.target.value)} className={inputClass} /></Field>
        <Field label="Time" required error={errors.event_time}><input type="time" value={v.event_time} onChange={(e) => set("event_time", e.target.value)} className={inputClass} /></Field>
        <Field label="Venue" required error={errors.venue}><input value={v.venue} onChange={(e) => set("venue", e.target.value)} className={inputClass} placeholder="Online, or the address" /></Field>
        {event ? (
          <Field label="Visibility" hint="Fixed after the event is created."><input value={event.visibility ?? ""} disabled className={`${inputClass} capitalize bg-gray-50`} /></Field>
        ) : (
          <Field label="Visibility" required error={errors.visibility}>
            <select value={v.visibility} onChange={(e) => set("visibility", e.target.value as EventFormValues["visibility"])} className={inputClass}>
              <option value="public">Public — joins via the event link</option>
              <option value="private">Private — unique access code per seat</option>
            </select>
          </Field>
        )}
        <Field label="Show on" required error={errors.display}>
          <select value={v.display} onChange={(e) => set("display", e.target.value as EventDisplay)} className={inputClass}>
            {Object.entries(EVENT_DISPLAY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </Field>
        <Field label="Event link" error={errors.link} hint={(event?.visibility ?? v.visibility) === "private" ? "Private events don't use a public link." : "Zoom / Meet / registration URL"}>
          <input type="url" value={v.link} onChange={(e) => set("link", e.target.value)} className={inputClass} placeholder="https://" disabled={(event?.visibility ?? v.visibility) === "private"} />
        </Field>
        <div className="sm:col-span-2">
          <FilePicker label="Image" kind="image" accept="image/jpeg,image/png,image/gif" hint="JPG, PNG or GIF, up to 2 MB." file={v.image ?? null} currentUrl={event?.image_url} removed={v.remove_image} onFile={(f) => set("image", f)} onRemoveChange={(r) => set("remove_image", r)} error={errors.image} />
        </div>
        <div className="sm:col-span-2">
          <Field label="Description" required error={errors.description}><HtmlEditor value={v.description} onChange={(d) => set("description", d)} /></Field>
        </div>
        <div className="sm:col-span-2">
          <p className="text-[12px] font-semibold text-[#344054]">Booking form fields</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {(fields.data ?? []).map((f) => {
              const checked = v.booking_fields.includes(f.field);
              return (
                <label key={f.field} className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[12px] ${checked ? "border-[#2ae9c9] bg-[#e6fbf7] text-[#0b6b5c]" : "border-gray-200 text-[#475467]"} ${f.required ? "opacity-80" : "cursor-pointer"}`}>
                  <input
                    type="checkbox"
                    className="h-3.5 w-3.5 accent-[#17586a]"
                    checked={checked}
                    disabled={f.required}
                    onChange={(e) => set("booking_fields", e.target.checked ? [...v.booking_fields, f.field] : v.booking_fields.filter((x) => x !== f.field))}
                  />
                  {f.label}
                </label>
              );
            })}
          </div>
        </div>
        <div className="sm:col-span-2">
          <TranslationsEditor
            value={v.translations}
            onChange={(t) => set("translations", t)}
            fields={[{ key: "title", label: "Title" }, { key: "subtitle", label: "Subtitle" }, { key: "venue", label: "Venue" }, { key: "description", label: "Description", html: true }]}
          />
        </div>
      </div>
      {event && <p className="mt-4 text-[11px] text-[#98a2b3]">Saving updates the live event on the P23 Africa website.</p>}
    </FormModal>
  );
}
