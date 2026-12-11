import { proposeCleanup, type CleanupRuleId } from "@spoolsync/core/core/cleanup";
import {
  allSpools,
  SOURCE_IDS,
  type CommonSpool,
  type LoadResult,
  type SourceId,
} from "@spoolsync/core/core/model";
import {
  computeHealthScore,
  countCleanupSpools,
  HEALTH_ISSUES,
  HEALTH_LABELS,
  spoolKey,
  type HealthFactorId,
  type HealthScore,
  type VisitSummary,
  type WeightChange,
} from "@spoolsync/core/workflow";

import type { InventorySnapshot } from "~/lib/browser/storage";
import { en, type MessageKey } from "~/lib/i18n/en";
import { LoadInsights, type InsightFilter } from "~/scripts/load/insights";

export type { InsightFilter };

/** What the panels read from the browser, injected so tests can supply their own. */
export interface InsightsPanelStorage {
  readWatchlist(): string[];
  /** Pairs (`pairKey` form) the person said are different spools; duplicates never include them. */
  readDifferentPairs(): ReadonlySet<string>;
}

const noSnapshots = {
  readSnapshot: (): InventorySnapshot | null => null,
  saveSnapshot: () => false,
  toggleWatched: () => [],
};

/**
 * Duplicates, health checks, missing prices, and the watchlist for what is loaded, computed by the
 * same `LoadInsights` model the Load page used. The insights screen never compares snapshots here;
 * that is `reconcileHistory`'s job.
 */
export function buildInsights(
  inventories: readonly LoadResult[],
  storage: InsightsPanelStorage,
): LoadInsights {
  const results = new Map<SourceId, LoadResult>(
    inventories.map((inventory) => [inventory.source, inventory] as const),
  );
  const insights = new LoadInsights(results, {
    ...noSnapshots,
    readWatchlist: storage.readWatchlist,
    readDifferentPairs: storage.readDifferentPairs,
  });
  insights.refresh();
  return insights;
}

/** Spools with at least one applicable cleanup suggestion under the enabled rules. */
export function cleanupSpoolCount(
  inventories: readonly LoadResult[],
  enabled: readonly CleanupRuleId[],
  today: string,
): number {
  const spools = allSpools(inventories);
  if (!spools.length) return 0;
  return countCleanupSpools(proposeCleanup(spools, { enabled, today }).proposals);
}

/** The data health score, from the same counts the Load page's dashboard used. */
export function healthScore(insights: LoadInsights, cleanupSpools: number): HealthScore {
  return computeHealthScore({
    spools: insights.spoolCount,
    counts: insights.health.counts,
    missingPrice: insights.missingPrice.size,
    duplicateSpools: insights.duplicateSpoolKeys.size,
    cleanupSpools,
  });
}

export const factorLabel = (id: HealthFactorId): string =>
  en[`health.factor.${id}` as MessageKey] ?? id;

export const gradeLabel = (grade: NonNullable<HealthScore["grade"]>): string =>
  en[`health.grade.${grade}` as MessageKey] ?? grade;

/**
 * Where a factor's spools can be seen. Health checks open the Inventory screen, which filters by
 * `?issue=`; the rest are listed on this screen, and cleanup suggestions live on the Health
 * screen.
 */
export function factorTarget(id: HealthFactorId): { href: string } | { filter: InsightFilter } {
  if ((HEALTH_ISSUES as readonly string[]).includes(id))
    return { href: `#/inventory?issue=${encodeURIComponent(id)}` };
  if (id === "cleanup") return { href: "#/tools" };
  return { filter: id === "duplicates" ? "duplicates" : "missing-price" };
}

export interface FilterChip {
  id: InsightFilter;
  label: string;
  count: number;
  /** Set when another screen shows these spools; otherwise they are listed inline. */
  href?: string;
}

/** The narrowing chips, each with its count; chips with nothing to show are left out. */
export function filterChips(insights: LoadInsights): FilterChip[] {
  const chips: FilterChip[] = [
    {
      id: "duplicates",
      label: "Possible duplicates",
      count: insights.countFor("duplicates"),
    },
    { id: "watched", label: "Watched", count: insights.countFor("watched") },
    {
      id: "missing-price",
      label: "No price",
      count: insights.countFor("missing-price"),
    },
    ...HEALTH_ISSUES.map((issue) => ({
      id: issue,
      label: HEALTH_LABELS[issue],
      count: insights.countFor(issue),
      href: `#/inventory?issue=${encodeURIComponent(issue)}`,
    })),
  ];
  return chips.filter((chip) => chip.count > 0);
}

/** The loaded spools that pass a filter, in service order then load order. */
export function spoolsFor(
  insights: LoadInsights,
  inventories: readonly LoadResult[],
  filter: InsightFilter,
): CommonSpool[] {
  const bySource = new Map(inventories.map((inventory) => [inventory.source, inventory] as const));
  const previous = insights.activeFilter;
  insights.setFilter(filter);
  try {
    return SOURCE_IDS.flatMap((source) =>
      (bySource.get(source)?.spools ?? []).filter((spool) => insights.matches(spool)),
    );
  } finally {
    insights.setFilter(previous);
  }
}

export const spoolLabel = (spool: CommonSpool): string =>
  [spool.vendor, spool.material, spool.name].filter(Boolean).join(" ") || `Spool ${spool.sourceId}`;

export interface WatchedRow {
  key: string;
  spool: CommonSpool;
  /** The weight drop recorded when this spool's file was last compared, if any. */
  drop: WeightChange | null;
}

/**
 * Pinned spools that are loaded, in pin order, with any drop from the latest file comparison, plus
 * how many pinned spools are not loaded right now.
 */
export function watchlistRows(
  insights: LoadInsights,
  inventories: readonly LoadResult[],
  visits: readonly VisitSummary[],
): { rows: WatchedRow[]; absent: number } {
  const all = new Map<string, CommonSpool>(
    allSpools(inventories).map((spool) => [spoolKey(spool), spool] as const),
  );
  const drops = new Map<string, WeightChange>(
    visits.flatMap((visit) =>
      visit.drops.map((drop) => [`${visit.source}:${drop.id}`, drop] as const),
    ),
  );
  const keys = insights.loadedWatchedKeys();
  return {
    rows: keys.map((key) => ({
      key,
      spool: all.get(key)!,
      drop: drops.get(key) ?? null,
    })),
    absent: insights.watched.size - keys.length,
  };
}
