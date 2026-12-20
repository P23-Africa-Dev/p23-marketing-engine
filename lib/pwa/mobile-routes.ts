/**
 * Routes that have a dedicated mobile screen under `app/m/*`.
 * On phones, proxy.ts rewrites these paths to `/m<path>` (URL unchanged).
 * Anything not listed falls through to the regular web page, so new web
 * routes never break on phones while their mobile screen is being built.
 */

export const MOBILE_PREFIX = "/m";

const MOBILE_ROUTE_PATTERNS: RegExp[] = [
  // Mobile-specific screens
  /^\/dashboard\/?$/,
  /^\/crm\/leads\/?$/,
  /^\/crm\/leads\/[^/]+\/?$/,
  /^\/more\/?$/,
  // Web pages rendered inside the mobile shell (app/m/* re-exports)
  /^\/crm(\/(automation|analytics|whatsapp))?\/?$/,
  /^\/social-listening\/?$/,
  /^\/smart-leads\/?$/,
  /^\/customers\/?$/,
  /^\/email-automation\/?$/,
  /^\/settings\/?$/,
  /^\/sales-engine(\/(outreach|pending-review))?\/?$/,
  /^\/legacy(\/(brn|clicks|consultations|contacts|ebooks|events|expansion|resource-hub))?\/?$/,
  /^\/(analytics|duplicates|insights)\/?$/,
];

export function hasMobileScreen(pathname: string): boolean {
  return MOBILE_ROUTE_PATTERNS.some((pattern) => pattern.test(pathname));
}

export function toMobilePath(pathname: string): string {
  return `${MOBILE_PREFIX}${pathname}`;
}

export function isMobileTreePath(pathname: string): boolean {
  return pathname === MOBILE_PREFIX || pathname.startsWith(`${MOBILE_PREFIX}/`);
}

export function stripMobilePrefix(pathname: string): string {
  if (!isMobileTreePath(pathname)) return pathname;
  const stripped = pathname.slice(MOBILE_PREFIX.length);
  return stripped || "/dashboard";
}
