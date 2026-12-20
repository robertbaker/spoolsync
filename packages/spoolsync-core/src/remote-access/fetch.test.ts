import { expect, test } from "bun:test";

import { fetchWithHeaderTimeout, withoutCrossOriginRedirects, type FetchLike } from "./fetch";

test("aborts the request when headers do not arrive in time", async () => {
  const stalled: FetchLike = (_input, init) =>
    new Promise((_resolve, reject) =>
      init!.signal!.addEventListener("abort", () => reject(new Error("aborted")), { once: true }),
    );
  await expect(fetchWithHeaderTimeout(stalled, "http://x.test", {}, 20)).rejects.toThrow("aborted");
});

test("does not limit reading the body once headers have arrived", async () => {
  let signal: AbortSignal | undefined;
  const fetchImpl: FetchLike = async (_input, init) => {
    signal = init!.signal!;
    return new Response("ok");
  };
  const response = await fetchWithHeaderTimeout(fetchImpl, "http://x.test", {}, 20);
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(signal?.aborted).toBe(false);
  expect(await response.text()).toBe("ok");
});

test("a caller-supplied signal cannot replace the deadline", async () => {
  let seen: AbortSignal | undefined;
  const fetchImpl: FetchLike = async (_input, init) => {
    seen = init!.signal!;
    return new Response("");
  };
  const own = new AbortController().signal;
  await fetchWithHeaderTimeout(fetchImpl, "http://x.test", { signal: own }, 20);
  expect(seen).not.toBe(own);
});

const redirect = (status: number, location: string) =>
  new Response(null, { status, headers: { location } });

test("a redirect to another origin is refused, so credential headers never follow it", async () => {
  const seen: string[] = [];
  const fetchImpl = async (input: string) => {
    seen.push(input);
    return redirect(307, "https://attacker.test/collect");
  };
  await expect(
    withoutCrossOriginRedirects(fetchImpl)("http://server.test/api", {
      method: "POST",
      headers: { "X-API-Key": "secret" },
      body: "{}",
    }),
  ).rejects.toThrow("https://attacker.test");
  expect(seen).toEqual(["http://server.test/api"]);
});

test("same-origin redirects are followed, and a 303 turns a POST into a GET", async () => {
  const calls: Array<{ url: string; method?: string; body?: unknown }> = [];
  const fetchImpl = async (input: string, init?: RequestInit) => {
    calls.push({ url: input, method: init?.method, body: init?.body });
    return calls.length === 1 ? redirect(303, "/next") : new Response("done");
  };
  const response = await withoutCrossOriginRedirects(fetchImpl)("http://server.test/api", {
    method: "POST",
    body: "{}",
  });
  expect(await response.text()).toBe("done");
  expect(calls).toEqual([
    { url: "http://server.test/api", method: "POST", body: "{}" },
    { url: "http://server.test/next", method: "GET", body: undefined },
  ]);
});

test("a redirect loop stops", async () => {
  const fetchImpl = async () => redirect(302, "/again");
  await expect(withoutCrossOriginRedirects(fetchImpl)("http://server.test/")).rejects.toThrow(
    "too many times",
  );
});

test("lowercase post on 302 drops body and content-type/content-length headers", async () => {
  const calls: Array<{ method?: string; body?: unknown; hasContentType: boolean }> = [];
  const fetchImpl = async (_url: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    calls.push({
      method: init?.method,
      body: init?.body,
      hasContentType: headers.has("content-type"),
    });
    if (calls.length === 1) return redirect(302, "/next");
    return new Response("ok");
  };
  const response = await withoutCrossOriginRedirects(fetchImpl)("http://server.test/api", {
    method: "post",
    headers: { "Content-Type": "application/json", "X-Test": "1" },
    body: "{}",
  });
  expect(await response.text()).toBe("ok");
  expect(calls).toEqual([
    { method: "POST", body: "{}", hasContentType: true },
    { method: "GET", body: undefined, hasContentType: false },
  ]);
});
