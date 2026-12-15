import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { cacheVersion, renderServiceWorker } from "../../../../../tools/pwa/service-worker";

/** Files that never go into the offline copy: the worker itself, host config, and source maps. */
const EXCLUDED = new Set(["sw.js", "_headers", "_redirects", "index.html"]);

/**
 * The app shell to save when the service worker installs, as addresses relative to the worker's
 * scope so the same list works on any host or path. `./` stands for `index.html`, the only page:
 * routes live in the hash. Every hashed build file is listed, including lazily loaded chunks, so
 * any screen opens offline after the first visit.
 */
export function appPrecacheUrls(files: readonly string[]): string[] {
  const urls = new Set<string>();
  for (const file of files.map((name) => name.replaceAll("\\", "/"))) {
    if (file === "index.html") urls.add("./");
    if (EXCLUDED.has(file) || file.endsWith(".map") || file.startsWith(".")) continue;
    if (file.includes("/.")) continue;
    if (
      file.startsWith("assets/") ||
      file.startsWith("icons/") ||
      /^[^/]+\.(svg|png|ico|webmanifest)$/.test(file)
    )
      urls.add(file);
  }
  return [...urls].toSorted();
}

/** The file a precache address was read from, for the version hash. */
export const precacheSource = (url: string) => (url === "./" ? "index.html" : url);

async function listFiles(directory: string, prefix = ""): Promise<string[]> {
  const entries = await readdir(path.join(directory, prefix), { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) =>
      entry.isDirectory()
        ? listFiles(directory, `${prefix}${entry.name}/`)
        : Promise.resolve([`${prefix}${entry.name}`]),
    ),
  );
  return nested.flat();
}

/**
 * Writes `sw.js` into the build output from the `public/sw.js` template once every other file
 * exists, so it can list and hash them. A new deploy changes the version, which is how browsers
 * notice the update and offer "Reload to update".
 */
export async function writeAppServiceWorker(outDir: string, template: string): Promise<string[]> {
  const files = await listFiles(outDir);
  const urls = appPrecacheUrls(files);
  const entries = await Promise.all(
    urls.map(async (url) => ({
      url,
      content: await readFile(path.join(outDir, precacheSource(url))),
    })),
  );
  await writeFile(
    path.join(outDir, "sw.js"),
    renderServiceWorker(template, cacheVersion(entries), urls),
  );
  return urls;
}
