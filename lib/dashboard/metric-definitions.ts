"use client";

import { createContext, useContext } from "react";

/**
 * Plain-English definitions of the Executive dashboard figures, shown in the
 * info hints. The backend owns the wording
 * (backend/app/Support/Reporting/MetricDefinitions.php) and sends it with the
 * dashboard as data.definitions, so a hint always describes the formula that
 * produced the number next to it (and matches the CSV export).
 */
export interface MetricDefinition {
  what: string;
  how: string;
  note: string;
}

export type MetricKey =
  | "kpi.totalRevenue"
  | "kpi.qualifiedLeads"
  | "kpi.conversionRate"
  | "kpi.activeOpps"
  | "kpi.programmes"
  | "revenueFlow"
  | "engines"
  | "hotLeads"
  | "leadSources"
  | "funnel"
  | "activity"
  | "breakdown.regions"
  | "forecast.projection"
  | "forecast.growth"
  | "forecast.coverage"
  | "forecast.months";

export type MetricDefinitions = Partial<Record<MetricKey, MetricDefinition>>;

export const MetricDefinitionsContext = createContext<MetricDefinitions>({});

export function useMetricDefinition(key: MetricKey): MetricDefinition | undefined {
  return useContext(MetricDefinitionsContext)[key];
}
