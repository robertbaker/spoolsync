/*
 * SpoolSync app service worker template. The build (`apps/web/vite.config.ts`, helpers in
 * `apps/web/src/features/offline/precache.ts`) fills in the version and the precache list and writes the result to
 * the build output `sw.js`. The app registers it only in production builds and never on loopback hosts, where
 * the CLI serves the same files.
 *
 * Scope: same-origin GET requests for the app's own files and nothing else. Cross-origin requests
 * (Spoolman, TigerTag, Bambuddy, FilamentDB, other APIs) are never intercepted, so credentials and
 * API responses never reach this cache, and neither does anything requested with an Authorization
 * header or answered with Set-Cookie, Cache-Control: no-store, or private.
 *
 * Updates: a new worker installs in the background and waits. The page offers "Reload to update",
 * which sends SKIP_WAITING; nothing swaps under an open tab on its own.
 */
const VERSION = "__VERSION__";
const PRECACHE = /* __PRECACHE__ */ [];
const CACHE_PREFIX = "spoolsync-app-";
const CACHE = `${CACHE_PREFIX}${VERSION}`;
/** Routes live in the hash, so every page is the one shell document. */
const SHELL_URL = new URL("./", self.registration.scope).href;
const ASSETS_PATH = new URL("./assets/", self.registration.scope).pathname;
/** How long a page request waits for the network before showing the saved copy. */
const NETWORK_TIMEOUT_MS = 4000;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // `reload` bypasses the HTTP cache, so a new version never precaches stale files.
      await Promise.all(
        PRECACHE.map(async (path) => {
          const url = new URL(path, self.registration.scope).href;
          const response = await fetch(new Request(url, { cache: "reload" }));
          if (!response.ok) throw new Error(`Precache failed for ${url}: ${response.status}`);
          await cache.put(url, response);
        }),
      );
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

/** Whether a response is safe to keep: a plain same-origin success that may be stored. */
function cacheable(request, response) {
  if (!response || response.status !== 200) return false;
  if (response.type === "opaque" || response.type === "opaqueredirect") return false;
  if (request.headers.has("authorization")) return false;
  if (response.headers.has("set-cookie")) return false;
  const control = response.headers.get("cache-control") || "";
  return !/no-store|private/i.test(control);
}

async function put(key, request, response) {
  if (!cacheable(request, response)) return;
  try {
    const cache = await caches.open(CACHE);
    await cache.put(key, response.clone());
  } catch {
    // Storage is optional when the network returned a usable response.
  }
}

async function cached(key) {
  try {
    return await (await caches.open(CACHE)).match(key);
  } catch {
    return undefined;
  }
}

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms));
}

/** The shell: the network first so a deploy shows up at once, the saved copy when it cannot answer. */
async function shell(request) {
  try {
    const response = await Promise.race([fetch(request), timeout(NETWORK_TIMEOUT_MS)]);
    if (response.status >= 500) return (await cached(SHELL_URL)) || response;
    // Only the scope's own document replaces the saved shell; an error page never does.
    const url = new URL(request.url);
    if (url.origin + url.pathname === SHELL_URL || url.pathname.endsWith("/index.html"))
      await put(SHELL_URL, request, response);
    return response;
  } catch {
    return (await cached(SHELL_URL)) || Response.error();
  }
}

/** Hashed build files never change under the same name: saved copy first. */
async function immutable(request) {
  const saved = await cached(request);
  if (saved) return saved;
  const response = await fetch(request);
  await put(request, request, response);
  return response;
}

/** Everything else in scope (icons, manifest): the network first, the saved copy when offline. */
async function other(request) {
  try {
    const response = await fetch(request);
    await put(request, request, response);
    return response;
  } catch (error) {
    const saved = await cached(request);
    if (saved) return saved;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!request.url.startsWith(self.registration.scope)) return;
  if (url.pathname === self.location.pathname) return;
  if (request.headers.has("range")) return;

  if (request.mode === "navigate") event.respondWith(shell(request));
  else if (url.pathname.startsWith(ASSETS_PATH)) event.respondWith(immutable(request));
  else event.respondWith(other(request));
});
