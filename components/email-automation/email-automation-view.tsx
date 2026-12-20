"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Ban, Mail, Pause, Pencil, Play, Plus, Search, Trash2, UserMinus, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import ConfirmDeleteModal from "@/components/ui/confirm-delete-modal";
import {
  Button,
  Field,
  LoadingRows,
  Modal,
  PageHeader,
  Panel,
  Segmented,
  StatCard,
  errorText,
  fieldError,
  inputClass,
} from "@/components/marketing-ops/ops-ui";
import {
  useAddSuppression,
  useCreateSequence,
  useDeleteSequence,
  useEnrollLeads,
  useRemoveEnrollment,
  useRemoveSuppression,
  useSequence,
  useSequences,
  useSetSequenceStatus,
  useSuppressions,
  useUpdateSequence,
} from "@/hooks/use-marketing-ops";
import { useLeads } from "@/hooks/use-crm";
import { useTeamMembers } from "@/hooks/use-team-members";
import { getActiveCompanyContext } from "@/lib/company-context";
import { useAuthStore } from "@/store/auth";
import { ENGINE_LABELS, ENGINE_SLUGS } from "@/lib/api/contracts/customers";
import type { SequenceDetail, SequenceInput, SequenceStatus, SequenceSummary, SequenceTrigger } from "@/lib/api/email-sequences";
import { formatCompactNumber, formatDateTime } from "@/lib/format";

export const TYPE_LABEL: Record<string, string> = {
  sequential_nurture: "Nurture",
  onboarding_welcome: "Onboarding & welcome",
  behavioral_trigger: "Intent follow-up",
  re_engagement_winback: "Re-engagement",
  event_programme_countdown: "Event countdown",
  milestone_renewal: "Renewal",
};

const TONE_LABEL: Record<string, string> = {
  executive_corporate: "Executive",
  warm_consultative: "Warm & consultative",
  founder_casual: "Founder to founder",
  urgent_action: "Deadline-driven",
};

export const TRIGGER_LABEL: Record<SequenceTrigger, string> = {
  manual: "People you add",
  lead_created: "Every new CRM lead",
  lead_qualified: "Every lead that qualifies",
};

const EXIT_LABEL: Record<string, string> = {
  replied: "Replied",
  unsubscribed: "Unsubscribed",
  suppressed: "On the do-not-email list",
  lead_lost: "Lead lost",
  removed: "Removed",
  send_failed: "Couldn't send",
  lead_deleted: "Lead deleted",
};

const SKIP_LABEL: Record<string, string> = {
  no_email: "without an email",
  suppressed: "on the do-not-email list",
  already_enrolled: "already in it",
  lost: "lost",
};

const STATUS_STYLE: Record<SequenceStatus, string> = {
  active: "bg-emerald-50 text-emerald-700",
  paused: "bg-amber-50 text-amber-700",
  draft: "bg-slate-100 text-slate-600",
};

type StepInput = SequenceInput["steps"][number];

/** First drafts for each kind of sequence (guides/email-automation-ai-specs.md), to edit before starting. */
const STARTERS: Record<string, StepInput[]> = {
  sequential_nurture: [
    {
      delay_hours: 0,
      subject: "{{first_name}}, entering {{corridor_market|a new African market}}",
      body_text:
        "Hi {{first_name|there}},\n\nThanks for getting in touch with P23 Africa. Teams like {{company_name|yours}} usually ask us three things first: which market to start in, what it costs, and how long it takes.\n\nWould a 20-minute call next week help?\n\n{{owner_name}}",
    },
    {
      delay_hours: 72,
      subject: "A quick example",
      body_text:
        "Hi {{first_name|there}},\n\nA short note on how a recent client set up in Lagos in under 90 days, and what they'd do differently.\n\nHappy to walk you through it.\n\n{{owner_name}}",
    },
    {
      delay_hours: 96,
      subject: "Still exploring?",
      body_text:
        "Hi {{first_name|there}},\n\nIf the timing isn't right, no problem. Reply with a date that suits and I'll follow up then.\n\n{{owner_name}}",
    },
  ],
  onboarding_welcome: [
    {
      delay_hours: 0,
      subject: "Welcome to P23 Africa, {{first_name}}",
      body_text: "Hi {{first_name|there}},\n\nWelcome aboard. I'm {{owner_name}}, your contact at P23. Here's what happens in your first two weeks…\n\n{{owner_name}}",
    },
    {
      delay_hours: 48,
      subject: "Your first milestone",
      body_text: "Hi {{first_name|there}},\n\nA reminder of the first milestone we agreed, and how to reach me.\n\n{{owner_name}}",
    },
  ],
  re_engagement_winback: [
    {
      delay_hours: 0,
      subject: "Checking in, {{first_name}}",
      body_text: "Hi {{first_name|there}},\n\nIt's been a while. Is expansion still on the agenda for {{company_name|your team}}?\n\n{{owner_name}}",
    },
    {
      delay_hours: 96,
      subject: "Should I close your file?",
      body_text:
        "Hi {{first_name|there}},\n\nI don't want to crowd your inbox. If now isn't the time, just say so and I'll close your file.\n\n{{owner_name}}",
    },
  ],
};
const BLANK_STEP: StepInput = { delay_hours: 72, subject: "", body_text: "" };

