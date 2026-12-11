import type { CommonSpool, LoadResult, SourceId } from "@spoolsync/core/core/model";

/** Cleanup rows drawn at once; "Show more" draws the next batch. */
export const CLEANUP_PAGE = 60;

export const plural = (count: number, noun: string) =>
  `${count.toLocaleString("en")} ${noun}${count === 1 ? "" : "s"}`;

/** What a spool is called in a list: its vendor, material and name, or its id when it has none. */
export const spoolLabel = (spool: CommonSpool | undefined, key: string) =>
  spool
    ? [spool.vendor, spool.material, spool.name].filter(Boolean).join(" ") ||
      `Spool ${spool.sourceId}`
    : key;

/** Every loaded spool by its `source:sourceId` key. */
export function indexSpools(inventories: Iterable<LoadResult>): Map<string, CommonSpool> {
  const spools = new Map<string, CommonSpool>();
  for (const loaded of inventories)
    for (const spool of loaded.spools) spools.set(`${spool.source}:${spool.sourceId}`, spool);
  return spools;
}

/**
 * Refills the map the cleanup and reference controllers read (they hold it, not a copy) from the
 * inventories the screen was given. Returns whether anything changed, so an unchanged list does not
 * re-run the rules.
 */
export function syncResults(
  results: Map<SourceId, LoadResult>,
  inventories: readonly LoadResult[],
): boolean {
  const same =
    results.size === inventories.length &&
    inventories.every((inventory) => results.get(inventory.source) === inventory);
  if (same) return false;
  results.clear();
  for (const inventory of inventories) results.set(inventory.source, inventory);
  return true;
}
