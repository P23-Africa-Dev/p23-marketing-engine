import { z } from "zod";
import type { ImportLeadRow } from "@/lib/api/crm";

const importRowSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  email: z.string().trim().email("Invalid email format").optional().or(z.literal("")),
  phone: z
    .string()
    .trim()
    .refine((v) => !v || v.replace(/\D+/g, "").length >= 7, "Invalid phone number")
    .optional(),
});

export type ImportPreflightSummary = {
  totalRows: number;
  invalidRowCount: number;
  intraFileDuplicateCount: number;
  sampleIssues: string[];
};

export function runClientImportPreflight(rows: ImportLeadRow[]): ImportPreflightSummary {
  let invalidRowCount = 0;
  let intraFileDuplicateCount = 0;
  const sampleIssues: string[] = [];
  const seenEmails = new Set<string>();
  const seenPhones = new Set<string>();

  rows.forEach((row, idx) => {
    const res = importRowSchema.safeParse({
      name: row.name ?? "",
      email: row.email ?? "",
      phone: row.phone ?? "",
    });
    if (!res.success) {
      invalidRowCount += 1;
      if (sampleIssues.length < 3) {
        sampleIssues.push(`Row ${idx + 2}: ${res.error.issues[0]?.message ?? "Invalid row"}`);
      }
    }

    const emailKey = (row.email ?? "").trim().toLowerCase();
    const phoneKey = (row.phone ?? "").replace(/\D+/g, "");
    const dupEmail = Boolean(emailKey && seenEmails.has(emailKey));
    const dupPhone = Boolean(phoneKey.length >= 7 && seenPhones.has(phoneKey));

    if (dupEmail || dupPhone) {
      intraFileDuplicateCount += 1;
      if (sampleIssues.length < 3) {
        sampleIssues.push(
          `Row ${idx + 2}: Duplicate ${dupEmail ? "email" : "phone"} inside this file`,
        );
      }
    }
    if (emailKey) seenEmails.add(emailKey);
    if (phoneKey.length >= 7) seenPhones.add(phoneKey);
  });

  return {
    totalRows: rows.length,
    invalidRowCount,
    intraFileDuplicateCount,
    sampleIssues,
  };
}
