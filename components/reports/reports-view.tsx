"use client";

import { useState } from "react";
import { CalendarClock, Download, FileText, Pencil, Play, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import ConfirmDeleteModal from "@/components/ui/confirm-delete-modal";
import { Button, Field, LoadingRows, Modal, PageHeader, Panel, errorText, fieldError, inputClass } from "@/components/marketing-ops/ops-ui";
import { useDeleteSavedReport, useGenerateReport, useReports, useRunSavedReport, useSaveReport } from "@/hooks/use-marketing-ops";
import { useTeamMembers } from "@/hooks/use-team-members";
import {
  downloadReportRun,
  type ReportCatalogItem,
  type ReportKind,
  type ReportRun,
  type ReportSchedule,
  type SavedReport,
  type SavedReportInput,
} from "@/lib/api/reports";
import { formatDateTime } from "@/lib/format";

const RANGE_LABEL: Record<string, string> = { "7d": "Last 7 days", "30d": "Last 30 days", "90d": "Last 90 days", "1y": "Last 12 months", all: "All time" };
const DAY_LABEL = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function scheduleText(r: SavedReport, tz: string): string {
  if (r.schedule === "none") return "Not scheduled";
  const hour = `${String(r.scheduleHour).padStart(2, "0")}:00`;
  const when = r.schedule === "weekly" ? `Every ${DAY_LABEL[r.scheduleDay ?? 1]}` : `Monthly on day ${r.scheduleDay}`;
  return `${when} at ${hour} (${tz.replace("Africa/", "").replace("Europe/", "")})`;
}

async function download(run: ReportRun) {
  try {
    toast.success(`Downloaded ${await downloadReportRun(run)}`);
  } catch (e) {
    toast.error(errorText(e, "Couldn't download the report."));
  }
}

/**
 * Reports: generate any report as a CSV, save the ones you use, and have them
 * emailed to the team every week or month. Every file stays downloadable for
 * the history period.
 */
export function ReportsView() {
  const { data, isLoading, isError, refetch } = useReports();
  const generate = useGenerateReport();
  const runSaved = useRunSavedReport();
  const remove = useDeleteSavedReport();
  const [editing, setEditing] = useState<SavedReport | { kind: ReportKind } | null>(null);
  const [deleting, setDeleting] = useState<SavedReport | null>(null);
  const [ranges, setRanges] = useState<Record<string, string>>({});

  function runNow(item: ReportCatalogItem) {
    const range = ranges[item.kind] ?? (item.ranges.includes("30d") ? "30d" : item.ranges[0]);
    generate.mutate({ kind: item.kind, range }, {
      onSuccess: (run) => download(run),
      onError: (e) => toast.error(errorText(e, "Couldn't generate the report.")),
    });
  }

  return (
    <div className="p23-light-page w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-12" data-testid="reports-view">
      <PageHeader
        eyebrow="REPORTS"
        title="Reports"
        subtitle="Download any report as a spreadsheet, or have it emailed to the team every week or month. Each report matches the page it comes from, with every figure defined at the end."
      />

      {isError ? (
        <ErrorState description="We couldn't load the reports." onRetry={() => refetch()} />
      ) : isLoading || !data ? (
        <LoadingRows rows={6} />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3" data-testid="reports-catalog">
            {data.catalog.map((item) => (
              <div key={item.kind} className="rounded-2xl bg-white border border-slate-200/80 p-4 shadow-2xs flex flex-col" data-testid={`report-kind-${item.kind}`}>
                <div className="flex items-center gap-2 text-[13.5px] font-bold text-[#070b16]">
                  <FileText className="w-4 h-4 text-[#0d9488]" /> {item.label}
                </div>
                <p className="text-[12px] text-[#64748b] mt-1 flex-1">{item.description}</p>
                <select aria-label={`Period for ${item.label}`} className={`${inputClass} mt-3`}
                  value={ranges[item.kind] ?? (item.ranges.includes("30d") ? "30d" : item.ranges[0])}
                  onChange={(e) => setRanges((r) => ({ ...r, [item.kind]: e.target.value }))}>
                  {item.ranges.map((r) => <option key={r} value={r}>{RANGE_LABEL[r] ?? r}</option>)}
                </select>
                <div className="flex gap-2 mt-3">
                  <Button variant="primary" onClick={() => runNow(item)} disabled={generate.isPending}>
                    <Download className="w-3.5 h-3.5" /> Download
                  </Button>
                  <Button onClick={() => setEditing({ kind: item.kind })}>
                    <CalendarClock className="w-3.5 h-3.5" /> Schedule
                  </Button>
                </div>
              </div>
            ))}
          </div>

          <Panel title="Saved & scheduled" testId="reports-saved"
            actions={<Button onClick={() => setEditing({ kind: data.catalog[0]?.kind ?? "executive" })}><Plus className="w-3.5 h-3.5" /> New</Button>}>
            {data.saved.length === 0 ? (
              <EmptyState icon={CalendarClock} title="Nothing scheduled yet"
                description="Save a report to run it in one click, or schedule it to arrive in the team's inbox every Monday." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.saved.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-[12.5px]" data-testid={`saved-report-${r.id}`}>
                    <div className="flex-1 min-w-[220px]">
                      <div className="font-semibold text-[#070b16]">{r.name}</div>
                      <div className="text-[11.5px] text-[#64748b]">
                        {data.catalog.find((c) => c.kind === r.kind)?.label} · {RANGE_LABEL[r.range] ?? r.range}
                        {r.options.attribution ? ` · ${r.options.attribution} touch` : ""}
                      </div>
                    </div>
                    <div className="text-[11.5px] text-[#475569] min-w-[220px]">
                      <div>{scheduleText(r, data.scheduleTimezone)}</div>
                      {r.schedule !== "none" ? (
                        <div className="text-[#94a3b8]">Next {formatDateTime(r.nextRunAt)} · to {r.recipients.length ? r.recipients.join(", ") : r.owner?.name ?? "owner"}</div>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-1">
                      <Button onClick={() => runSaved.mutate(r.id, { onSuccess: (run) => download(run), onError: (e) => toast.error(errorText(e, "Couldn't run the report.")) })}
                        disabled={runSaved.isPending}>
                        <Play className="w-3.5 h-3.5" /> Run
                      </Button>
                      <button type="button" aria-label={`Edit ${r.name}`} onClick={() => setEditing(r)} className="p-1.5 text-[#94a3b8] hover:text-[#070b16]"><Pencil className="w-3.5 h-3.5" /></button>
                      <button type="button" aria-label={`Delete ${r.name}`} onClick={() => setDeleting(r)} className="p-1.5 text-[#94a3b8] hover:text-[#dc2626]"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title={`History · files kept ${data.historyDays} days`} testId="reports-history">
            {data.runs.length === 0 ? (
              <p className="px-5 py-6 text-[12.5px] text-[#94a3b8]">Reports you download or that are emailed on a schedule appear here.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[12.5px]">
                  <thead>
                    <tr className="text-left text-[11px] uppercase tracking-wide text-[#94a3b8]">
                      <th className="px-5 py-2.5 font-semibold">Report</th>
                      <th className="px-3 py-2.5 font-semibold">Period</th>
                      <th className="px-3 py-2.5 font-semibold">How</th>
                      <th className="px-3 py-2.5 font-semibold">When</th>
                      <th className="px-3 py-2.5" />
                    </tr>
                  </thead>
                  <tbody>
                    {data.runs.map((run) => (
                      <tr key={run.id} className="border-t border-slate-100">
                        <td className="px-5 py-2.5 font-semibold text-[#070b16]">{run.name}</td>
                        <td className="px-3 py-2.5 text-[#475569]">{RANGE_LABEL[run.range] ?? run.range}</td>
                        <td className="px-3 py-2.5 text-[#475569]">
                          {run.trigger === "schedule" ? `Emailed to ${run.emailedTo.length} ${run.emailedTo.length === 1 ? "person" : "people"}` : `Downloaded by ${run.by ?? "someone"}`}
                        </td>
                        <td className="px-3 py-2.5 text-[#475569]">{formatDateTime(run.createdAt)}</td>
                        <td className="px-3 py-2.5 text-right">
                          {run.status === "ready" ? (
                            <Button onClick={() => download(run)}><Download className="w-3.5 h-3.5" /> CSV</Button>
                          ) : (
                            <span className={`text-[11.5px] ${run.status === "failed" ? "text-[#dc2626]" : "text-[#94a3b8]"}`} title={run.error ?? undefined}>
                              {run.status === "failed" ? "Failed" : "File removed"}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      )}

      {editing && data ? (
        <SavedReportForm catalog={data.catalog} report={"id" in editing ? editing : null}
          kind={editing.kind} timezone={data.scheduleTimezone} onClose={() => setEditing(null)} />
      ) : null}
      <ConfirmDeleteModal isOpen={deleting !== null} onClose={() => setDeleting(null)} title="Delete report"
        description={`Delete "${deleting?.name}"? Its schedule stops; files already generated stay in the history.`}
        onConfirm={() => deleting && remove.mutate(deleting.id, { onSuccess: () => toast.success("Report deleted") })} />
    </div>
  );
}

function SavedReportForm({ catalog, report, kind, timezone, onClose }: {
  catalog: ReportCatalogItem[];
  report: SavedReport | null;
  kind: ReportKind;
  timezone: string;
  onClose: () => void;
}) {
  const save = useSaveReport();
  const { data: team = [] } = useTeamMembers();
  const [form, setForm] = useState<SavedReportInput>(() => ({
    name: report?.name ?? `${catalog.find((c) => c.kind === kind)?.label ?? "Report"} · weekly`,
    kind: report?.kind ?? kind,
    range: report?.range ?? "7d",
    options: report?.options ?? {},
    schedule: report?.schedule ?? "weekly",
    schedule_day: report?.scheduleDay ?? 1,
    schedule_hour: report?.scheduleHour ?? 8,
    recipients: report?.recipients ?? [],
  }));
  const item = catalog.find((c) => c.kind === form.kind);
  const set = <K extends keyof SavedReportInput>(key: K, value: SavedReportInput[K]) => setForm((f) => ({ ...f, [key]: value }));
  const err = (field: string) => fieldError(save.error, field);
  const toggleRecipient = (email: string) =>
    set("recipients", form.recipients?.includes(email) ? form.recipients.filter((e) => e !== email) : [...(form.recipients ?? []), email]);

  return (
    <Modal title={report ? "Edit report" : "Save report"} onClose={onClose} testId="saved-report-form"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={save.isPending || !form.name.trim()}
            onClick={() => save.mutate({ ...form, id: report?.id }, { onSuccess: () => { toast.success("Report saved"); onClose(); } })}>
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </>
      }>
      {save.error && !err("name") && !err("recipients") && !err("schedule_day") && !err("range") ? (
        <p className="text-[12px] text-[#dc2626]">{errorText(save.error, "Couldn't save the report.")}</p>
      ) : null}
      <Field label="Name" error={err("name")}>
        <input className={inputClass} value={form.name} onChange={(e) => set("name", e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Report" error={err("kind")}>
          <select className={inputClass} value={form.kind} onChange={(e) => {
            const next = catalog.find((c) => c.kind === e.target.value);
            setForm((f) => ({ ...f, kind: e.target.value as ReportKind, options: {}, range: next?.ranges.includes(f.range) ? f.range : next?.ranges[0] ?? "30d" }));
          }}>
            {catalog.map((c) => <option key={c.kind} value={c.kind}>{c.label}</option>)}
          </select>
        </Field>
        <Field label="Period" error={err("range")}>
          <select className={inputClass} value={form.range} onChange={(e) => set("range", e.target.value)}>
            {item?.ranges.map((r) => <option key={r} value={r}>{RANGE_LABEL[r] ?? r}</option>)}
          </select>
        </Field>
        {item?.options.attribution ? (
          <Field label="Credit leads by">
            <select className={inputClass} value={form.options?.attribution ?? "last"} onChange={(e) => set("options", { attribution: e.target.value })}>
              <option value="last">Last touch</option>
              <option value="first">First touch</option>
            </select>
          </Field>
        ) : null}
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Email it" error={err("schedule")}>
          <select className={inputClass} value={form.schedule} onChange={(e) => {
            const schedule = e.target.value as ReportSchedule;
            setForm((f) => ({ ...f, schedule, schedule_day: schedule === "none" ? null : 1 }));
          }}>
            <option value="none">Don&apos;t email</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
          </select>
        </Field>
        {form.schedule !== "none" ? (
          <>
            <Field label={form.schedule === "weekly" ? "Day" : "Day of month"} error={err("schedule_day")}>
              <select className={inputClass} value={form.schedule_day ?? 1} onChange={(e) => set("schedule_day", Number(e.target.value))}>
                {form.schedule === "weekly"
                  ? DAY_LABEL.slice(1).map((d, i) => <option key={d} value={i + 1}>{d}</option>)
                  : Array.from({ length: 28 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
              </select>
            </Field>
            <Field label="At" hint={timezone} error={err("schedule_hour")}>
              <select className={inputClass} value={form.schedule_hour} onChange={(e) => set("schedule_hour", Number(e.target.value))}>
                {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{`${String(h).padStart(2, "0")}:00`}</option>)}
              </select>
            </Field>
          </>
        ) : null}
      </div>
      {form.schedule !== "none" ? (
        <Field label="Send to" error={err("recipients")} hint="Only team members can receive reports. With nobody ticked, it goes to you.">
          <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
            {team.filter((m) => m.email).map((m) => (
              <label key={m.id} className="flex items-center gap-2 px-3 py-2 text-[12.5px]">
                <input type="checkbox" checked={form.recipients?.includes(String(m.email).toLowerCase()) ?? false}
                  onChange={() => toggleRecipient(String(m.email).toLowerCase())} />
                <span className="font-medium text-[#070b16]">{m.name ?? m.email}</span>
                <span className="text-[#94a3b8]">{m.email}</span>
              </label>
            ))}
          </div>
        </Field>
      ) : null}
    </Modal>
  );
}
