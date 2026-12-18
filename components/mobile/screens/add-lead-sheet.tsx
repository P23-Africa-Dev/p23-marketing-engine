"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useAuthStore } from "@/store/auth";
import { getActiveCompanyContext } from "@/lib/company-context";
import { useCreateLead, useCrmPipelines, useCrmPreferences, useUpdateLead } from "@/hooks/use-crm";
import { resolveCrmPipelineId } from "@/lib/crm/resolve-pipeline";
import { CRM_LEAD_STAGES, normalizeLeadStage } from "@/lib/crm/stages";
import { MANUAL_LEAD_SOURCES, leadSourceLabel } from "@/lib/crm/sources";
import { getApiErrorMessage } from "@/lib/api/errors";
import type { LeadApiItem } from "@/lib/api/crm";
import { BottomSheet } from "@/components/mobile/bottom-sheet";
import { SearchableSelect } from "@/components/ui/searchable-select";

type FormState = {
  name: string;
  company: string;
  position: string;
  email: string;
  phone: string;
  location: string;
  source: string;
  status: string;
  nextAction: string;
};

const EMPTY: FormState = {
  name: "",
  company: "",
  position: "",
  email: "",
  phone: "",
  location: "",
  source: "manual",
  status: "new",
  nextAction: "",
};

function fromLead(lead: LeadApiItem): FormState {
  return {
    name: lead.name ?? "",
    company: lead.company_name ?? "",
    position: lead.position ?? "",
    email: lead.email ?? "",
    phone: lead.phone ?? "",
    location: lead.location ?? "",
    // Only a hand-picked source can be changed; others are shown read-only.
    source: MANUAL_LEAD_SOURCES.some((s) => s.key === lead.origin) ? (lead.origin as string) : "",
    status: normalizeLeadStage(lead.status),
    nextAction: lead.next_action ?? "",
  };
}

/** Factory form field: #2ae9c9 label over a white/5 input. */
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col">
      <span className="p23-m-form-label mb-1.5">{label}</span>
      {children}
    </label>
  );
}

type LeadFormSheetProps = {
  open: boolean;
  onClose: () => void;
  /** When set, the sheet edits this lead instead of creating one. */
  lead?: LeadApiItem | null;
};

/** Add / edit lead sheet (Factory AddLeadModal layout). */
export function AddLeadSheet({ open, onClose, lead }: LeadFormSheetProps) {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const { apiCompanyId } = getActiveCompanyContext(user);
  const { data: pipelines = [] } = useCrmPipelines(apiCompanyId ?? undefined, "/admin");
  const { data: preferences } = useCrmPreferences(apiCompanyId ?? undefined, "/admin");
  const [form, setForm] = useState<FormState>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const isEdit = Boolean(lead);

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset the form each time the sheet opens
    setForm(lead ? fromLead(lead) : EMPTY);
    setError(null);
  }, [open, lead]);

  const createLead = useCreateLead(
    {
      onSuccess: (created) => {
        toast.success("Lead added");
        onClose();
        router.push(`/crm/leads/${created.id}`);
      },
    },
    "/admin",
  );
  const updateLead = useUpdateLead(
    {
      onSuccess: () => {
        toast.success("Lead updated successfully");
        onClose();
      },
    },
    "/admin",
  );
  const isPending = createLead.isPending || updateLead.isPending;
  const baseline = lead ? fromLead(lead) : EMPTY;
  const isDirty = (Object.keys(EMPTY) as Array<keyof FormState>).some((key) => form[key] !== baseline[key]);

  const set = (key: keyof FormState) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [key]: event.target.value }));

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!form.name.trim()) {
      setError("Lead name is required");
      return;
    }
    if (!apiCompanyId) {
      setError("No active workspace was found for this account.");
      return;
    }
    const fields = {
      name: form.name.trim(),
      company_name: form.company.trim() || null,
      position: form.position.trim() || null,
      email: form.email.trim() || null,
      phone: form.phone.trim() || null,
      location: form.location.trim() || null,
      // Sent only when the user picked a (different) source.
      ...(form.source && form.source !== lead?.origin ? { source: form.source } : {}),
      status: form.status,
      next_action: form.nextAction.trim() || null,
    };
    const onError = (err: unknown) => setError(getApiErrorMessage(err, "Could not save the lead. Try again."));

    if (lead) {
      updateLead.mutate({ leadId: lead.id, payload: { company_id: apiCompanyId, ...fields } }, { onError });
      return;
    }
    const pipelineId = resolveCrmPipelineId(
      pipelines,
      preferences?.preferred_pipeline_id,
      preferences?.company_default_pipeline_id,
    );
    createLead.mutate(
      { company_id: apiCompanyId, ...(pipelineId != null ? { pipeline_id: pipelineId } : {}), ...fields },
      { onError },
    );
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={isEdit ? "Edit Lead" : "Add New Lead"}
      dirty={isDirty}
      footer={
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="p23-btn-ghost flex-1">
            Cancel
          </button>
          <button type="submit" form="m-lead-form" disabled={isPending} className="p23-btn-primary flex-1">
            {isPending ? (
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
            ) : isEdit ? (
              "Save Changes"
            ) : (
              "Save Lead"
            )}
          </button>
        </div>
      }
    >
      <form id="m-lead-form" onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Lead Name *">
          <input className="p23-m-input" value={form.name} onChange={set("name")} autoComplete="name" placeholder="Full name or business" />
        </Field>
        <Field label="Company">
          <input className="p23-m-input" value={form.company} onChange={set("company")} autoComplete="organization" placeholder="Company name" />
        </Field>
        <Field label="Position">
          <input className="p23-m-input" value={form.position} onChange={set("position")} autoComplete="organization-title" placeholder="Role or title" />
        </Field>
        <Field label="Email">
          <input className="p23-m-input" type="email" inputMode="email" value={form.email} onChange={set("email")} autoComplete="email" placeholder="name@company.com" />
        </Field>
        <Field label="Phone">
          <input className="p23-m-input" type="tel" inputMode="tel" value={form.phone} onChange={set("phone")} autoComplete="tel" placeholder="+234…" />
        </Field>
        <Field label="Location">
          <input className="p23-m-input" value={form.location} onChange={set("location")} placeholder="City, country" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Source">
            {lead && lead.source_editable === false ? (
              <div className="p23-m-input opacity-70">{leadSourceLabel(lead)}</div>
            ) : (
              <SearchableSelect
                className="p23-m-input"
                variant="enterprise"
                value={form.source}
                onChange={(next) => setForm((prev) => ({ ...prev, source: next }))}
                options={MANUAL_LEAD_SOURCES.map((s) => ({ value: s.key, label: s.label }))}
                placeholder={lead ? leadSourceLabel(lead) : "Choose a source"}
              />
            )}
          </Field>
          <Field label="Status">
            <SearchableSelect
              className="p23-m-input"
              variant="enterprise"
              value={form.status}
              onChange={(next) => setForm((prev) => ({ ...prev, status: next }))}
              options={CRM_LEAD_STAGES.map((s) => ({ value: s.id, label: s.label }))}
            />
          </Field>
        </div>
        <Field label="Next Action">
          <input className="p23-m-input" value={form.nextAction} onChange={set("nextAction")} placeholder="e.g. Call back on Monday" />
        </Field>
        {error ? (
          <p role="alert" className="ml-1 text-[11px] text-[#EF4444]">
            {error}
          </p>
        ) : null}
      </form>
    </BottomSheet>
  );
}
