"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarClock, FileText, Mail, PhoneCall, Send } from "lucide-react";
import { toast } from "sonner";
import { useCreateLeadActivityEvent } from "@/hooks/use-crm-timeline";
import { useCrmPermissions } from "@/hooks/use-crm-permissions";
import { useCrmUiStore, type ComposerTab } from "@/store/crm-ui";

const COMPOSER_TABS: Array<{
  id: ComposerTab;
  label: string;
  icon: typeof FileText;
  placeholder: string;
}> = [
  { id: "note", label: "Note", icon: FileText, placeholder: "Add an internal note..." },
  { id: "call", label: "Log Call", icon: PhoneCall, placeholder: "Summarize call outcome & next step..." },
  { id: "email", label: "Log Email", icon: Mail, placeholder: "Log email summary or key reply..." },
  { id: "follow_up", label: "Schedule Follow-Up", icon: CalendarClock, placeholder: "What needs to happen on this follow-up?" },
];

function defaultFollowUpInput(): string {
  const d = new Date(Date.now() + 24 * 3600_000);
  d.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
}

export function ActivityComposer({ leadId }: { leadId: number | string }) {
  const { currentUserName } = useCrmPermissions();
  const composerTabIntent = useCrmUiStore((s) => s.composerTabIntent);
  const composerFocusNonce = useCrmUiStore((s) => s.composerFocusNonce);
  const clearComposerIntent = useCrmUiStore((s) => s.clearComposerIntent);

  const [activeTab, setActiveTab] = useState<ComposerTab>("note");
  const [summary, setSummary] = useState("");
  const [dueLocal, setDueLocal] = useState<string>(defaultFollowUpInput);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const createActivity = useCreateLeadActivityEvent(leadId, currentUserName);

  useEffect(() => {
    if (composerTabIntent) {
      setActiveTab(composerTabIntent);
      clearComposerIntent();
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [composerTabIntent, composerFocusNonce, clearComposerIntent]);

  const activeSpec = COMPOSER_TABS.find((t) => t.id === activeTab) ?? COMPOSER_TABS[0];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!summary.trim()) return;

    const dueAtIso =
      activeTab === "follow_up" && dueLocal
        ? new Date(dueLocal).toISOString()
        : undefined;

    try {
      await createActivity.mutateAsync({
        type: activeTab,
        summary: summary.trim(),
        due_at: dueAtIso,
      });
      setSummary("");
      toast.success(
        activeTab === "follow_up"
          ? "Follow-up scheduled & reminder created"
          : `${activeSpec.label} logged`,
      );
    } catch {
      toast.error("Failed to save activity. Please try again.");
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-gray-200 bg-gray-50/70 p-3.5 shrink-0"
    >
      <div className="flex flex-wrap items-center gap-1.5 mb-3">
        {COMPOSER_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold transition-all cursor-pointer ${
                isActive
                  ? "bg-[#022228] text-[#2ae9c9]"
                  : "bg-white text-gray-600 border border-gray-200 hover:border-gray-300"
              }`}
            >
              <Icon size={12} />
              {tab.label}
            </button>
          );
        })}
      </div>

      <textarea
        ref={inputRef}
        rows={2}
        value={summary}
        onChange={(e) => setSummary(e.target.value)}
        placeholder={activeSpec.placeholder}
        className="w-full resize-none rounded-xl border border-gray-200 bg-white px-3 py-2 text-[13px] text-[#070b16] placeholder:text-gray-400 outline-none focus:border-[#022228]"
      />

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        {activeTab === "follow_up" ? (
          <label className="flex items-center gap-2 text-[11px] font-medium text-gray-600">
            <span>Due:</span>
            <input
              type="datetime-local"
              value={dueLocal}
              onChange={(e) => setDueLocal(e.target.value)}
              className="rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-[11px] text-[#070b16] outline-none focus:border-[#022228]"
              required
            />
          </label>
        ) : (
          <span className="text-[11px] text-gray-400">
            Updates last activity &amp; clears inactivity alerts
          </span>
        )}

        <button
          type="submit"
          disabled={!summary.trim() || createActivity.isPending}
          className="se-primary inline-flex items-center gap-1.5 px-4 py-1.5 text-[12px] font-semibold disabled:opacity-50 cursor-pointer"
        >
          <Send size={12} />
          {createActivity.isPending ? "Saving…" : activeTab === "follow_up" ? "Schedule" : "Save"}
        </button>
      </div>
    </form>
  );
}
