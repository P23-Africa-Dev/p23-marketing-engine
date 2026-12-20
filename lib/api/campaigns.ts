"use client";

/** Campaigns (/campaigns): backend app/Http/Controllers/Api/V1/CampaignController.php. */
import { apiRequest } from "./crm-module-request";
import { downloadFile } from "./download";

export type CampaignRange = "7d" | "30d" | "90d" | "1y" | "all";
export type CampaignAttribution = "last" | "first";
export type CampaignStatus = "upcoming" | "live" | "paused" | "completed";
export const CAMPAIGN_CHANNELS = ["email", "social", "paid_search", "paid_social", "events", "partners", "content", "other"] as const;
export type CampaignChannel = (typeof CAMPAIGN_CHANNELS)[number];

export type MetricDefinition = { what: string; how: string; note: string };

export type CampaignRow = {
  id: number;
  name: string;
  utmCampaign: string;
  engine: string | null;
  engineLabel: string | null;
  channel: CampaignChannel | null;
  status: CampaignStatus;
  paused: boolean;
  startsOn: string | null;
  endsOn: string | null;
  owner: { id: number; name: string } | null;
  notes: string | null;
  budgetGbp: number;
  spendGbp: number;
  sessions: number;
  leads: number;
  qualified: number;
  won: number;
  revenueGbp: number;
  leadRate: number | null;
  conversionRate: number | null;
  costPerLeadGbp: number | null;
  roas: number | null;
  leadIds: number[];
};

export type CampaignsReport = {
  meta: { range: CampaignRange; period: { start: string; end: string; label: string }; attribution: CampaignAttribution; generatedAt: string };
  totals: {
    campaigns: number;
    live: number;
    upcoming: number;
    sessions: number;
    leads: number;
    qualified: number;
    won: number;
    revenueGbp: number;
    spendGbp: number;
    budgetGbp: number;
    costPerLeadGbp: number | null;
    roas: number | null;
    websiteLeads: number;
    websiteLeadsWithCampaign: number;
  };
  campaigns: CampaignRow[];
  untracked: Array<{ utmCampaign: string; sessions: number; leads: number }>;
  definitions: Record<string, MetricDefinition>;
};

export type CampaignInput = {
  name: string;
  utm_campaign: string;
  engine?: string | null;
  channel?: CampaignChannel | null;
  budget_gbp?: number;
  spend_gbp?: number;
  starts_on?: string | null;
  ends_on?: string | null;
  paused?: boolean;
  notes?: string | null;
};

export async function fetchCampaigns(range: CampaignRange, attribution: CampaignAttribution): Promise<CampaignsReport> {
  return (await apiRequest<CampaignsReport>({ method: "GET", path: `/campaigns?range=${range}&attribution=${attribution}` })).data;
}

export async function createCampaign(input: CampaignInput): Promise<{ id: number }> {
  return (await apiRequest<{ id: number }>({ method: "POST", path: "/campaigns", body: input })).data;
}

export async function updateCampaign({ id, ...input }: Partial<CampaignInput> & { id: number }): Promise<{ id: number }> {
  return (await apiRequest<{ id: number }>({ method: "PATCH", path: `/campaigns/${id}`, body: input })).data;
}

export async function deleteCampaign(id: number): Promise<void> {
  await apiRequest<null>({ method: "DELETE", path: `/campaigns/${id}` });
}

export function downloadCampaignsCsv(range: CampaignRange, attribution: CampaignAttribution): Promise<string> {
  return downloadFile(`/campaigns/export?range=${range}&attribution=${attribution}`, `p23-campaigns-${range}.csv`);
}
