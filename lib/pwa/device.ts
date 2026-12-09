/**
 * Device classification for the mobile PWA.
 *
 * Phones get the mobile app (served from `app/m/*`); tablets and desktops keep
 * the web app. Unlike The Factory's agent PWA, iPads and Android tablets are
 * NOT treated as mobile.
 */

export type DeviceClass = "phone" | "tablet" | "desktop";

/** Manual override set by "View desktop site" / "Switch to mobile app". */
export const VIEW_COOKIE = "p23_view";
export type ViewPreference = "mobile" | "web";

const PHONE_UA = /iPhone|iPod|Windows Phone|IEMobile|BlackBerry|BB10|Opera Mini|webOS/i;
const TABLET_UA = /iPad|Tablet|PlayBook|Silk|Kindle|KFAPWI|KFTT|Nexus (7|9|10)\b/i;

export function classifyDevice(
  userAgent: string | null | undefined,
  secChUaMobile?: string | null,
): DeviceClass {
  const ua = userAgent ?? "";

  // Client hint (Chromium): "?1" is only sent by phones (tablets send "?0").
  if (secChUaMobile === "?1") return "phone";

  if (TABLET_UA.test(ua)) return "tablet";
  if (PHONE_UA.test(ua)) return "phone";

  if (/Android/i.test(ua)) {
    // Android phones include "Mobile"; Android tablets omit it.
    return /Mobile/i.test(ua) ? "phone" : "tablet";
  }

  // iPadOS 13+ reports desktop Safari ("Macintosh") — treated as web, as intended.
  if (secChUaMobile === "?0") return "desktop";
  if (/Mobi/i.test(ua)) return "phone";
  return "desktop";
}

export function parseViewPreference(value: string | null | undefined): ViewPreference | null {
  return value === "mobile" || value === "web" ? value : null;
}

/** True when the request should get the mobile app. */
export function shouldServeMobile(
  userAgent: string | null | undefined,
  secChUaMobile?: string | null,
  preference?: string | null,
): boolean {
  const pref = parseViewPreference(preference);
  if (pref === "mobile") return true;
  if (pref === "web") return false;
  return classifyDevice(userAgent, secChUaMobile) === "phone";
}

/** Client-side check (browser only). */
export function isPhoneDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const hints = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData;
  if (hints && typeof hints.mobile === "boolean" && hints.mobile) return true;
  return classifyDevice(navigator.userAgent) === "phone";
}

export function isIosDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  // iPadOS 13+ desktop-class Safari
  return /Macintosh/i.test(ua) && typeof navigator.maxTouchPoints === "number" && navigator.maxTouchPoints > 1;
}