/** "straight away", "3 days", "5 hours". */
export function waitText(hours: number): string {
  if (hours === 0) return "straight away";
  if (hours % 24 === 0) return `${hours / 24} day${hours === 24 ? "" : "s"}`;
  return `${hours} hour${hours === 1 ? "" : "s"}`;
}

/**
 * Email Automation: sequences of timed emails sent from a team member's
 * connected mailbox to CRM leads. Replies, unsubscribes and lost leads stop a
 * sequence; the send window and frequency cap are in Settings → Email automation.
 */
export function EmailAutomationView() {
  const [tab, setTab] = useState<"sequences" | "suppressions">("sequences");
  const [openId, setOpenId] = useState<number | null>(null);
  const [editing, setEditing] = useState<SequenceDetail | "new" | null>(null);
  const { data, isLoading, isError, refetch } = useSequences();

  return (
    <div className="p23-light-page w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-12" data-testid="email-automation-view">
      <PageHeader
        eyebrow="EMAIL AUTOMATION"
        title="Email Automation"
        subtitle="Sequences of follow-up emails sent from your own mailbox to CRM leads. A reply, an unsubscribe or a lost deal stops them automatically."
        actions={
          <>
            <Segmented
              label="Section"
              value={tab}
              onChange={setTab}
              options={[
                { value: "sequences", label: "Sequences" },
                { value: "suppressions", label: "Do not email" },
              ]}
            />
            <Button variant="primary" onClick={() => setEditing("new")} data-testid="email-automation-new">
              <Plus className="w-3.5 h-3.5" /> New sequence
            </Button>
          </>
        }
      />

      {isError ? (
        <ErrorState description="We couldn't load Email Automation." onRetry={() => refetch()} />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
            <StatCard label="Active sequences" testId="ea-kpi-active" value={data ? data.totals.active : "…"} />
            <StatCard
              label="People in a sequence"
              testId="ea-kpi-in"
              value={data ? formatCompactNumber(data.totals.inAutomation) : "…"}
              definition={{ what: "Leads with an email still to come.", how: "Active enrolments across every sequence." }}
            />
            <StatCard label="Emails sent · 30 days" testId="ea-kpi-sent" value={data ? formatCompactNumber(data.totals.sent30d) : "…"} />
            <StatCard
              label="Do not email"
              testId="ea-kpi-suppressed"
              value={data ? formatCompactNumber(data.totals.suppressed) : "…"}
              definition={{ what: "Addresses automated email never goes to.", how: "People who unsubscribed, bounced, or were added by the team." }}
            />
          </div>

          {tab === "sequences" ? (
            <Panel title="Sequences" testId="ea-sequences">
              {isLoading || !data ? (
                <LoadingRows />
              ) : data.sequences.length === 0 ? (
                <EmptyState
                  icon={Mail}
                  title="No sequences yet"
                  description="Create a sequence, write its emails, then add leads or let it pick up every new lead automatically."
                  actionLabel="New sequence"
                  onAction={() => setEditing("new")}
                />
              ) : (
                <SequenceTable sequences={data.sequences} onOpen={setOpenId} />
              )}
            </Panel>
          ) : (
            <SuppressionPanel />
          )}
          <p className="mt-4 text-[11.5px] text-[#94a3b8]">
            Emails only go out in the send window, and nobody gets more than one automated email every few days.{" "}
            <Link href="/settings?section=rules-email-automation" className="underline hover:text-[#475569]">
              Change this in Settings → Email automation
            </Link>
            .
          </p>
        </>
      )}

      {openId !== null ? <SequenceDrawer id={openId} onClose={() => setOpenId(null)} onEdit={(s) => setEditing(s)} /> : null}
      {editing !== null ? (
        <SequenceEditor
          sequence={editing === "new" ? null : editing}
          variables={data?.options.variables ?? []}
          onClose={() => setEditing(null)}
          onSaved={(id) => setOpenId(id)}
        />
      ) : null}
    </div>
  );
}

