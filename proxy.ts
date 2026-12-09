import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { shouldServeMobile, VIEW_COOKIE } from "@/lib/pwa/device";
import {
  hasMobileScreen,
  isMobileTreePath,
  stripMobilePrefix,
  toMobilePath,
} from "@/lib/pwa/mobile-routes";
import { AUTH_TOKEN_COOKIE } from "@/lib/auth/session";

/**
 * Device routing for the mobile PWA.
 *
 * - Phones: app routes that have a mobile screen are rewritten to `/m/*`
 *   (the URL in the address bar does not change).
 * - Tablets / desktops: untouched. Direct visits to `/m/*` are redirected
 *   to the web route.
 * - `p23_view=mobile|web` cookie overrides detection either way.
 */

const VARY = "User-Agent, Sec-CH-UA-Mobile, Cookie";

function withDeviceHeaders(response: NextResponse): NextResponse {
  response.headers.set("Vary", VARY);
  response.headers.set("Accept-CH", "Sec-CH-UA-Mobile");
  return response;
}

export function proxy(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;

  const isMobile = shouldServeMobile(
    request.headers.get("user-agent"),
    request.headers.get("sec-ch-ua-mobile"),
    request.cookies.get(VIEW_COOKIE)?.value,
  );

  // Direct hits on the mobile tree.
  if (isMobileTreePath(pathname)) {
    if (isMobile) return withDeviceHeaders(NextResponse.next());
    const url = request.nextUrl.clone();
    url.pathname = stripMobilePrefix(pathname);
    return withDeviceHeaders(NextResponse.redirect(url));
  }

  if (!isMobile) {
    return hasMobileScreen(pathname) || pathname === "/"
      ? withDeviceHeaders(NextResponse.next())
      : NextResponse.next();
  }

  // Phone, signed in, on the marketing landing page → open the app.
  if (pathname === "/" && request.cookies.get(AUTH_TOKEN_COOKIE)?.value) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return withDeviceHeaders(NextResponse.redirect(url));
  }

  if (hasMobileScreen(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = toMobilePath(pathname);
    return withDeviceHeaders(NextResponse.rewrite(url));
  }

  return pathname === "/" ? withDeviceHeaders(NextResponse.next()) : NextResponse.next();
}

export const config = {
  matcher: [
    // Skip Next internals, API routes, the service worker, manifest, icons and static files.
    "/((?!_next/|api/|sw\\.js|mockServiceWorker\\.js|manifest\\.webmanifest|icon|apple-icon|favicon\\.ico|offline\\.html|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?|ttf|eot|css|js|map|txt|xml|json|pdf)$).*)",
  ],
};
