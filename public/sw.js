/**
 * P23 Marketing Engine — service worker (mobile PWA).
 * Strategy ported from The Factory agent PWA, without tracking/APK/push code.
 *
 * - /_next/static/*  : bypassed (hashed, immutable; the browser cache handles it,
 *                      so the SW can never serve a stale bundle after a deploy)
 * - Navigations      : network-first → cached copy of that page → /offline.html
 * - RSC / /_next/*   : network-first
 * - API GETs         : network-first with a cached fallback when offline
 * - Static files     : stale-while-revalidate
 * - Non-GET requests : never touched
 *
 * Bump VERSION on any change to this file.
 */

const VERSION = "v1";
const STATIC_CACHE = `p23-static-${VERSION}`;
const PAGE_CACHE = `p23-pages-${VERSION}`;
const API_CACHE = `p23-api-${VERSION}`;
const CURRENT_CACHES = [STATIC_CACHE, PAGE_CACHE, API_CACHE];

const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/manifest.webmanifest", "/brand/p23-africa-mark-v2.png"];

/** Never cache these (auth/session state must always be live). */
const NO_CACHE_PATTERNS = [/\/auth\//, /\/login/, /\/logout/, /\/register/, /\/password/, /\/otp/, /\/me\b/];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .catch(() => undefined),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith("p23-") && !CURRENT_CACHES.includes(key))
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (!url.protocol.startsWith("http")) return;
  if (NO_CACHE_PATTERNS.some((pattern) => pattern.test(url.pathname))) return;

  // Cross-origin: only the JSON API is handled (network-first).
  if (url.origin !== self.location.origin) {
    if (url.pathname.includes("/api/")) {
      event.respondWith(networkFirst(request, API_CACHE));
    }
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) return;
  if (url.pathname === "/sw.js" || url.pathname === "/mockServiceWorker.js") return;

  if (request.mode === "navigate") {
    event.respondWith(handleNavigation(request));
    return;
  }

  const isRsc =
    request.headers.get("RSC") === "1" ||
    request.headers.get("Next-Router-Prefetch") === "1" ||
    request.headers.get("Next-Router-State-Tree") != null;

  if (isRsc || url.pathname.startsWith("/_next/") || url.pathname.startsWith("/api/")) {
    event.respondWith(networkFirst(request, PAGE_CACHE));
    return;
  }

  event.respondWith(staleWhileRevalidate(request, STATIC_CACHE));
});

self.addEventListener("message", (event) => {
  const type = event?.data?.type;
  if (type === "SKIP_WAITING") {
    self.skipWaiting();
    return;
  }
  if (type === "CLEAR_USER_CACHES") {
    event.waitUntil(Promise.all([caches.delete(PAGE_CACHE), caches.delete(API_CACHE)]));
    return;
  }
  if (type === "CACHE_ROUTES" && Array.isArray(event.data.routes)) {
    event.waitUntil(cacheRoutes(event.data.routes));
  }
});

self.addEventListener("sync", (event) => {
  if (event.tag === "dashboard-offline-sync") {
    event.waitUntil(notifyClients({ type: "SYNC_REQUESTED" }));
  }
});

async function notifyClients(message) {
  const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  clients.forEach((client) => client.postMessage(message));
}

async function handleNavigation(request) {
  try {
    const response = await fetch(request);
    if (response.ok && response.type === "basic" && !response.redirected) {
      const cache = await caches.open(PAGE_CACHE);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cache = await caches.open(PAGE_CACHE);
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    const offline = await caches.match(OFFLINE_URL);
    return (
      offline ||
      new Response("You are offline.", { status: 503, headers: { "Content-Type": "text/plain" } })
    );
  }
}

async function networkFirst(request, cacheName) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(cacheName);
      cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await caches.match(request);
    if (cached) return cached;
    throw error;
  }
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached);
  return cached || network;
}

async function cacheRoutes(routes) {
  const cache = await caches.open(PAGE_CACHE);
  await Promise.allSettled(
    routes.map(async (route) => {
      const response = await fetch(route, { credentials: "include" });
      if (response.ok && !response.redirected) await cache.put(route, response);
    }),
  );
}
