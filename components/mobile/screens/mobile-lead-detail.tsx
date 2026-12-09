"use client";

import { useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import {
  Building2,
  Globe,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Send,
  StickyNote,
  UserRound,
  Wallet,
  Zap,
} from "lucide-react";
import { useAuthStore } from "@/store/auth";
import { getActiveCompanyContext } from "@/lib/company-context";
import { useAddLeadNote, useLead, useUpdateLead } from "@/hooks/use-crm";
import { CRM_LEAD_STAGES, getSourceLabel, getStageMeta, normalizeLeadStage } from "@/lib/crm/stages";
import { formatLeadBudgetDisplay } from "@/lib/api/crm";
import { MobileHeader } from "@/components/mobile/mobile-header";
import { Avatar, EmptyState, SkeletonList } from "@/components/mobile/states";

function relative(value?: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : formatDistanceToNow(date, { addSuffix: true });
}

function whatsappHref(phone: string): string {
  return `https://wa.me/${phone.replace(/[^\d]/g, "")}`;
}

function InfoRow({ icon: Icon, label, value, href }: { icon: typeof Mail; label: string; value?: string | null; href?: string }) {
  if (!value) return null;
  const content = (
    <>
      <Icon size={16} className="mt-0.5 shrink-0 text-[#2ae9c9]" />
      <div className="min-w-0">
        <p className="text-[11px] text-white/50">{label}</p>
        <p className="break-words text-sm text-white">{value}</p>
      </div>
    </>
  );
  return (
    <li>
      {href ? (
        <a href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className="flex gap-3 px-4 py-3 active:bg-white/5">
          {content}
        </a>
      ) : (
        <div className="flex gap-3 px-4 py-3">{content}</div>
      )}
    </li>
  );
}

export function MobileLeadDetail({ leadId }: { leadId: string }) {
  const user = useAuthStore((s) => s.user);
  const { apiCompanyId } = getActiveCompanyContext(user);
  const { data: lead, isLoading, isError, refetch } = useLead(leadId, apiCompanyId ?? undefined, "/admin");
  const updateLead = useUpdateLead(undefined, "/admin");
  const addNote = useAddLeadNote(undefined, "/admin");
  const [note, setNote] = useState("");
  const [tab, setTab] = useState<"details" | "notes" | "activity">("details");

  if (isLoading) {
    return (
      <>
        <MobileHeader title="Lead" back="/crm/leads" />
        <div className="px-5">
          <SkeletonList rows={4} />
        </div>
      </>
    );
  }

  if (isError || !lead) {
    return (
      <>
        <MobileHeader title="Lead" back="/crm/leads" />
        <div className="px-5">
          <EmptyState
            icon={UserRound}
            title="Lead not found"
            body="It may have been deleted, or you're offline."
            action={
              <button type="button" onClick={() => void refetch()} className="p23-btn-ghost w-full">
                Retry
              </button>
            }
          />
        </div>
      </>
    );
  }

  const current = normalizeLeadStage(lead.status);
  const stage = getStageMeta(lead.status);
  const phone = lead.phone || lead.contacts?.find((c) => c.phone)?.phone || null;
  const email = lead.email || lead.company_email || lead.contacts?.find((c) => c.email)?.email || null;
  const budget = formatLeadBudgetDisplay(lead);
  const notes = lead.notes ?? [];
  const activities = lead.activities ?? [];

  function changeStage(next: string) {
    if (!lead || next === current) return;
    updateLead.mutate(
      { leadId: lead.id, payload: { company_id: apiCompanyId ?? undefined, status: next } },
      {
        onSuccess: () => toast.success(`Moved to ${getStageMeta(next).label}`),
        onError: () => toast.error("Couldn't update the stage"),
      },
    );
  }

  function submitNote(event: React.FormEvent) {
    event.preventDefault();
    const text = note.trim();
    if (!text || !lead) return;
    addNote.mutate(
      { leadId: lead.id, payload: { company_id: apiCompanyId ?? undefined, note: text } },
      {
        onSuccess: () => {
          setNote("");
          toast.success("Note added");
        },
        onError: () => toast.error("Couldn't add the note"),
      },
    );
  }

  const actions = [
    { label: "Call", icon: Phone, href: phone ? `tel:${phone}` : null },
    { label: "WhatsApp", icon: MessageCircle, href: phone ? whatsappHref(phone) : null },
    { label: "Email", icon: Mail, href: email ? `mailto:${email}` : null },
  ];

  return (
    <>
      <MobileHeader title={lead.name} eyebrow="Lead" back="/crm/leads" />

      <div className="flex flex-col gap-5 px-5">
        <section className="p23-m-card flex flex-col gap-4 p-5">
          <div className="flex items-center gap-4">
            <Avatar name={lead.name} src={lead.logo_url} size={56} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg font-bold">{lead.name}</p>
              <p className="truncate text-sm text-white/60">
                {[lead.position, lead.company_name].filter(Boolean).join(" · ") || getSourceLabel(lead.source)}
              </p>
            </div>
            {lead.score != null ? (
              <div className="flex flex-col items-center rounded-2xl bg-[#2ae9c9]/10 px-3 py-2">
                <span className="text-lg font-bold leading-none text-[#2ae9c9]">{lead.score}</span>
                <span className="mt-0.5 text-[9px] font-semibold uppercase tracking-wider text-white/50">Score</span>
              </div>
            ) : null}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {actions.map((a) =>
              a.href ? (
                <a
                  key={a.label}
                  href={a.href}
                  target={a.href.startsWith("http") ? "_blank" : undefined}
                  rel="noreferrer"
                  className="flex flex-col items-center gap-1.5 rounded-2xl bg-white/[0.06] py-3 text-[11px] font-semibold active:scale-[0.97]"
                >
                  <a.icon size={18} className="text-[#2ae9c9]" />
                  {a.label}
                </a>
              ) : (
                <span key={a.label} className="flex flex-col items-center gap-1.5 rounded-2xl bg-white/[0.03] py-3 text-[11px] font-semibold text-white/30">
                  <a.icon size={18} />
                  {a.label}
                </span>
              ),
            )}
          </div>
        </section>

        <section aria-labelledby="stage-title">
          <div className="mb-2 flex items-center justify-between">
            <h2 id="stage-title" className="text-sm font-bold">
              Stage
            </h2>
            {updateLead.isPending ? <Loader2 size={14} className="animate-spin text-[#2ae9c9]" /> : (
              <span className="text-[11px] font-semibold" style={{ color: stage.color }}>{stage.label}</span>
            )}
          </div>
          <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
            {CRM_LEAD_STAGES.map((s) => {
              const active = s.id === current;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => changeStage(s.id)}
                  disabled={updateLead.isPending}
                  aria-pressed={active}
                  className={`shrink-0 rounded-full border px-3.5 py-2 text-xs font-semibold ${
                    active ? "border-transparent text-[#022228]" : "border-white/10 bg-white/5 text-white/70"
                  }`}
                  style={active ? { backgroundColor: s.color } : undefined}
                >
                  {s.label}
                </button>
              );
            })}
          </div>
        </section>

        <div className="grid grid-cols-3 rounded-2xl bg-white/5 p-1" role="tablist">
          {(["details", "notes", "activity"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`rounded-xl py-2 text-xs font-semibold capitalize ${tab === t ? "bg-[#2ae9c9] text-[#022228]" : "text-white/65"}`}
            >
              {t === "notes" ? `Notes${notes.length ? ` (${notes.length})` : ""}` : t}
            </button>
          ))}
        </div>

        {tab === "details" ? (
          <ul className="p23-m-card divide-y divide-white/5">
            <InfoRow icon={Mail} label="Email" value={email} href={email ? `mailto:${email}` : undefined} />
            <InfoRow icon={Phone} label="Phone" value={phone} href={phone ? `tel:${phone}` : undefined} />
            <InfoRow icon={Building2} label="Company" value={lead.company_name} />
            <InfoRow icon={Globe} label="Website" value={lead.website} href={lead.website ? (lead.website.startsWith("http") ? lead.website : `https://${lead.website}`) : undefined} />
            <InfoRow icon={MapPin} label="Location" value={lead.location} />
            <InfoRow icon={Wallet} label="Budget" value={budget && budget !== "$ 0" ? budget : null} />
            <InfoRow icon={Zap} label="Next action" value={lead.next_action} />
            <InfoRow icon={UserRound} label="Assigned to" value={lead.assignee?.name} />
            <InfoRow icon={StickyNote} label="Source" value={getSourceLabel(lead.source)} />
          </ul>
        ) : null}

        {tab === "notes" ? (
          <div className="flex flex-col gap-3">
            <form onSubmit={submitNote} className="p23-m-card flex items-end gap-2 p-3">
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Add a note…"
                aria-label="New note"
                rows={2}
                className="min-h-[44px] flex-1 resize-none bg-transparent px-1 py-1.5 text-[16px] text-white outline-none placeholder:text-white/40"
              />
              <button
                type="submit"
                disabled={!note.trim() || addNote.isPending}
                aria-label="Save note"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#2ae9c9] text-[#022228] disabled:opacity-40"
              >
                {addNote.isPending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
              </button>
            </form>
            {notes.length ? (
              <ul className="flex flex-col gap-3">
                {notes.map((n) => (
                  <li key={n.id} className="p23-m-card p-4">
                    <p className="whitespace-pre-wrap text-sm leading-relaxed">{n.note}</p>
                    <p className="mt-2 text-[11px] text-white/45">
                      {[n.creator?.name, relative(n.created_at)].filter(Boolean).join(" · ")}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-6 text-center text-sm text-white/50">No notes yet.</p>
            )}
          </div>
        ) : null}

        {tab === "activity" ? (
          activities.length ? (
            <ol className="relative ml-2 flex flex-col gap-4 border-l border-white/10 pl-5">
              {activities.map((a) => (
                <li key={a.id} className="relative">
                  <span className="absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full bg-[#2ae9c9]" />
                  <p className="text-sm font-semibold">{a.title || a.type.replace(/_/g, " ")}</p>
                  {a.description ? <p className="mt-0.5 text-xs leading-relaxed text-white/60">{a.description}</p> : null}
                  <p className="mt-1 text-[11px] text-white/40">{relative(a.happened_at || a.created_at)}</p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="py-6 text-center text-sm text-white/50">No activity recorded yet.</p>
          )
        ) : null}
      </div>
    </>
  );
}
