/**
 * Routes that have a dedicated mobile screen under `app/m/*`.
 * On phones, proxy.ts rewrites these paths to `/m<path>` (URL unchanged).
 * Anything not listed falls through to the regular web page, so new web
 * routes never break on phones while their mobile screen is being built.
 */

export const MOBILE_PREFIX = "/m";

const MOBILE_ROUTE_PATTERNS: RegExp[] = [
  /^\/dashboard\/?$/,
  /^\/crm\/?$/,
  /^\/crm\/leads\/?$/,
  /^\/crm\/leads\/[^/]+\/?$/,
  /^\/social-listening\/?$/,
  /^\/smart-leads\/?$/,
  /^\/more\/?$/,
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
