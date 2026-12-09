"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { useAuthStore } from "@/store/auth";
import { getActiveCompanyContext } from "@/lib/company-context";
import { useCreateLead, useCrmPipelines, useCrmPreferences } from "@/hooks/use-crm";
import { resolveCrmPipelineId } from "@/lib/crm/resolve-pipeline";
import { CRM_LEAD_SOURCES, CRM_LEAD_STAGES } from "@/lib/crm/stages";
import { getApiErrorMessage } from "@/lib/api/errors";
import { BottomSheet } from "@/components/mobile/bottom-sheet";

const EMPTY = { name: "", company: "", email: "", phone: "", source: "manual", status: "new" };

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold text-white/70">{label}</span>
      {children}
    </label>
  );
}

/** Quick lead capture for phones (subset of the web Add Lead modal). */
export function AddLeadSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const { apiCompanyId } = getActiveCompanyContext(user);
  const { data: pipelines = [] } = useCrmPipelines(apiCompanyId ?? undefined, "/admin");
  const { data: preferences } = useCrmPreferences(apiCompanyId ?? undefined, "/admin");
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);

  const createLead = useCreateLead(
    {
      onSuccess: (lead) => {
        toast.success("Lead added");
        setForm(EMPTY);
        onClose();
        router.push(`/crm/leads/${lead.id}`);
      },
    },
    "/admin",
  );

  const set = (key: keyof typeof EMPTY) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((prev) => ({ ...prev, [key]: event.target.value }));

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!form.name.trim()) {
      setError("Enter the lead's name.");
      return;
    }
    if (!apiCompanyId) {
      setError("No active workspace was found for this account.");
      return;
    }
    const pipelineId = resolveCrmPipelineId(
      pipelines,
      preferences?.preferred_pipeline_id,
      preferences?.company_default_pipeline_id,
    );
    createLead.mutate(
      {
        company_id: apiCompanyId,
        ...(pipelineId != null ? { pipeline_id: pipelineId } : {}),
        name: form.name.trim(),
        company_name: form.company.trim() || null,
        email: form.email.trim() || null,
        phone: form.phone.trim() || null,
        source: form.source,
        status: form.status,
      },
      { onError: (err) => setError(getApiErrorMessage(err, "Could not add the lead. Try again.")) },
    );
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Add lead"
      footer={
        <button type="submit" form="m-add-lead" disabled={createLead.isPending} className="p23-btn-primary w-full">
          {createLead.isPending ? <Loader2 size={16} className="animate-spin" /> : null}
          Save lead
        </button>
      }
    >
      <form id="m-add-lead" onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Name *">
          <input className="p23-m-input" value={form.name} onChange={set("name")} autoComplete="name" placeholder="Full name or business" />
        </Field>
        <Field label="Company">
          <input className="p23-m-input" value={form.company} onChange={set("company")} autoComplete="organization" />
        </Field>
        <Field label="Email">
          <input className="p23-m-input" type="email" inputMode="email" value={form.email} onChange={set("email")} autoComplete="email" />
        </Field>
        <Field label="Phone">
          <input className="p23-m-input" type="tel" inputMode="tel" value={form.phone} onChange={set("phone")} autoComplete="tel" placeholder="+234…" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Source">
            <select className="p23-m-input" value={form.source} onChange={set("source")}>
              {CRM_LEAD_SOURCES.map((s) => (
                <option key={s.id} value={s.id} className="bg-[#06282f]">
                  {s.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Stage">
            <select className="p23-m-input" value={form.status} onChange={set("status")}>
              {CRM_LEAD_STAGES.map((s) => (
                <option key={s.id} value={s.id} className="bg-[#06282f]">
                  {s.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {error ? (
          <p role="alert" className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
            {error}
          </p>
        ) : null}
      </form>
    </BottomSheet>
  );
}
