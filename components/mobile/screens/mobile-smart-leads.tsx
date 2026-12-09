"use client";

import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, ExternalLink, Globe, Link2, Loader2, Mail, MapPin, Phone, Sparkles, UserPlus, Wand2 } from "lucide-react";
import { usePendingReviewLeads } from "@/hooks/use-sales-engine-pending-leads";
import { useSyncLeadToCrm } from "@/hooks/use-sync-leads-to-crm";
import type { ChatLead } from "@/lib/api/sales-engine";
import { MobileHeader } from "@/components/mobile/mobile-header";
import { BottomSheet } from "@/components/mobile/bottom-sheet";
import { Avatar, EmptyState, SkeletonList } from "@/components/mobile/states";
import { openOnWeb } from "@/components/mobile/screens/open-on-web";

function inCrm(lead: ChatLead): boolean {
  return Boolean(lead.native_crm_saved || lead.crm_synced || lead.native_crm_lead_id);
}

function Contact({ icon: Icon, value, href }: { icon: typeof Mail; value?: string | null; href?: string }) {
  if (!value) return null;
  return (
    <a href={href} target={href?.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className="flex items-center gap-3 rounded-2xl bg-white/[0.05] px-4 py-3 text-sm active:bg-white/10">
      <Icon size={16} className="shrink-0 text-[#2ae9c9]" />
      <span className="min-w-0 flex-1 truncate">{value}</span>
    </a>
  );
}

export function MobileSmartLeads() {
  const { data: leads = [], isLoading, isError, refetch, removeLeadLocally } = usePendingReviewLeads();
  const syncToCrm = useSyncLeadToCrm();
  const [selected, setSelected] = useState<ChatLead | null>(null);

  function addToCrm(lead: ChatLead) {
    syncToCrm.mutate(
      { leadId: lead.id },
      {
        onSuccess: () => {
          toast.success(`${lead.name} added to CRM`);
          removeLeadLocally(lead.id);
          setSelected(null);
        },
        onError: () => toast.error("Couldn't add to CRM"),
      },
    );
  }

  return (
    <>
      <MobileHeader eyebrow={leads.length ? `${leads.length} to review` : "Sales Engine"} title="Smart Leads" />

      <div className="flex flex-col gap-4 px-5">
        <button
          type="button"
          onClick={() => openOnWeb("/smart-leads")}
          className="flex items-center gap-3 rounded-3xl border border-[#2ae9c9]/25 bg-gradient-to-r from-[#2ae9c9]/15 to-transparent p-4 text-left active:scale-[0.99]"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#2ae9c9] text-[#022228]">
            <Wand2 size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">Find new leads</span>
            <span className="block text-xs text-white/60">Describe who you&apos;re looking for in the full Sales Engine.</span>
          </span>
          <ExternalLink size={16} className="text-white/50" />
        </button>

        {isError && leads.length === 0 ? (
          <EmptyState
            icon={Sparkles}
            title="Couldn't load smart leads"
            body="Check your connection and try again."
            action={
              <button type="button" onClick={() => void refetch()} className="p23-btn-ghost w-full">
                Retry
              </button>
            }
          />
        ) : isLoading ? (
          <SkeletonList />
        ) : leads.length === 0 ? (
          <EmptyState icon={Sparkles} title="Nothing to review" body="Generated leads waiting for review will show up here." />
        ) : (
          <ul className="flex flex-col gap-3">
            {leads.map((lead) => (
              <li key={lead.id}>
                <button type="button" onClick={() => setSelected(lead)} className="p23-m-card flex w-full flex-col gap-3 p-4 text-left active:scale-[0.99]">
                  <div className="flex items-center gap-3">
                    <Avatar name={lead.name} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{lead.name}</p>
                      <p className="truncate text-xs text-white/55">
                        {[lead.title, lead.company].filter(Boolean).join(" · ") || lead.source}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-[#2ae9c9]/12 px-2.5 py-1 text-[11px] font-bold text-[#2ae9c9]">{lead.score}</span>
                  </div>
                  {lead.summary ? <p className="line-clamp-2 text-xs leading-relaxed text-white/70">{lead.summary}</p> : null}
                  <div className="flex items-center gap-3 text-[10px] font-semibold text-white/50">
                    {lead.email ? <span className="inline-flex items-center gap-1"><Mail size={11} /> Email</span> : null}
                    {lead.phone ? <span className="inline-flex items-center gap-1"><Phone size={11} /> Phone</span> : null}
                    {lead.location ? <span className="inline-flex min-w-0 items-center gap-1 truncate"><MapPin size={11} /> {lead.location}</span> : null}
                    {inCrm(lead) ? <span className="ml-auto inline-flex items-center gap-1 text-[#2ae9c9]"><CheckCircle2 size={11} /> In CRM</span> : null}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <BottomSheet
        open={selected != null}
        onClose={() => setSelected(null)}
        title={selected?.name ?? "Lead"}
        footer={
          selected ? (
            inCrm(selected) ? (
              <span className="p23-btn-ghost w-full !text-[#2ae9c9]">
                <CheckCircle2 size={16} /> Already in CRM
              </span>
            ) : (
              <button type="button" onClick={() => addToCrm(selected)} disabled={syncToCrm.isPending} className="p23-btn-primary w-full">
                {syncToCrm.isPending ? <Loader2 size={16} className="animate-spin" /> : <UserPlus size={16} />}
                Add to CRM
              </button>
            )
          ) : null
        }
      >
        {selected ? (
          <div className="flex flex-col gap-4 text-sm">
            <div className="flex items-center gap-3">
              <span className="rounded-full bg-[#2ae9c9]/12 px-3 py-1 text-xs font-bold text-[#2ae9c9]">Score {selected.score}</span>
              <span className="text-xs text-white/55">{[selected.title, selected.company].filter(Boolean).join(" · ")}</span>
            </div>
            {selected.summary ? <p className="leading-relaxed text-white/85">{selected.summary}</p> : null}
            {selected.next_action ? (
              <div className="rounded-2xl bg-white/[0.05] p-4">
                <p className="mb-1 text-xs font-semibold text-white/55">Suggested next step</p>
                <p className="leading-relaxed">{selected.next_action}</p>
              </div>
            ) : null}
            <div className="flex flex-col gap-2">
              <Contact icon={Mail} value={selected.email} href={selected.email ? `mailto:${selected.email}` : undefined} />
              <Contact icon={Phone} value={selected.phone} href={selected.phone ? `tel:${selected.phone}` : undefined} />
              <Contact icon={Link2} value={selected.linkedin_url ? "LinkedIn profile" : null} href={selected.linkedin_url ?? undefined} />
              <Contact
                icon={Globe}
                value={selected.website}
                href={selected.website ? (selected.website.startsWith("http") ? selected.website : `https://${selected.website}`) : undefined}
              />
              <Contact icon={MapPin} value={selected.location} />
            </div>
          </div>
        ) : null}
      </BottomSheet>
    </>
  );
}
