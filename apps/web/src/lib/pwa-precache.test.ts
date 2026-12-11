import { expect, test } from "bun:test";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { appPrecacheUrls, writeAppServiceWorker } from "./pwa-precache";

const template = await readFile(path.join(import.meta.dir, "../../public/sw.js"), "utf8");

test("the precache list holds the shell, build files, icons, and manifest only", () => {
  expect(
    appPrecacheUrls([
      "index.html",
      "sw.js",
      "_headers",
      "assets/index-abc.js",
      "assets/index-abc.js.map",
      "assets/index-def.css",
      "assets\\Lazy-123.js",
      "icons/icon-192.png",
      "logo-mark.svg",
      "manifest.webmanifest",
      ".vite/manifest.json",
    ]),
  ).toEqual([
    "./",
    "assets/Lazy-123.js",
    "assets/index-abc.js",
    "assets/index-def.css",
    "icons/icon-192.png",
    "logo-mark.svg",
    "manifest.webmanifest",
  ]);
});

test("the build writes a versioned worker that changes when a file changes", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "spoolsync-sw-"));
  try {
    await mkdir(path.join(directory, "assets"));
    await writeFile(path.join(directory, "index.html"), "<!doctype html>");
    await writeFile(path.join(directory, "assets/app-1.js"), "one");
    await writeFile(path.join(directory, "sw.js"), template);

    const urls = await writeAppServiceWorker(directory, template);
    expect(urls).toEqual(["./", "assets/app-1.js"]);
    const first = await readFile(path.join(directory, "sw.js"), "utf8");
    expect(first).not.toContain("__VERSION__");
    expect(first).toContain('"assets/app-1.js"');

    await writeFile(path.join(directory, "assets/app-1.js"), "two");
    await writeAppServiceWorker(directory, template);
    const second = await readFile(path.join(directory, "sw.js"), "utf8");
    expect(second).not.toBe(first);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
