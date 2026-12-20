"use client";

import { crmModuleAuthHeaders, crmModuleUrl } from "./crm-module-request";
import { ApiRequestError } from "./errors";
import { notifyModulesUnauthorized } from "@/lib/sales-engine/modules-transport";

/** Downloads a CSV (or any file) from the API with the session's token; returns the file name. */
export async function downloadFile(path: string, fallbackName: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(crmModuleUrl(path), { headers: { Accept: "text/csv", ...crmModuleAuthHeaders() } });
  } catch {
    throw new ApiRequestError("Couldn't reach the server. Check your connection.", 0);
  }
  if (res.status === 401) notifyModulesUnauthorized();
  if (!res.ok) {
    const json = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new ApiRequestError(json?.message || "Couldn't download the file.", res.status);
  }
  const disposition = res.headers.get("Content-Disposition") ?? "";
  const filename = /filename="?([^";]+)"?/i.exec(disposition)?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return filename;
}
