import type { LoadResult, SourceId } from "@spoolsync/core/core/model";
import {
  currentVisits,
  summarizeInventory,
  summarizeVisit,
  type StockPoint,
  type VisitSummary,
} from "@spoolsync/core/workflow";

import type { InventorySnapshot } from "~/lib/browser/storage";
import { LoadInsights } from "~/scripts/load/insights";

/** The browser storage the history needs, injected so tests can supply their own. */
export interface InsightsHistoryStorage {
  readSnapshot(source: SourceId): InventorySnapshot | null;
  saveSnapshot(source: SourceId, snapshot: InventorySnapshot): boolean;
  readVisits(): Partial<Record<SourceId, VisitSummary>>;
  writeVisits(visits: readonly VisitSummary[]): boolean;
  recordStockPoint(source: SourceId, point: StockPoint): void;
  /** Sample inventories are invented, so they never join the trend or the visit comparison. */
  isSample(inventory: LoadResult): boolean;
}

/** Where each loaded file stands in the "since your last visit" comparison. */
export type FileHistoryState = "compared" | "first" | "too-large" | "remembered";

export interface InsightsHistory {
  /** Comparisons that still describe what is loaded, in service order. */
  visits: VisitSummary[];
  /** Every non-sample file inventory, with whether it could be compared. */
  files: Array<{ source: SourceId; state: FileHistoryState }>;
}

/**
 * Brings the remembered history up to date with what is loaded: records a stock-trend point per
 * inventory (totals only), and compares each file that was not compared yet with the snapshot of
 * the previous file for the same service, remembering this one for next time. API fetches reflect
 * live state and are not "a reload of a file", so only files are compared. Safe to call repeatedly:
 * an inventory whose snapshot was already taken at its `loadedAt` is not compared again, and an
 * unchanged total is not recorded twice.
 */
export function reconcileHistory(
  inventories: readonly LoadResult[],
  storage: InsightsHistoryStorage,
): InsightsHistory {
  const real = inventories.filter((inventory) => !storage.isSample(inventory));
  for (const inventory of real) {
    storage.recordStockPoint(inventory.source, {
      at: inventory.loadedAt,
      totalGrams: summarizeInventory(inventory).remainingGrams,
      spoolCount: inventory.spools.length,
    });
  }

  const files = real.filter((inventory) => inventory.origin === "file");
  const insights = new LoadInsights(new Map(files.map((file) => [file.source, file] as const)), {
    readSnapshot: storage.readSnapshot,
    saveSnapshot: storage.saveSnapshot,
    readWatchlist: () => [],
    toggleWatched: () => [],
  });
  for (const file of files) {
    const previous = storage.readSnapshot(file.source);
    // Already compared, or the remembered file is newer than this one (nothing to compare forward).
    if (previous && Date.parse(previous.savedAt) >= Date.parse(file.loadedAt)) continue;
    insights.fileLoaded(file);
  }

  const fresh = [...insights.changes.values()].flatMap((entry) => summarizeVisit(entry) ?? []);
  const loadedAt = new Map(
    real.map((inventory) => [inventory.source, inventory.loadedAt] as const),
  );
  const stored = storage.readVisits();
  const visits = currentVisits(stored, fresh, loadedAt);
  // Rewrite only when something changed: a new comparison, or a stale one to forget.
  if (JSON.stringify(visits) !== JSON.stringify(Object.values(stored))) storage.writeVisits(visits);

  const compared = new Set(visits.map((visit) => visit.source));
  return {
    visits,
    files: files.map((file) => {
      if (compared.has(file.source)) return { source: file.source, state: "compared" };
      const entry = insights.changes.get(file.source);
      if (entry && !entry.remembered) return { source: file.source, state: "too-large" };
      return { source: file.source, state: entry ? "first" : "remembered" };
    }),
  };
}
