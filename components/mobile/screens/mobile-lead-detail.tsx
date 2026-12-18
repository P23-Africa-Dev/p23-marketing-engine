"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Activity, Briefcase, Globe, Mail, MapPin, MessageSquarePlus, Phone, Trash2, User } from "lucide-react";
import { useAuthStore } from "@/store/auth";
import { getActiveCompanyContext } from "@/lib/company-context";
import {
  useAddLeadActivity,
  useAddLeadNote,
  useCrmAssignees,
  useDeleteLead,
  useLead,
  useUpdateLead,
} from "@/hooks/use-crm";
import { useCrmPermissions } from "@/hooks/use-crm-permissions";
import { CRM_LEAD_STAGES, getStageMeta, normalizeLeadStage } from "@/lib/crm/stages";
import { leadSourceLabel } from "@/lib/crm/sources";
import { formatLeadBudgetDisplay, type LeadApiItem } from "@/lib/api/crm";
import { MobileHeader } from "@/components/mobile/mobile-header";
import { BottomSheet } from "@/components/mobile/bottom-sheet";
import { InfoRow, Pill, Spinner } from "@/components/mobile/states";
import { AddLeadSheet } from "@/components/mobile/screens/add-lead-sheet";
import { SearchableSelect } from "@/components/ui/searchable-select";

const CARD = "p23-m-card p-5";

function formatDate(value?: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString();
}

function formatDateTime(value?: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
}

