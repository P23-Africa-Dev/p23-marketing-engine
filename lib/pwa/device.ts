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

/**
 * Current window width class, written by the browser (ViewportModeSync) so the
 * server can serve the phone app to narrow windows and switch live on resize.
 */
export const VIEWPORT_COOKIE = "p23_vp";
export type ViewportClass = "narrow" | "wide";
/** Below this width a window gets the phone app (tablets and up keep the web app). */
export const MOBILE_MAX_WIDTH = 767;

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

/**
 * True when the request should get the mobile app.
 * - Phones: always, unless "View desktop site" (p23_view=web).
 * - Desktops and tablets: when the window is phone-width (p23_vp=narrow).
 *   A tablet may also opt in explicitly (p23_view=mobile). A desktop ignores
 *   p23_view=mobile (it is cleared by proxy.ts), so it follows the window width only.
 */
export function shouldServeMobile(
  userAgent: string | null | undefined,
  secChUaMobile?: string | null,
  preference?: string | null,
  viewport?: string | null,
): boolean {
  const device = classifyDevice(userAgent, secChUaMobile);
  const pref = parseViewPreference(preference);
  if (pref === "web") return false;
  if (device === "phone") return true;
  if (device === "tablet" && pref === "mobile") return true;
  return viewport === "narrow";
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
