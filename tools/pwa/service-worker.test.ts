import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";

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