/** Factory LeadContactsStack — single primary-contact card. */
function ContactCard({ lead }: { lead: LeadApiItem }) {
  const contact = lead.contacts?.[0];
  const name = contact?.name || lead.name;
  const email = contact?.email || lead.email || lead.company_email;
  const phone = contact?.phone || lead.phone;
  const location = contact?.location || lead.location;
  return (
    <div className="p23-m-card relative flex flex-col overflow-hidden p-5">
      <div className="mb-4 flex items-center gap-3 border-b border-white/10 pb-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#2ae9c9]/20 bg-[#0c2a32] text-[#2ae9c9]">
          <User size={16} />
        </div>
        <div className="min-w-0">
          <h4 className="truncate text-[15px] font-bold leading-tight text-white">{name}</h4>
          <p className="mt-0.5 text-[11px] font-medium text-white/45">Primary Contact</p>
        </div>
      </div>
      <div className="flex flex-col gap-3 text-sm text-white/70">
        {lead.position ? (
          <div className="flex items-center gap-2.5">
            <Briefcase size={14} className="shrink-0 text-white/45" />
            <span className="truncate">{lead.position}</span>
          </div>
        ) : null}
        {email ? (
          <a href={`mailto:${email}`} className="flex items-center gap-2.5 text-[#2ae9c9] transition-colors hover:underline">
            <Mail size={14} className="shrink-0 text-[#2ae9c9]" />
            <span className="truncate">{email}</span>
          </a>
        ) : null}
        {phone ? (
          <a href={`tel:${phone}`} className="flex items-center gap-2.5 text-[#2ae9c9] transition-colors hover:underline">
            <Phone size={14} className="shrink-0 text-[#2ae9c9]" />
            <span>{phone}</span>
          </a>
        ) : null}
        {location ? (
          <div className="flex items-center gap-2.5">
            <MapPin size={14} className="shrink-0 text-white/45" />
            <span className="truncate">{location}</span>
          </div>
        ) : null}
        {lead.website ? (
          <a
            href={lead.website.startsWith("http") ? lead.website : `https://${lead.website}`}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 text-xs text-[#2ae9c9] hover:underline"
          >
            <Globe size={12} className="shrink-0" />
            <span className="truncate">{lead.website.replace(/^https?:\/\//i, "")}</span>
          </a>
        ) : null}
        {!email && !phone && !location && !lead.position ? (
          <p className="text-xs italic text-white/40">No contact details yet.</p>
        ) : null}
      </div>
    </div>
  );
}

export function MobileLeadDetail({ leadId }: { leadId: string }) {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const { apiCompanyId } = getActiveCompanyContext(user);
  const { canReassignLeads, isAdmin } = useCrmPermissions();
  // isPending (not isLoading): on the server the query is disabled, and both renders must show the loading state.
  const { data: lead, isPending: isLoading, isError } = useLead(leadId, apiCompanyId ?? undefined, "/admin");
  const { data: assignees = [] } = useCrmAssignees(apiCompanyId ?? undefined, "/admin");
  const updateLead = useUpdateLead(undefined, "/admin");
  const deleteLead = useDeleteLead(undefined, "/admin");
  const addNote = useAddLeadNote(undefined, "/admin");
  const addActivity = useAddLeadActivity(undefined, "/admin");

  const [editOpen, setEditOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [noteInput, setNoteInput] = useState("");
  const [activityType, setActivityType] = useState("call");
  const [activityTitle, setActivityTitle] = useState("");

  const companyId = apiCompanyId ?? undefined;
  const current = normalizeLeadStage(lead?.status);
  const stage = getStageMeta(lead?.status);

  function changeStage(next: string) {
    if (!lead || next === current) return;
    updateLead.mutate(
      { leadId: lead.id, payload: { company_id: companyId, status: next } },
      {
        onSuccess: () => toast.success("Lead updated successfully"),
        onError: () => toast.error("Could not update status"),
      },
    );
  }

  function reassign(value: string) {
    if (!lead) return;
    updateLead.mutate(
      { leadId: lead.id, payload: { company_id: companyId, assigned_to_user_id: value ? Number(value) : null } },
      {
        onSuccess: () => toast.success("Lead reassigned"),
        onError: () => toast.error("Could not reassign lead"),
      },
    );
  }

  function handleAddNote() {
    const text = noteInput.trim();
    if (!lead || !text) return;
    addNote.mutate(
      { leadId: lead.id, payload: { company_id: companyId, note: text } },
      {
        onSuccess: () => {
          setNoteInput("");
          toast.success("Note added");
        },
        onError: () => toast.error("Could not add note"),
      },
    );
  }

  function handleLogActivity() {
    const title = activityTitle.trim();
    if (!lead || !title) return;
    addActivity.mutate(
      {
        leadId: lead.id,
        payload: { company_id: companyId, type: activityType, title, happened_at: new Date().toISOString() },
      },
      {
        onSuccess: () => {
          setActivityTitle("");
          toast.success("Activity logged");
        },
        onError: () => toast.error("Could not log activity"),
      },
    );
  }

  function handleDelete() {
    if (!lead) return;
    deleteLead.mutate(
      { leadId: lead.id, companyId },
      {
        onSuccess: () => {
          toast.success("Lead deleted");
          setConfirmDelete(false);
          router.replace("/crm/leads");
        },
        onError: () => toast.error("Could not delete lead"),
      },
    );
  }

  const budget = lead ? formatLeadBudgetDisplay(lead) : null;
  const notes = lead?.notes ?? [];
  const activities = lead?.activities ?? [];

  return (
    <>
      <MobileHeader
        title={isLoading ? "Loading…" : lead?.name ?? "Lead Detail"}
        actions={
          !isLoading && lead ? (
            <div className="flex shrink-0 items-center gap-2">
              <button type="button" onClick={() => setEditOpen(true)} className="p23-btn-pill">
                Edit
              </button>
              {isAdmin ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  title="Delete Lead"
                  aria-label="Delete lead"
                  className="rounded-full border border-rose-500/30 bg-rose-500/15 p-2 text-rose-400 hover:bg-rose-500/25"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              ) : null}
            </div>
          ) : (
            <span />
          )
        }
      />

      <div className="relative z-10 flex-1 px-5">
        {isLoading ? (
          <Spinner />
        ) : isError || !lead ? (
          <div className="flex flex-col items-center justify-center gap-4 py-20 text-center">
            <p className="text-sm text-white/60">Failed to load lead details.</p>
            <button
              type="button"
              onClick={() => router.push("/crm/leads")}
              className="rounded-full border border-[#294f5d] bg-[#0c2a32] px-6 py-2 text-xs font-semibold text-[#2ae9c9]"
            >
              Go Back
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-4 pb-10">
            {/* Header card with name and current status badge */}
            <div className={CARD}>
              <h3 className="mb-2 text-xl font-bold text-white">{lead.name}</h3>
              <div className="mb-2 flex items-center gap-2 text-xs font-medium text-white/80">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: stage.color }} />
                <span>{stage.label}</span>
                {lead.score != null ? <span className="ml-auto text-[11px] font-bold text-[#2ae9c9]">Score {lead.score}</span> : null}
              </div>
              {formatDate(lead.updated_at) ? (
                <p className="text-[10px] text-white/40">Last updated: {formatDate(lead.updated_at)}</p>
              ) : null}
            </div>

            {/* Status Picker */}
            <div className={`relative ${CARD}`}>
              <div className="flex flex-col">
                <span className="p23-m-label mb-3">Select Status</span>
                <div className="no-scrollbar flex select-none gap-2 overflow-x-auto pb-2">
                  {CRM_LEAD_STAGES.map((s) => (
                    <Pill key={s.id} active={s.id === current} color={s.color} onClick={() => changeStage(s.id)}>
                      {s.label}
                    </Pill>
                  ))}
                </div>
              </div>
              {updateLead.isPending ? (
                <div className="absolute inset-0 flex items-center justify-center gap-2 rounded-2xl bg-black/40 backdrop-blur-[1px]">
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-[#2ae9c9] border-t-transparent" />
                  <span className="text-xs font-medium text-[#2ae9c9]">Saving…</span>
                </div>
              ) : null}
            </div>

            {/* Assignment & Owner */}
            <div className={`${CARD} flex flex-col gap-3`}>
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-white">Assignment &amp; Owner</h4>
                {canReassignLeads ? <span className="text-[10px] font-semibold text-[#2ae9c9]">Manager Control</span> : null}
              </div>
              {canReassignLeads ? (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="m-assignee" className="p23-m-field-label">
                    Assigned Representative
                  </label>
                  <SearchableSelect
                    id="m-assignee"
                    value={lead.assigned_to_user_id != null ? String(lead.assigned_to_user_id) : ""}
                    onChange={(next) => reassign(next)}
                    disabled={updateLead.isPending}
                    options={[
                      { value: "", label: "Unassigned" },
                      ...(lead.assignee && !assignees.some((a) => a.id === lead.assignee?.id)
                        ? [{ value: String(lead.assignee.id), label: `${lead.assignee.name} (${lead.assignee.email})` }]
                        : []),
                      ...assignees.map((a) => ({ value: String(a.id), label: `${a.name} (${a.email})` })),
                    ]}
                    variant="enterprise"
                    className="h-11 rounded-xl border border-[#294f5d] bg-[#022228] px-3 text-xs font-semibold text-white focus:outline-none"
                  />
                </div>
              ) : (
                <InfoRow label="Assigned to" value={lead.assignee?.name ?? "Unassigned"} />
              )}
              <div className="flex flex-col">
                <InfoRow label="Created by" value={lead.creator?.name} />
                <InfoRow label="Pipeline" value={lead.pipeline?.name} />
              </div>
            </div>

            {/* Lead Information */}
            <div className={`${CARD} flex flex-col`}>
              <h4 className="mb-4 text-sm font-bold text-white">Lead Information</h4>
              <div className="flex flex-col gap-4">
                <ContactCard lead={lead} />
                <div className="flex flex-col border-t border-white/5 pt-3">
                  <InfoRow label="Company" value={lead.company_name} />
                  <InfoRow label="Source" value={leadSourceLabel(lead) + (lead.source_detail ? ` · ${lead.source_detail}` : "")} />
                  <InfoRow label="Budget" value={budget && budget !== "$ 0" ? budget : null} />
                  <InfoRow label="Next action" value={lead.next_action} />
                  <InfoRow label="Last interaction" value={lead.last_interaction} />
                  <InfoRow label="Primary interest" value={lead.primary_interest?.name} />
                </div>
              </div>
            </div>

            {/* Notes & Activity Log */}
            <div className={`${CARD} flex flex-col gap-4`}>
              <h4 className="flex items-center gap-2 text-sm font-bold text-white">
                <MessageSquarePlus className="h-4 w-4 text-[#2ae9c9]" />
                Notes &amp; Activity Log
              </h4>

              <div className="flex flex-col gap-2 min-[360px]:flex-row">
                <input
                  type="text"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Write a note on this lead…"
                  aria-label="New note"
                  className="h-10 min-w-0 flex-1 rounded-xl border border-[#294f5d] bg-[#022228] px-3 text-xs text-white placeholder-white/40 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddNote}
                  disabled={addNote.isPending || !noteInput.trim()}
                  className="h-10 shrink-0 rounded-xl bg-[#2ae9c9] px-3.5 text-xs font-bold text-[#022228] disabled:opacity-50"
                >
                  Add Note
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <SearchableSelect
                  value={activityType}
                  onChange={(next) => setActivityType(next)}
                  aria-label="Activity type"
                  options={[
                    { value: "call", label: "Call" },
                    { value: "visit", label: "Visit" },
                    { value: "email", label: "Email" },
                    { value: "meeting", label: "Meeting" },
                  ]}
                  variant="enterprise"
                  className="h-10 shrink-0 rounded-xl border border-[#294f5d] bg-[#022228] px-2.5 text-xs text-white focus:outline-none"
                />
                <input
                  type="text"
                  value={activityTitle}
                  onChange={(e) => setActivityTitle(e.target.value)}
                  placeholder="Log interaction summary…"
                  aria-label="Activity summary"
                  className="h-10 min-w-[140px] flex-1 rounded-xl border border-[#294f5d] bg-[#022228] px-3 text-xs text-white placeholder-white/40 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleLogActivity}
                  disabled={addActivity.isPending || !activityTitle.trim()}
                  className="flex h-10 shrink-0 items-center justify-center gap-1 rounded-xl bg-[#c974f4] px-3 text-xs font-bold text-white disabled:opacity-50"
                >
                  <Activity className="h-3.5 w-3.5" /> Log
                </button>
              </div>

              {notes.length > 0 ? (
                <div className="space-y-2 border-t border-white/10 pt-2">
                  <span className="p23-m-field-label">Notes ({notes.length})</span>
                  {notes.map((n) => (
                    <div key={n.id} className="rounded-2xl border border-white/[0.06] bg-white/[0.04] p-3">
                      <p className="whitespace-pre-wrap text-xs text-white/90">{n.note}</p>
                      <p className="mt-1 text-[10px] text-white/40">
                        {n.creator?.name ?? "Team"} · {formatDateTime(n.created_at)}
                      </p>
                    </div>
                  ))}
                </div>
              ) : null}

              {activities.length > 0 ? (
                <div className="space-y-2 border-t border-white/10 pt-2">
                  <span className="p23-m-field-label">Activities ({activities.length})</span>
                  {activities.map((a) => (
                    <div key={a.id} className="rounded-2xl border border-white/[0.06] bg-white/[0.04] p-3">
                      <p className="text-xs font-semibold capitalize text-white/90">
                        {a.type.replace(/_/g, " ")}
                        {a.title ? <span className="font-normal normal-case text-white/70"> · {a.title}</span> : null}
                      </p>
                      {a.description ? <p className="mt-0.5 text-[11px] text-white/60">{a.description}</p> : null}
                      <p className="mt-1 text-[10px] text-white/40">
                        {a.creator?.name ?? "Team"} · {formatDateTime(a.happened_at || a.created_at)}
                      </p>
                    </div>
                  ))}
                </div>
              ) : null}

              {notes.length === 0 && activities.length === 0 ? (
                <p className="text-xs italic text-white/40">No notes or activity yet.</p>
              ) : null}
            </div>
          </div>
        )}
      </div>

      <AddLeadSheet open={editOpen} onClose={() => setEditOpen(false)} lead={lead} />

      <BottomSheet
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete this lead?"
        variant="confirm"
        footer={
          <div className="flex gap-3">
            <button type="button" onClick={() => setConfirmDelete(false)} className="p23-btn-ghost flex-1">
              Cancel
            </button>
            <button type="button" onClick={handleDelete} disabled={deleteLead.isPending} className="p23-btn-primary flex-1 !bg-[#f87171] !text-white">
              {deleteLead.isPending ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" /> : "Delete"}
            </button>
          </div>
        }
      >
        <p className="text-sm leading-relaxed text-white/70">
          {lead?.name} will be removed from your CRM. This can&apos;t be undone.
        </p>
      </BottomSheet>
    </>
  );
}
