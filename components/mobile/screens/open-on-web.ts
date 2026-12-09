import { setViewPreference } from "@/lib/pwa/view-preference";

/**
 * Opens a screen that only exists in the full web app (e.g. the ICP builder or
 * the lead-generation chat). Switches this device to the web view; the More tab
 * offers the way back to the mobile app.
 */
export function openOnWeb(path: string): void {
  setViewPreference("web", path);
}
