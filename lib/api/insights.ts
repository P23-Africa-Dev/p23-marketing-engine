"use client";

/** Insights (/insights): backend app/Http/Controllers/Api/V1/InsightsController.php. */
import { apiRequest } from "./crm-module-request";
import type { MetricDefinition } from "./campaigns";

export type InsightsRange = "30d" | "90d" | "1y";

export type Anomaly = {
  id: number;
  metric: string;
  label: string;
  day: string;
  value: number;
  baseline: number;
  expectedLow: number;
  expectedHigh: number;
  direction: "up" | "down";
  changePercent: number | null;
  summary: string;
};

export type ResponseStats = {
  leads: number;
  responded: number;
  waiting: number;
  medianHours: number | null;
  withinTargetRate: number | null;
};

export type Quality = {
  leads: number;
  qualified: number;
  won: number;
  qualifiedRate: number | null;
  winRate: number | null;
  revenueGbp: number;
  revenuePerLeadGbp: number | null;
};

export type InsightsReport = {
  meta: { range: InsightsRange; period: { start: string; end: string; label: string }; generatedAt: string; leads: number };
  anomalies: Anomaly[];
  speedToLead: ResponseStats & {
    targetHours: number;
    byOwner: Array<ResponseStats & { id: number | null; name: string }>;
    bySource: Array<ResponseStats & { key: string; label: string }>;
    overdue: Array<{ id: number; name: string; company: string | null; hot: boolean; owner: string | null; waitingHours: number }>;
  };
  velocity: {
    stages: { leads: number; engaged: number; qualified: number; won: number };
    stepRates: { engaged: number | null; qualified: number | null; won: number | null; overall: number | null };
    medianDays: { toFirstContact: number | null; toQualified: number | null; toWon: number | null; leadToWon: number | null };
    lost: { total: number; beforeContact: number; afterContact: number; afterQualifying: number };
    stalledDays: number;
    stalledCount: number;
    stalled: Array<{ id: number; name: string; company: string | null; stage: string; days: number; owner: string | null }>;
  };
  sourceQuality: {
    sources: Array<Quality & { key: string; label: string; color: string }>;
    websiteChannels: Array<Quality & { key: string; label: string }>;
  };
  demand: {
    countries: Array<{
      country: string;
      region: string;
      sessions: number;
      sessionsPrevious: number;
      growthPercent: number | null;
      leads: number;
      guideDownloads: number;
      consultations: number;
      won: number;
      revenueGbp: number;
      leadsPer1kVisits: number | null;
      signal: "rising" | "falling" | "new" | null;
    }>;
    regions: Array<{
      region: string;
      sessions: number;
      leads: number;
      guideDownloads: number;
      consultations: number;
      won: number;
      revenueGbp: number;
    }>;
    rising: string[];
  };
  content: {
    pages: Array<Quality & { route: string; title: string; sessions: number; leadRate: number | null }>;
    leadsWithLandingPage: number;
    missedOpportunities: Array<{ route: string; title: string; sessions: number }>;
    guides: Array<Quality & { key: string; title: string; downloads: number }>;
    events: Array<Quality & { key: string; title: string; date: string | null; seats: number }>;
    socialPosts: Array<
      Quality & {
        key: string;
        title: string;
        platform: string;
        account: string | null;
        url: string | null;
        publishedAt: string | null;
        visits: number;
      }
    >;
  };
  definitions: Record<string, MetricDefinition>;
};

export async function fetchInsights(range: InsightsRange): Promise<InsightsReport> {
  return (await apiRequest<InsightsReport>({ method: "GET", path: `/insights?range=${range}` })).data;
}

export async function fetchRecentAnomalies(): Promise<{ items: Anomaly[] }> {
  return (await apiRequest<{ items: Anomaly[] }>({ method: "GET", path: "/insights/anomalies" })).data;
}
