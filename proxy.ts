import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { classifyDevice, shouldServeMobile, VIEW_COOKIE, VIEWPORT_COOKIE } from "@/lib/pwa/device";
import {
  hasMobileScreen,
  isMobileTreePath,
  stripMobilePrefix,
  toMobilePath,
} from "@/lib/pwa/mobile-routes";
import { isPathDisabled } from "@/lib/config/feature-flags";

/**
 * Device routing for the mobile PWA.
 *
 * - Phones: app routes that have a mobile screen are rewritten to `/m/*`
 *   (the URL in the address bar does not change).
 * - Tablets / desktops: the phone app when the window is phone-width (p23_vp=narrow), else the web. Direct visits to `/m/*` are redirected
 *   to the web route.
 * - `p23_view=web` opts a phone out; `p23_view=mobile` opts a tablet in.
 *   Desktops always get the web app (a stale mobile cookie is cleared).
 */

const VARY = "User-Agent, Sec-CH-UA-Mobile, Cookie";

function withDeviceHeaders(response: NextResponse): NextResponse {
  response.headers.set("Vary", VARY);
  response.headers.set("Accept-CH", "Sec-CH-UA-Mobile");
  return response;
}

export function proxy(request: NextRequest): NextResponse {
  const response = route(request);
  // A laptop must never stay stuck in the phone UI: drop a leftover "mobile" override.
  if (
    request.cookies.get(VIEW_COOKIE)?.value === "mobile" &&
    classifyDevice(request.headers.get("user-agent"), request.headers.get("sec-ch-ua-mobile")) === "desktop"
  ) {
    response.cookies.delete(VIEW_COOKIE);
  }
  return response;
}

function route(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;

  // A module that is switched off is closed by URL too, not only hidden from the nav.
  const appPath = isMobileTreePath(pathname) ? stripMobilePrefix(pathname) : pathname;
  if (isPathDisabled(appPath)) {
    const url = request.nextUrl.clone();
    url.pathname = isPathDisabled("/dashboard") ? "/settings" : "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }

  const isMobile = shouldServeMobile(
    request.headers.get("user-agent"),
    request.headers.get("sec-ch-ua-mobile"),
    request.cookies.get(VIEW_COOKIE)?.value,
    request.cookies.get(VIEWPORT_COOKIE)?.value,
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
