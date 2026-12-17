"use client";

import { useMemo, useState } from "react";
import { Loader2, Send } from "lucide-react";
import { renderTemplate, type WhatsAppTemplate } from "@/lib/api/whatsapp";
import { SearchableSelect } from "@/components/ui/searchable-select";

/** Default values for a template's variables, from the lead. */
export function prefillVariables(count: number, leadFields: Record<string, string> | undefined): string[] {
  const guesses = [leadFields?.first_name ?? "", leadFields?.enquiry_topic ?? ""];
  return Array.from({ length: count }, (_, i) => guesses[i] ?? "");
}

export function humanTemplateName(name: string): string {
  return name.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export function TemplatePicker({
  templates,
  leadFields,
  sending,
  onSend,
  submitLabel = "Send template",
}: {
  templates: WhatsAppTemplate[];
  leadFields?: Record<string, string>;
  sending?: boolean;
  onSend: (templateId: number, variables: string[]) => void;
  submitLabel?: string;
}) {
  const usable = useMemo(() => templates.filter((t) => t.sendable), [templates]);
  const [templateId, setTemplateId] = useState<number | null>(usable[0]?.id ?? null);
  const template = usable.find((t) => t.id === templateId) ?? usable[0];
  const [values, setValues] = useState<Record<number, string[]>>({});
  const current = template ? (values[template.id] ?? prefillVariables(template.variable_count, leadFields)) : [];
  const complete = current.every((v) => v.trim() !== "");

  if (!template) {
    return (
      <p className="text-[12px] text-gray-500">
        No approved templates yet. An admin can create one in Settings ▸ WhatsApp.
      </p>
    );
  }

  return (
    <form
      className="flex flex-col gap-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        if (complete && !sending) onSend(template.id, current);
      }}
    >
      <label className="flex flex-col gap-1">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">Template</span>
        <SearchableSelect
          value={String(template.id)}
          onChange={(next) => setTemplateId(Number(next))}
          options={usable.map((t) => ({
            value: String(t.id),
            label: `${humanTemplateName(t.name)} (${t.language})`,
          }))}
          aria-label="Template"
          className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-[13px] text-[#0B1215] focus:border-[#16A34A] focus:outline-none"
        />
      </label>

      {current.map((value, i) => (
        <label key={i} className="flex items-center gap-2">
          <span className="w-10 shrink-0 font-mono text-[11px] text-gray-400">{`{{${i + 1}}}`}</span>
          <input
            value={value}
            onChange={(e) => {
              const next = [...current];
              next[i] = e.target.value;
              setValues((all) => ({ ...all, [template.id]: next }));
            }}
            placeholder="Value"
            aria-label={`Variable ${i + 1}`}
            className="min-w-0 flex-1 rounded-lg border border-gray-200 px-2.5 py-1.5 text-[13px] focus:border-[#16A34A] focus:outline-none"
          />
        </label>
      ))}

      <div className="rounded-xl bg-[#EFEAE2] p-2.5">
        <div className="ml-auto max-w-[90%] rounded-2xl rounded-br-md bg-[#DCF8C6] px-3 py-2 text-[13px] leading-relaxed text-[#0B1215] whitespace-pre-wrap">
          {renderTemplate(template.body, current)}
          {template.buttons.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5 border-t border-black/5 pt-2">
              {template.buttons.map((b) => (
                <span key={b} className="rounded-full bg-white/70 px-2 py-0.5 text-[11px] font-medium text-[#128C7E]">
                  {b}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      <button
        type="submit"
        disabled={!complete || sending}
        className="inline-flex items-center justify-center gap-1.5 self-end rounded-full bg-[#16A34A] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#128C3E] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
      >
        {sending ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
        {submitLabel}
      </button>
    </form>
  );
}
