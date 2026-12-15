import { createHash } from "node:crypto";

/** A short version that changes whenever any precached file's name or content changes. */
export function cacheVersion(entries: ReadonlyArray<{ url: string; content: Uint8Array }>): string {
  const hash = createHash("sha256");
  for (const { url, content } of [...entries].sort((a, b) => a.url.localeCompare(b.url))) {
    hash.update(url).update("\0").update(content).update("\0");
  }
  return hash.digest("hex").slice(0, 12);
}

/** Fills the template's version and precache list. */
export function renderServiceWorker(
  template: string,
  version: string,
  precache: readonly string[],
): string {
  if (!/^[0-9a-f]{12}$/.test(version)) throw new Error(`Unexpected cache version: ${version}`);
  if (!template.includes("__VERSION__") || !template.includes("/* __PRECACHE__ */ []"))
    throw new Error("The service worker template is missing its placeholders.");
  return template
    .replace("__VERSION__", version)
    .replace("/* __PRECACHE__ */ []", JSON.stringify(precache, null, 2));
}
