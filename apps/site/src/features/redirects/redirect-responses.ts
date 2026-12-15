import { PRODUCTION_APP_URL } from "@spoolsync/web-shared/config/app-url";
import { AFFILIATE_PROGRAMS, resolveRedirect } from "@spoolsync/web-shared/features/affiliates";

import { legacyPageTarget } from "./legacy-pages";

const MOVED_HEADERS = { "Cache-Control": "public, max-age=3600" } as const;

const AFFILIATE_HEADERS = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
} as const;

/** Sends an old `/app/` link to the app Worker; the browser keeps the `#/route` fragment. */
export function legacyAppResponse(): Response {
  return new Response(null, {
    status: 301,
    headers: { ...MOVED_HEADERS, Location: PRODUCTION_APP_URL },
  });
}

/** Sends an old inventory page (`/load`, `/sync`, `/inventory`, `/connections`) to its app screen. */
export function legacyPageResponse(url: URL): Response {
  const moved = legacyPageTarget(url, PRODUCTION_APP_URL);
  if (!moved) return new Response("Not found", { status: 404 });
  return new Response(null, {
    status: 301,
    headers: { ...MOVED_HEADERS, Location: moved },
  });
}

/**
 * Shop links point at `/go/<program>?…` on this site instead of at the shops, so the affiliate
 * parameters live here and the pages never carry them. An unknown program or nothing to search for
 * sends the visitor to the site, not an error page.
 */
export function affiliateResponse(request: Request): Response {
  const url = new URL(request.url);
  const target = resolveRedirect(url, AFFILIATE_PROGRAMS, request.headers.get("accept-language"));
  return new Response(null, {
    status: 302,
    headers: { ...AFFILIATE_HEADERS, Location: target ?? "/" },
  });
}
