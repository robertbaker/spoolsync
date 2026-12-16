export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

/**
 * Fetches with a deadline that runs until the response headers arrive. Reading the body is not
 * limited, so a large inventory is never cut off part-way through a download or after a write.
 * (`AbortSignal.timeout` would keep running into the body read, so it is not used here.)
 */
export async function fetchWithHeaderTimeout(
  fetchImpl: FetchLike,
  input: string | URL | Request,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const signal = init.signal
    ? AbortSignal.any([init.signal, controller.signal])
    : controller.signal;
  try {
    return await fetchImpl(input, { ...init, signal });
  } finally {
    clearTimeout(timer);
  }
}

const MAX_REDIRECTS = 5;

/**
 * Wraps a fetch so a redirect never leaves the origin it started at. `fetch` drops `Authorization`
 * and `Cookie` on a cross-origin redirect, but it keeps other credential headers (`X-API-Key`,
 * `X-Operator-Id`) and re-sends a 307/308 body, such as a sign-in form. Same-origin redirects, such
 * as http to https upgrades on one host and trailing-slash fixes, are followed. A browser hides a
 * manual redirect from the page (an opaque response), so there the request is repeated and followed
 * the usual way: the server must allow the credential header for the redirect target (CORS) first.
 */
export function withoutCrossOriginRedirects(
  fetchImpl: (input: string, init?: RequestInit) => Promise<Response>,
): FetchLike {
  return async (input, init = {}) => {
    const first = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const origin = new URL(first).origin;
    let target = first;
    let method = (init.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    let body = init.body ?? (input instanceof Request ? input.body : undefined);
    let headers = init.headers ?? (input instanceof Request ? input.headers : undefined);
    for (let hops = 0; ; hops++) {
      const requestInit: RequestInit = {
        ...init,
        method,
        ...(headers !== undefined ? { headers } : {}),
        redirect: "manual",
      };
      if (body === undefined || body === null) {
        delete requestInit.body;
      } else {
        requestInit.body = body;
      }
      const response = await fetchImpl(target, requestInit);
      if (response.type === "opaqueredirect") return fetchImpl(first, init);
      const location =
        response.status >= 300 && response.status < 400 ? response.headers.get("location") : null;
      if (!location) return response;
      void response.body?.cancel().catch(() => {});
      const next = new URL(location, target);
      if (next.origin !== origin)
        throw new Error(
          `The server redirected to a different address (${next.origin}), so the request was not sent there.`,
        );
      if (hops >= MAX_REDIRECTS) throw new Error("The server redirected too many times.");
      if (
        response.status === 303 ||
        ((response.status === 301 || response.status === 302) && method === "POST")
      ) {
        method = "GET";
        body = undefined;
        if (headers !== undefined) {
          const cleaned = new Headers(headers);
          cleaned.delete("content-type");
          cleaned.delete("content-length");
          headers = cleaned;
        }
      }
      target = next.href;
    }
  };
}