function SequenceTable({ sequences, onOpen }: { sequences: SequenceSummary[]; onOpen: (id: number) => void }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[12.5px]">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wide text-[#94a3b8]">
            <th className="px-5 py-2.5 font-semibold">Sequence</th>
            <th className="px-3 py-2.5 font-semibold">Who gets it</th>
            <th className="px-3 py-2.5 font-semibold text-right">Emails</th>
            <th className="px-3 py-2.5 font-semibold text-right">In it now</th>
            <th className="px-3 py-2.5 font-semibold text-right">Sent</th>
            <th className="px-3 py-2.5 font-semibold text-right">Reply rate</th>
          </tr>
        </thead>
        <tbody>
          {sequences.map((s) => (
            <tr
              key={s.id}
              onClick={() => onOpen(s.id)}
              className="border-t border-slate-100 hover:bg-slate-50/60 cursor-pointer"
              data-testid={`sequence-row-${s.id}`}
            >
              <td className="px-5 py-3">
                <div className="flex items-center gap-2">
                  <button type="button" className="font-semibold text-[#070b16] hover:underline text-left">
                    {s.name}
                  </button>
                  <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold capitalize ${STATUS_STYLE[s.status]}`}>{s.status}</span>
                </div>
                <div className="text-[11px] text-[#94a3b8] mt-0.5">
                  {TYPE_LABEL[s.automationType] ?? s.automationType}
                  {s.sender ? ` · from ${s.sender.name}` : ""}
                </div>
              </td>
              <td className="px-3 py-3 text-[#475569]">
                {TRIGGER_LABEL[s.trigger]}
                {s.engine ? ` · ${ENGINE_LABELS[s.engine as keyof typeof ENGINE_LABELS] ?? s.engine}` : ""}
              </td>
              <td className="px-3 py-3 text-right tabular-nums">{s.stepsCount}</td>
              <td className="px-3 py-3 text-right tabular-nums">{formatCompactNumber(s.stats.active)}</td>
              <td className="px-3 py-3 text-right tabular-nums">{formatCompactNumber(s.stats.sent)}</td>
              <td className="px-3 py-3 text-right tabular-nums">{s.stats.replyRate === null ? "—" : `${s.stats.replyRate}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SequenceDrawer({ id, onClose, onEdit }: { id: number; onClose: () => void; onEdit: (s: SequenceDetail) => void }) {
  const { data: s, isLoading } = useSequence(id);
  const setStatus = useSetSequenceStatus();
  const remove = useDeleteSequence();
  const removeEnrollment = useRemoveEnrollment();
  const [adding, setAdding] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  function toggle(status: "active" | "paused") {
    setStatus.mutate(
      { id, status },
      {
        onSuccess: () => toast.success(status === "active" ? "Sequence started" : "Sequence paused"),
        onError: (e) => toast.error(errorText(e, "Couldn't change the sequence.")),
      },
    );
  }

  return (
    <Modal
      title={s?.name ?? "Sequence"}
      onClose={onClose}
      wide
      testId="sequence-drawer"
      footer={
        s ? (
          <>
            <Button variant="danger" onClick={() => setConfirmDelete(true)}>
              <Trash2 className="w-3.5 h-3.5" /> Delete
            </Button>
            <Button onClick={() => onEdit(s)}>
              <Pencil className="w-3.5 h-3.5" /> Edit emails
            </Button>
            {s.status === "active" ? (
              <Button onClick={() => toggle("paused")} disabled={setStatus.isPending}>
                <Pause className="w-3.5 h-3.5" /> Pause
              </Button>
            ) : (
              <Button variant="primary" onClick={() => toggle("active")} disabled={setStatus.isPending} data-testid="sequence-start">
                <Play className="w-3.5 h-3.5" /> {s.status === "draft" ? "Start sequence" : "Resume"}
              </Button>
            )}
          </>
        ) : null
      }
    >
      {isLoading || !s ? (
        <LoadingRows />
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[12px]">
            <Mini label="Added" value={s.stats.enrolled} />
            <Mini label="Sent" value={s.stats.sent} />
            <Mini label="Replied" value={s.stats.replied} sub={s.stats.replyRate === null ? undefined : `${s.stats.replyRate}% of people emailed`} />
            <Mini label="Unsubscribed" value={s.stats.unsubscribed} />
          </div>
          <p className="text-[12px] text-[#64748b]">
            {TRIGGER_LABEL[s.trigger]} · from {s.sender ? `${s.sender.name}'s mailbox` : "no mailbox chosen"}
            {s.stopOnReply ? " · stops when they reply" : ""}
          </p>
          <ol className="space-y-2">
            {s.steps.map((step, i) => (
              <li key={step.id ?? i} className="rounded-xl border border-slate-200 p-3">
                <div className="text-[11px] text-[#94a3b8]">
                  Email {i + 1} ·{" "}
                  {i === 0
                    ? step.delayHours === 0
                      ? "as soon as they're added"
                      : `${waitText(step.delayHours)} after they're added`
                    : `${waitText(step.delayHours)} later`}
                </div>
                <div className="text-[13px] font-semibold text-[#070b16] mt-0.5">{step.subject}</div>
                <p className="text-[12px] text-[#475569] whitespace-pre-line line-clamp-3 mt-1">{step.bodyText}</p>
              </li>
            ))}
          </ol>
          <div className="flex items-center justify-between">
            <h3 className="text-[13px] font-bold text-[#070b16]">People</h3>
            <Button onClick={() => setAdding(true)} data-testid="sequence-add-people">
              <UserPlus className="w-3.5 h-3.5" /> Add leads
            </Button>
          </div>
          {s.enrollments.length === 0 ? (
            <p className="text-[12px] text-[#94a3b8]">
              Nobody yet.{s.trigger !== "manual" && s.status === "active" ? " Matching leads are added every few minutes." : ""}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {s.enrollments.map((e) => (
                <li key={e.id} className="flex items-center gap-3 px-3 py-2 text-[12px]">
                  <div className="flex-1 min-w-0">
                    <Link href={`/crm/leads?leadId=${e.leadId}`} className="font-semibold text-[#070b16] hover:underline">
                      {e.leadName ?? e.email}
                    </Link>
                    <span className="text-[#94a3b8]"> · {e.email}</span>
                  </div>
                  <span className="text-[#475569] whitespace-nowrap">
                    {e.status === "active"
                      ? `Email ${e.nextPosition}${e.nextSendAt ? ` · ${formatDateTime(e.nextSendAt)}` : ""}`
                      : e.status === "completed"
                        ? "Finished"
                        : (EXIT_LABEL[e.exitReason ?? ""] ?? "Stopped")}
                  </span>
                  {e.status === "active" ? (
                    <button
                      type="button"
                      aria-label={`Remove ${e.email}`}
                      className="p-1 text-[#94a3b8] hover:text-[#dc2626]"
                      onClick={() => removeEnrollment.mutate({ id, enrollmentId: e.id }, { onSuccess: () => toast.success("Removed from the sequence") })}
                    >
                      <UserMinus className="w-3.5 h-3.5" />
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {adding ? <LeadPicker sequenceId={id} onClose={() => setAdding(false)} /> : null}
      <ConfirmDeleteModal
        isOpen={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete sequence"
        description="Delete this sequence? Emails still to come are cancelled. Emails already sent stay in each lead's history."
        onConfirm={() =>
          remove.mutate(id, {
            onSuccess: () => {
              toast.success("Sequence deleted");
              onClose();
            },
          })
        }
      />
    </Modal>
  );
}

function Mini({ label, value, sub }: { label: string; value: number; sub?: string }) {
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2">
      <div className="text-[11px] text-[#64748b]">{label}</div>
      <div className="text-[18px] font-bold text-[#070b16] tabular-nums">{formatCompactNumber(value)}</div>
      {sub ? <div className="text-[10.5px] text-[#94a3b8]">{sub}</div> : null}
    </div>
  );
}

function LeadPicker({ sequenceId, onClose }: { sequenceId: number; onClose: () => void }) {
  const user = useAuthStore((s) => s.user);
  const { apiCompanyId } = getActiveCompanyContext(user);
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const enroll = useEnrollLeads();
  const { data, isFetching } = useLeads({ company_id: apiCompanyId ?? undefined, search: search.trim() || undefined, per_page: 25, page: 1 });
  const leads = data?.leads ?? [];

  function togglePick(id: number) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function submit() {
    enroll.mutate(
      { id: sequenceId, leadIds: [...picked] },
      {
        onSuccess: (r) => {
          const skipped = Object.entries(r.skipped)
            .filter(([, n]) => n > 0)
            .map(([k, n]) => `${n} ${SKIP_LABEL[k] ?? k}`);
          toast.success(`${r.enrolled} added${skipped.length ? `; skipped ${skipped.join(", ")}` : ""}`);
          onClose();
        },
        onError: (e) => toast.error(errorText(e, "Couldn't add the leads.")),
      },
    );
  }

  return (
    <Modal
      title="Add leads to the sequence"
      onClose={onClose}
      testId="lead-picker"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={picked.size === 0 || enroll.isPending} onClick={submit}>
            Add {picked.size || ""} {picked.size === 1 ? "lead" : "leads"}
          </Button>
        </>
      }
    >
      <div className="relative">
        <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#94a3b8]" />
        <input
          className={`${inputClass} pl-8`}
          placeholder="Search CRM leads by name, company or email"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 max-h-80 overflow-y-auto" aria-busy={isFetching}>
        {leads.length === 0 ? (
          <li className="px-3 py-4 text-[12px] text-[#94a3b8]">{isFetching ? "Searching…" : "No leads match."}</li>
        ) : (
          leads.map((l) => (
            <li key={l.id}>
              <label className="flex items-center gap-2 px-3 py-2 text-[12.5px] cursor-pointer">
                <input type="checkbox" checked={picked.has(l.id)} disabled={!l.email} onChange={() => togglePick(l.id)} />
                <span className="font-medium text-[#070b16]">{l.name}</span>
                <span className="text-[#94a3b8] truncate">{l.email ?? "no email"}</span>
              </label>
            </li>
          ))
        )}
      </ul>
    </Modal>
  );
}

function SequenceEditor({
  sequence,
  variables,
  onClose,
  onSaved,
}: {
  sequence: SequenceDetail | null;
  variables: string[];
  onClose: () => void;
  onSaved: (id: number) => void;
}) {
  const create = useCreateSequence();
  const update = useUpdateSequence();
  const mutation = sequence ? update : create;
  const { data: team = [] } = useTeamMembers();
  const me = useAuthStore((s) => s.user);
  const [form, setForm] = useState<SequenceInput>(() => ({
    name: sequence?.name ?? "",
    automation_type: sequence?.automationType ?? "sequential_nurture",
    tone: sequence?.tone ?? null,
    engine: sequence?.engine ?? null,
    trigger: sequence?.trigger ?? "manual",
    stop_on_reply: sequence?.stopOnReply ?? true,
    sender_user_id: sequence?.sender?.id ?? (me?.id ? Number(me.id) : null),
    steps: sequence?.steps.map((s) => ({ delay_hours: s.delayHours, subject: s.subject, body_text: s.bodyText })) ?? STARTERS.sequential_nurture,
  }));
  const [focus, setFocus] = useState<{ step: number; field: "subject" | "body_text" }>({ step: 0, field: "body_text" });
  const set = <K extends keyof SequenceInput>(key: K, value: SequenceInput[K]) => setForm((f) => ({ ...f, [key]: value }));
  const setStep = (i: number, patch: Partial<StepInput>) => setForm((f) => ({ ...f, steps: f.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));
  const err = (field: string) => fieldError(mutation.error, field);
  const senders = useMemo(() => team.filter((m) => m.email), [team]);

  function insertVariable(v: string) {
    const step = form.steps[focus.step];
    if (!step) return;
    setStep(focus.step, { [focus.field]: `${step[focus.field]}{{${v}}}` });
  }

  function submit() {
    const done = {
      onSuccess: (r: { id: number }) => {
        toast.success(sequence ? "Sequence saved" : "Sequence created. Start it when you're ready.");
        onClose();
        onSaved(r.id);
      },
    };
    if (sequence) update.mutate({ id: sequence.id, ...form }, done);
    else create.mutate(form, done);
  }

  return (
    <Modal
      title={sequence ? `Edit · ${sequence.name}` : "New sequence"}
      onClose={onClose}
      wide
      testId="sequence-editor"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={submit} disabled={mutation.isPending || !form.name.trim()}>
            {mutation.isPending ? "Saving…" : "Save"}
          </Button>
        </>
      }
    >
      {mutation.error && !(mutation.error as { errors?: object | null }).errors ? (
        <p className="text-[12px] text-[#dc2626]">{errorText(mutation.error, "Couldn't save the sequence.")}</p>
      ) : null}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Name" error={err("name")}>
          <input className={inputClass} value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Market entry follow-up" />
        </Field>
        <Field label="Kind" error={err("automation_type")}>
          <select
            className={inputClass}
            value={form.automation_type}
            onChange={(e) => {
              const type = e.target.value;
              setForm((f) => ({ ...f, automation_type: type, steps: !sequence && STARTERS[type] ? STARTERS[type] : f.steps }));
            }}
          >
            {Object.entries(TYPE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Who gets it"
          error={err("trigger")}
          hint={form.trigger === "manual" ? "You add leads yourself." : "Leads that match after you start it are added automatically."}
        >
          <select className={inputClass} value={form.trigger} onChange={(e) => set("trigger", e.target.value as SequenceTrigger)}>
            {Object.entries(TRIGGER_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Only leads in engine" error={err("engine")}>
          <select className={inputClass} value={form.engine ?? ""} onChange={(e) => set("engine", e.target.value || null)}>
            <option value="">Any</option>
            {ENGINE_SLUGS.map((s) => (
              <option key={s} value={s}>
                {ENGINE_LABELS[s]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Send from" error={err("sender_user_id")} hint="Emails go from this person's connected mailbox, and replies land in their CRM inbox.">
          <select
            className={inputClass}
            value={form.sender_user_id ?? ""}
            onChange={(e) => set("sender_user_id", e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">Choose…</option>
            {senders.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name ?? m.email} ({m.email})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Tone" error={err("tone")}>
          <select className={inputClass} value={form.tone ?? ""} onChange={(e) => set("tone", e.target.value || null)}>
            <option value="">—</option>
            {Object.entries(TONE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <label className="flex items-center gap-2 text-[12.5px] text-[#334155]">
        <input type="checkbox" checked={Boolean(form.stop_on_reply)} onChange={(e) => set("stop_on_reply", e.target.checked)} /> Stop when they reply
      </label>

      <div>
        <div className="flex flex-wrap items-center gap-1.5 mb-2 text-[11px] text-[#64748b]">
          <span>Insert:</span>
          {variables.map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => insertVariable(v)}
              className="px-2 py-0.5 rounded-full bg-slate-100 hover:bg-slate-200 font-mono text-[10.5px]"
            >
              {`{{${v}}}`}
            </button>
          ))}
          <span className="text-[#94a3b8]">· a fallback goes after a bar: {"{{first_name|there}}"}</span>
        </div>
        {err("steps") && !err("steps.0") ? <p className="text-[11px] text-[#dc2626] mb-2">{err("steps")}</p> : null}
        <ol className="space-y-3">
          {form.steps.map((step, i) => (
            <li key={i} className="rounded-xl border border-slate-200 p-3 space-y-2" data-testid={`step-${i}`}>
              <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#475569]">
                <span className="font-semibold text-[#070b16]">Email {i + 1}</span>
                <span>· send</span>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  aria-label={`Days to wait before email ${i + 1}`}
                  className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-[12px]"
                  value={Math.round((step.delay_hours / 24) * 10) / 10}
                  onChange={(e) => setStep(i, { delay_hours: Math.max(0, Math.round(Number(e.target.value) * 24)) })}
                />
                <span>{i === 0 ? "days after they're added" : "days after the previous email"}</span>
                {form.steps.length > 1 ? (
                  <button
                    type="button"
                    aria-label={`Remove email ${i + 1}`}
                    className="ml-auto p-1 text-[#94a3b8] hover:text-[#dc2626]"
                    onClick={() => setForm((f) => ({ ...f, steps: f.steps.filter((_, j) => j !== i) }))}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : null}
              </div>
              {err(`steps.${i}.delay_hours`) ? <p className="text-[11px] text-[#dc2626]">{err(`steps.${i}.delay_hours`)}</p> : null}
              <input
                className={inputClass}
                placeholder="Subject"
                value={step.subject}
                aria-label={`Subject of email ${i + 1}`}
                onFocus={() => setFocus({ step: i, field: "subject" })}
                onChange={(e) => setStep(i, { subject: e.target.value })}
              />
              {err(`steps.${i}.subject`) ? <p className="text-[11px] text-[#dc2626]">{err(`steps.${i}.subject`)}</p> : null}
              <textarea
                className={inputClass}
                rows={5}
                placeholder="Message"
                value={step.body_text}
                aria-label={`Message of email ${i + 1}`}
                onFocus={() => setFocus({ step: i, field: "body_text" })}
                onChange={(e) => setStep(i, { body_text: e.target.value })}
              />
              {err(`steps.${i}.body_text`) ? <p className="text-[11px] text-[#dc2626]">{err(`steps.${i}.body_text`)}</p> : null}
            </li>
          ))}
        </ol>
        {form.steps.length < 10 ? (
          <Button className="mt-3" onClick={() => setForm((f) => ({ ...f, steps: [...f.steps, BLANK_STEP] }))}>
            <Plus className="w-3.5 h-3.5" /> Add email
          </Button>
        ) : null}
        <p className="text-[11px] text-[#94a3b8] mt-2">An unsubscribe link is added to the foot of every email.</p>
      </div>
    </Modal>
  );
}

function SuppressionPanel() {
  const [q, setQ] = useState("");
  const [email, setEmail] = useState("");
  const { data, isLoading } = useSuppressions(q.trim());
  const add = useAddSuppression();
  const remove = useRemoveSuppression();

  return (
    <Panel
      title="Do not email"
      testId="ea-suppressions"
      actions={
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate(email.trim(), {
              onSuccess: () => {
                toast.success("Added to the do-not-email list");
                setEmail("");
              },
              onError: (err) => toast.error(errorText(err, "Couldn't add the address.")),
            });
          }}
        >
          <input
            className={`${inputClass} w-56`}
            type="email"
            placeholder="name@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-label="Address to suppress"
          />
          <Button variant="primary" type="submit" disabled={!email.trim() || add.isPending}>
            <Ban className="w-3.5 h-3.5" /> Add
          </Button>
        </form>
      }
    >
      <div className="px-5 py-3 border-b border-slate-100">
        <input
          className={`${inputClass} max-w-xs`}
          placeholder="Search addresses"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search the do-not-email list"
        />
      </div>
      {isLoading ? (
        <LoadingRows />
      ) : !data || data.items.length === 0 ? (
        <p className="px-5 py-6 text-[12.5px] text-[#94a3b8]">
          Nobody here. People who click the unsubscribe link in a sequence email are added automatically.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {data.items.map((s) => (
            <li key={s.id} className="flex items-center gap-3 px-5 py-2.5 text-[12.5px]">
              <span className="flex-1 font-medium text-[#070b16]">{s.email}</span>
              <span className="text-[#475569] capitalize">{s.reason === "unsubscribe" ? "Unsubscribed" : s.reason}</span>
              <span className="text-[#94a3b8] w-40 text-right">{formatDateTime(s.createdAt)}</span>
              <button
                type="button"
                aria-label={`Allow ${s.email} again`}
                title="Allow automated email again"
                className="p-1 text-[#94a3b8] hover:text-[#dc2626]"
                onClick={() => remove.mutate(s.id, { onSuccess: () => toast.success("Removed from the list") })}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
