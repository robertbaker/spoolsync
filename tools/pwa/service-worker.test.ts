import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { runInNewContext } from "node:vm";

import { cacheVersion, renderServiceWorker } from "./service-worker";

const template = readFileSync(path.join(import.meta.dir, "../../apps/web/public/sw.js"), "utf8");
const bytes = (text: string) => new TextEncoder().encode(text);

test("the version changes with any file's name or content, not with order", () => {
  const a = { url: "/a", content: bytes("one") };
  const b = { url: "/b", content: bytes("two") };
  const version = cacheVersion([a, b]);
  expect(version).toMatch(/^[0-9a-f]{12}$/);
  expect(cacheVersion([b, a])).toBe(version);
  expect(cacheVersion([a, { ...b, content: bytes("three") }])).not.toBe(version);
  expect(cacheVersion([a, { ...b, url: "/c" }])).not.toBe(version);
});

test("rendering fills the placeholders and rejects a broken template or version", () => {
  const output = renderServiceWorker(template, "0123456789ab", ["./", "assets/app.js"]);
  expect(output).toContain('const VERSION = "0123456789ab"');
  expect(output).toContain('"assets/app.js"');
  expect(output).not.toContain("__VERSION__");
  expect(() => renderServiceWorker("nothing here", "0123456789ab", [])).toThrow();
  expect(() => renderServiceWorker(template, "bad version", [])).toThrow();
});

async function serveWithWorker(pathname: string, response: Response, saved?: Response) {
  const origin = "https://app.example.test";
  const listeners = new Map<string, (event: unknown) => void>();
  const cache = {
    match: async () => saved,
    put: async () => {
      throw new DOMException("The cache is full", "QuotaExceededError");
    },
  };
  runInNewContext(template, {
    self: {
      registration: { scope: `${origin}/` },
      location: { origin, pathname: "/sw.js" },
      addEventListener: (event: string, listener: (event: unknown) => void) =>
        listeners.set(event, listener),
    },
    caches: { open: async () => cache },
    fetch: async () => response,
    URL,
    Response,
    setTimeout: () => undefined,
  });
  const result = Promise.withResolvers<Response>();
  listeners.get("fetch")!({
    request: {
      method: "GET",
      url: `${origin}${pathname}`,
      headers: new Headers(),
      mode: pathname === "/" ? "navigate" : "same-origin",
    },
    respondWith: result.resolve,
  });
  return result.promise;
}

test("an available cached shell covers a server error", async () => {
  const response = await serveWithWorker(
    "/",
    new Response("Unavailable", { status: 503 }),
    new Response("saved shell"),
  );
  expect(await response.text()).toBe("saved shell");
});

test("an asset is served even when the cache is full", async () => {
  const response = await serveWithWorker("/assets/chunk.js", new Response("new module"));
  expect(await response.text()).toBe("new module");
});
