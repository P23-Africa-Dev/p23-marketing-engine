"use client";

/** Reports (/reports): backend app/Http/Controllers/Api/V1/ReportController.php. */
import { apiRequest } from "./crm-module-request";
import { downloadFile } from "./download";

export type ReportKind = "executive" | "website" | "social" | "campaigns";
export type ReportSchedule = "none" | "weekly" | "monthly";

export type ReportCatalogItem = {
  kind: ReportKind;
  label: string;
  description: string;
  ranges: string[];
  options: Record<string, string[]>;
};

export type SavedReport = {
  id: number;
  name: string;
  kind: ReportKind;
  range: string;
  options: Record<string, string>;
  schedule: ReportSchedule;
  scheduleDay: number | null;
  scheduleHour: number;
  recipients: string[];
  owner: { id: number; name: string } | null;
  nextRunAt: string | null;
  lastRunAt: string | null;
};

export type ReportRun = {
  id: number;
  savedReportId: number | null;
  name: string;
  kind: ReportKind;
  range: string;
  trigger: "manual" | "schedule";
  status: "ready" | "failed" | "expired";
  filename: string | null;
  bytes: number;
  emailedTo: string[];
  error: string | null;
  by: string | null;
  createdAt: string | null;
};

export type ReportsOverview = {
  catalog: ReportCatalogItem[];
  saved: SavedReport[];
  runs: ReportRun[];
  scheduleTimezone: string;
  historyDays: number;
};

export type SavedReportInput = {
  name: string;
  kind: ReportKind;
  range: string;
  options?: Record<string, string>;
  schedule?: ReportSchedule;
  schedule_day?: number | null;
  schedule_hour?: number;
  recipients?: string[];
};

export async function fetchReports(): Promise<ReportsOverview> {
  return (await apiRequest<ReportsOverview>({ method: "GET", path: "/reports" })).data;
}

export async function generateReport(input: { kind: ReportKind; range: string; options?: Record<string, string> }): Promise<ReportRun> {
  return (await apiRequest<ReportRun>({ method: "POST", path: "/reports/generate", body: input })).data;
}

export async function saveReport(input: SavedReportInput & { id?: number }): Promise<SavedReport> {
  const { id, ...body } = input;
  return (await apiRequest<SavedReport>({ method: id ? "PUT" : "POST", path: id ? `/reports/saved/${id}` : "/reports/saved", body })).data;
}

export async function deleteSavedReport(id: number): Promise<void> {
  await apiRequest({ method: "DELETE", path: `/reports/saved/${id}` });
}

export async function runSavedReport(id: number): Promise<ReportRun> {
  return (await apiRequest<ReportRun>({ method: "POST", path: `/reports/saved/${id}/run` })).data;
}

export function downloadReportRun(run: Pick<ReportRun, "id" | "filename">): Promise<string> {
  return downloadFile(`/reports/runs/${run.id}/download`, run.filename ?? `p23-report-${run.id}.csv`);
}
