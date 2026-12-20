"use client";

import { useMemo, useState } from "react";
import { Download, Megaphone, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import ConfirmDeleteModal from "@/components/ui/confirm-delete-modal";
import { InfoHint } from "@/components/dashboard/executive/widgets/info-hint";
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
import { useCampaigns, useCreateCampaign, useDeleteCampaign, useUpdateCampaign } from "@/hooks/use-marketing-ops";
import {
  CAMPAIGN_CHANNELS,
  downloadCampaignsCsv,
  type CampaignAttribution,
  type CampaignInput,
  type CampaignRange,
  type CampaignRow,
  type CampaignStatus,
} from "@/lib/api/campaigns";
import { ENGINE_LABELS, ENGINE_SLUGS } from "@/lib/api/contracts/customers";
import { formatCompactNumber, formatDate, formatGbp } from "@/lib/format";

const RANGES = [
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
  { value: "1y", label: "12 months" },
  { value: "all", label: "All time" },
] as const satisfies ReadonlyArray<{ value: CampaignRange; label: string }>;

const ATTRIBUTIONS = [
  { value: "last", label: "Last touch" },
  { value: "first", label: "First touch" },
] as const satisfies ReadonlyArray<{ value: CampaignAttribution; label: string }>;

const STATUS_STYLE: Record<CampaignStatus, string> = {
  live: "bg-emerald-50 text-emerald-700",
  upcoming: "bg-sky-50 text-sky-700",
  paused: "bg-amber-50 text-amber-700",
  completed: "bg-slate-100 text-slate-600",
};

const CHANNEL_LABEL: Record<string, string> = {
  email: "Email", social: "Social", paid_search: "Paid search", paid_social: "Paid social",
  events: "Events", partners: "Partners", content: "Content", other: "Other",
};

const money = (v: number | null) => (v === null ? "—" : formatGbp(v));
const ratio = (v: number | null) => (v === null ? "—" : `${v.toFixed(1)}×`);
const pct = (v: number | null) => (v === null ? "—" : `${v.toFixed(1)}%`);

/**
 * Campaigns: every campaign P23 runs, matched to website traffic by its
 * utm_campaign tag, with the leads, won deals and revenue it produced.
 */
export function CampaignsView() {
  const [range, setRange] = useState<CampaignRange>("all");
  const [attribution, setAttribution] = useState<CampaignAttribution>("last");
  const [editing, setEditing] = useState<CampaignRow | "new" | { utm: string } | null>(null);
  const [deleting, setDeleting] = useState<CampaignRow | null>(null);
  const [downloading, setDownloading] = useState(false);
  const { data, isLoading, isError, refetch } = useCampaigns(range, attribution);
  const remove = useDeleteCampaign();
  const def = data?.definitions ?? {};

  async function exportCsv() {
    setDownloading(true);
    try {
      toast.success(`Downloaded ${await downloadCampaignsCsv(range, attribution)}`);
    } catch (e) {
      toast.error(errorText(e, "Couldn't export the campaigns."));
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="p23-light-page w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-12" data-testid="campaigns-view">
      <PageHeader
        eyebrow="CAMPAIGNS"
        title="Campaigns"
        subtitle="What each campaign cost and what it brought in: visits from its tracked links, the leads they became, deals won and revenue."
        actions={
          <>
            <Segmented label="Period" options={RANGES} value={range} onChange={setRange} />
            <Segmented label="Credit leads by" options={ATTRIBUTIONS} value={attribution} onChange={setAttribution} />
            <Button onClick={exportCsv} disabled={!data || downloading}>
              <Download className="w-3.5 h-3.5" /> Export CSV
            </Button>
            <Button variant="primary" onClick={() => setEditing("new")} data-testid="campaigns-add">
              <Plus className="w-3.5 h-3.5" /> New campaign
            </Button>
          </>
        }
      />

      {isError ? (
        <ErrorState description="We couldn't load the campaigns." onRetry={() => refetch()} />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-6">
            <StatCard label="Leads from campaigns" testId="campaigns-kpi-leads" definition={def["campaign.leads"]}
              value={data ? formatCompactNumber(data.totals.leads) : "…"}
              sub={data ? `of ${formatCompactNumber(data.totals.websiteLeads)} website leads in the period` : null} />
            <StatCard label="Won" testId="campaigns-kpi-won" definition={def["campaign.won"]}
              value={data ? formatCompactNumber(data.totals.won) : "…"}
              sub={data ? `${formatCompactNumber(data.totals.qualified)} qualified` : null} />
            <StatCard label="Revenue" testId="campaigns-kpi-revenue" definition={def["campaign.revenue"]}
              value={data ? formatGbp(data.totals.revenueGbp) : "…"} />
            <StatCard label="Spend" testId="campaigns-kpi-spend" definition={def["campaign.spend"]}
              value={data ? formatGbp(data.totals.spendGbp) : "…"}
              sub={data ? `budget ${formatGbp(data.totals.budgetGbp)} · ${data.totals.live} live, ${data.totals.upcoming} upcoming` : null} />
            <StatCard label="Return on spend" testId="campaigns-kpi-roas" definition={def["campaign.roas"]}
              value={data ? ratio(data.totals.roas) : "…"}
              sub={data ? `cost per lead ${money(data.totals.costPerLeadGbp)}` : null} />
          </div>

          <Panel title={data ? `All campaigns · ${data.meta.period.label}` : "All campaigns"} testId="campaigns-table">
            {isLoading ? (
              <LoadingRows />
            ) : !data || data.campaigns.length === 0 ? (
              <EmptyState icon={Megaphone} title="No campaigns yet"
                description="Add a campaign with the utm_campaign tag its links use, and its visits, leads and revenue appear here."
                actionLabel="New campaign" onAction={() => setEditing("new")} />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[12.5px]">
                  <thead>
                    <tr className="text-left text-[11px] uppercase tracking-wide text-[#94a3b8]">
                      <th className="px-5 py-2.5 font-semibold">Campaign</th>
                      <Th label="Sessions" def={def["campaign.sessions"]} />
                      <Th label="Leads" def={def["campaign.leads"]} />
                      <Th label="Qualified" def={def["campaign.qualified"]} />
                      <Th label="Won" def={def["campaign.won"]} />
                      <Th label="Revenue" def={def["campaign.revenue"]} />
                      <Th label="Spend" def={def["campaign.spend"]} />
                      <Th label="Cost / lead" def={def["campaign.cpl"]} />
                      <Th label="Return" def={def["campaign.roas"]} />
                      <th className="px-3 py-2.5" />
                    </tr>
                  </thead>
                  <tbody>
                    {data.campaigns.map((c) => (
                      <tr key={c.id} className="border-t border-slate-100 hover:bg-slate-50/60" data-testid={`campaign-row-${c.id}`}>
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-[#070b16]">{c.name}</span>
                            <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold capitalize ${STATUS_STYLE[c.status]}`}>{c.status}</span>
                          </div>
                          <div className="text-[11px] text-[#94a3b8] mt-0.5">
                            utm_campaign={c.utmCampaign}
                            {c.channel ? ` · ${CHANNEL_LABEL[c.channel] ?? c.channel}` : ""}
                            {c.engineLabel ? ` · ${c.engineLabel}` : ""}
                            {c.startsOn || c.endsOn ? ` · ${formatDate(c.startsOn, "…")} – ${formatDate(c.endsOn, "open")}` : ""}
                          </div>
                        </td>
                        <Td>{formatCompactNumber(c.sessions)}</Td>
                        <Td>{formatCompactNumber(c.leads)}</Td>
                        <Td>{formatCompactNumber(c.qualified)}</Td>
                        <Td>{formatCompactNumber(c.won)}{c.conversionRate !== null ? <span className="text-[#94a3b8]"> · {pct(c.conversionRate)}</span> : null}</Td>
                        <Td>{formatGbp(c.revenueGbp)}</Td>
                        <Td>
                          {formatGbp(c.spendGbp)}
                          {c.budgetGbp > 0 ? <span className="text-[#94a3b8]"> / {formatGbp(c.budgetGbp)}</span> : null}
                        </Td>
                        <Td>{money(c.costPerLeadGbp)}</Td>
                        <Td><span className={c.roas !== null && c.roas >= 1 ? "text-emerald-700 font-semibold" : ""}>{ratio(c.roas)}</span></Td>
                        <td className="px-3 py-3 text-right whitespace-nowrap">
                          <button type="button" aria-label={`Edit ${c.name}`} onClick={() => setEditing(c)} className="p-1.5 text-[#94a3b8] hover:text-[#070b16]">
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" aria-label={`Delete ${c.name}`} onClick={() => setDeleting(c)} className="p-1.5 text-[#94a3b8] hover:text-[#dc2626]">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          {data && data.untracked.length > 0 ? (
            <div className="mt-6">
              <Panel testId="campaigns-untracked"
                title={<span className="inline-flex items-center gap-1.5">Tags in traffic with no campaign {def["campaign.untracked"] ? <InfoHint definition={def["campaign.untracked"]} id="campaign-untracked" label="About untracked tags" /> : null}</span>}>
                <ul className="divide-y divide-slate-100">
                  {data.untracked.map((u) => (
                    <li key={u.utmCampaign} className="flex items-center justify-between gap-3 px-5 py-2.5 text-[12.5px]">
                      <span className="font-mono text-[12px] text-[#070b16]">{u.utmCampaign}</span>
                      <span className="text-[#64748b]">{formatCompactNumber(u.sessions)} sessions · {formatCompactNumber(u.leads)} leads</span>
                      <Button onClick={() => setEditing({ utm: u.utmCampaign })}>
                        <Plus className="w-3.5 h-3.5" /> Add as campaign
                      </Button>
                    </li>
                  ))}
                </ul>
              </Panel>
            </div>
          ) : null}
        </>
      )}

      {editing !== null ? (
        <CampaignForm
          campaign={typeof editing === "object" && "id" in editing ? editing : null}
          utm={typeof editing === "object" && "utm" in editing ? editing.utm : ""}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <ConfirmDeleteModal
        isOpen={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Delete campaign"
        description={`Delete "${deleting?.name}"? Its visits and leads stay; they just won't be grouped under this campaign.`}
        onConfirm={() =>
          deleting &&
          remove.mutate(deleting.id, {
            onSuccess: () => toast.success("Campaign deleted"),
            onError: (e) => toast.error(errorText(e, "Couldn't delete the campaign.")),
          })
        }
      />
    </div>
  );
}

function Th({ label, def }: { label: string; def?: { what: string; how?: string; note?: string } }) {
  return (
    <th className="px-3 py-2.5 font-semibold text-right whitespace-nowrap">
      <span className="inline-flex items-center gap-1">
        {label}
        {def ? <InfoHint definition={def} id={`th-${label}`} label={`About ${label.toLowerCase()}`} /> : null}
      </span>
    </th>
  );
}

function Td({ children }: { children: React.ReactNode }) {
  return <td className="px-3 py-3 text-right tabular-nums text-[#334155] whitespace-nowrap">{children}</td>;
}

function CampaignForm({ campaign, utm, onClose }: { campaign: CampaignRow | null; utm: string; onClose: () => void }) {
  const create = useCreateCampaign();
  const update = useUpdateCampaign();
  const mutation = campaign ? update : create;
  const [form, setForm] = useState<CampaignInput>(() => ({
    name: campaign?.name ?? "",
    utm_campaign: campaign?.utmCampaign ?? utm,
    channel: campaign?.channel ?? null,
    engine: campaign?.engine ?? null,
    budget_gbp: campaign?.budgetGbp ?? 0,
    spend_gbp: campaign?.spendGbp ?? 0,
    starts_on: campaign?.startsOn ?? null,
    ends_on: campaign?.endsOn ?? null,
    paused: campaign?.paused ?? false,
    notes: campaign?.notes ?? "",
  }));
  const set = <K extends keyof CampaignInput>(key: K, value: CampaignInput[K]) => setForm((f) => ({ ...f, [key]: value }));
  const err = (field: string) => fieldError(mutation.error, field);
  const link = useMemo(() => (form.utm_campaign ? `https://p23africa.com/?utm_source=…&utm_medium=…&utm_campaign=${encodeURIComponent(form.utm_campaign.trim().toLowerCase())}` : ""), [form.utm_campaign]);

  function submit() {
    const payload = { ...form, notes: form.notes || null, starts_on: form.starts_on || null, ends_on: form.ends_on || null };
    const done = {
      onSuccess: () => {
        toast.success(campaign ? "Campaign saved" : "Campaign added");
        onClose();
      },
    };
    if (campaign) update.mutate({ id: campaign.id, ...payload }, done);
    else create.mutate(payload, done);
  }

  return (
    <Modal title={campaign ? "Edit campaign" : "New campaign"} onClose={onClose} testId="campaign-form"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={submit} disabled={mutation.isPending || !form.name.trim() || !form.utm_campaign.trim()}>
            {mutation.isPending ? "Saving…" : "Save campaign"}
          </Button>
        </>
      }>
      {mutation.error && !Object.keys((mutation.error as { errors?: object }).errors ?? {}).length ? (
        <p className="text-[12px] text-[#dc2626]">{errorText(mutation.error, "Couldn't save the campaign.")}</p>
      ) : null}
      <Field label="Name" error={err("name")}>
        <input className={inputClass} value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Lagos Market Entry Summit" />
      </Field>
      <Field label="Tag (utm_campaign)" error={err("utm_campaign")}
        hint={link ? `Links tagged like ${link} count towards this campaign.` : "The utm_campaign value on the campaign's links. Letter case is ignored."}>
        <input className={`${inputClass} font-mono`} value={form.utm_campaign} onChange={(e) => set("utm_campaign", e.target.value)} placeholder="lagos-summit-2027" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Channel" error={err("channel")}>
          <select className={inputClass} value={form.channel ?? ""} onChange={(e) => set("channel", (e.target.value || null) as CampaignInput["channel"])}>
            <option value="">—</option>
            {CAMPAIGN_CHANNELS.map((c) => <option key={c} value={c}>{CHANNEL_LABEL[c]}</option>)}
          </select>
        </Field>
        <Field label="Engine" error={err("engine")}>
          <select className={inputClass} value={form.engine ?? ""} onChange={(e) => set("engine", e.target.value || null)}>
            <option value="">—</option>
            {ENGINE_SLUGS.map((s) => <option key={s} value={s}>{ENGINE_LABELS[s]}</option>)}
          </select>
        </Field>
        <Field label="Budget (£)" error={err("budget_gbp")}>
          <input type="number" min={0} className={inputClass} value={form.budget_gbp ?? 0} onChange={(e) => set("budget_gbp", Number(e.target.value))} />
        </Field>
        <Field label="Spent so far (£)" error={err("spend_gbp")} hint="Update it as invoices come in.">
          <input type="number" min={0} className={inputClass} value={form.spend_gbp ?? 0} onChange={(e) => set("spend_gbp", Number(e.target.value))} />
        </Field>
        <Field label="Starts" error={err("starts_on")}>
          <input type="date" className={inputClass} value={form.starts_on ?? ""} onChange={(e) => set("starts_on", e.target.value)} />
        </Field>
        <Field label="Ends" error={err("ends_on")}>
          <input type="date" className={inputClass} value={form.ends_on ?? ""} onChange={(e) => set("ends_on", e.target.value)} />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-[12.5px] text-[#334155]">
        <input type="checkbox" checked={Boolean(form.paused)} onChange={(e) => set("paused", e.target.checked)} /> Paused
      </label>
      <Field label="Notes" error={err("notes")}>
        <textarea className={inputClass} rows={2} value={form.notes ?? ""} onChange={(e) => set("notes", e.target.value)} />
      </Field>
    </Modal>
  );
}
