import { pairKey, type MatchDecisions } from "../core/match";
import { SOURCE_LABELS, type CommonSpool, type LoadResult } from "../core/model";
import { isRunningLow, type LowStockRule } from "../core/stock";
import { findDuplicateSpools } from "../workflow/health/duplicates";
import {
  checkInventoryHealth,
  HEALTH_ISSUES,
  HEALTH_LABELS,
  type HealthIssue,
} from "../workflow/health/health";
import { remainingBy, remainingByMaterial } from "../workflow/insights/breakdown";
import { reorderItems } from "../workflow/insights/reorder";
import { summarizeInventory } from "../workflow/insights/summary";
import type { Shelf } from "../workflow/organize/shelves";
import { spoolKey } from "../workflow/spool-key";

/**
 * Read-only inventory answers for the assistant. Each takes parsed, trusted values and returns the
 * JSON the model sees; the app only reads the tool arguments and the stored settings.
 */

export const NO_DECISIONS: MatchDecisions = { confirmed: [], rejected: [] };

/** A model-supplied count, kept between 1 and `max`, or `fallback` when it is not a usable number. */
export function clampLimit(raw: unknown, fallback: number, max: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Math.min(Math.trunc(num), max);
}

const lowered = (value: unknown): string =>
  typeof value === "string" ? value.trim().toLowerCase() : "";

export interface SpoolListFilters {
  query?: unknown;
  source?: unknown;
  material?: unknown;
  brand?: unknown;
  lowStockOnly?: unknown;
  limit?: unknown;
}

export function listSpoolsAnswer(
  inventories: readonly LoadResult[],
  filters: SpoolListFilters,
  lowStock: LowStockRule,
) {
  const query = lowered(filters.query);
  const source = lowered(filters.source);
  const material = lowered(filters.material);
  const brand = lowered(filters.brand);
  const lowOnly = filters.lowStockOnly === true;
  const limit = clampLimit(filters.limit, 30, 100);

  const matched = inventories
    .flatMap((inv) => inv.spools.map((spool) => ({ source: inv.source, spool })))
    .filter(({ source: spoolSource, spool }) => {
      if (source && spoolSource.toLowerCase() !== source) return false;
      if (material && (spool.material ?? "").toLowerCase() !== material) return false;
      if (brand && (spool.vendor ?? "").toLowerCase() !== brand) return false;
      if (lowOnly && !isRunningLow(spool, lowStock)) return false;
      if (!query) return true;
      const haystack = [
        spool.sourceId,
        spool.vendor,
        spool.material,
        spool.name,
        ...spool.colors,
        spool.location,
        spool.comment,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });

  return {
    totalMatched: matched.length,
    returned: Math.min(matched.length, limit),
    spools: matched.slice(0, limit).map(({ source: spoolSource, spool }) => ({
      key: `${spoolSource}:${spool.sourceId}`,
      source: spoolSource,
      brand: spool.vendor,
      material: spool.material,
      name: spool.name,
      colors: spool.colors,
      remainingG: spool.remainingWeight,
      initialG: spool.initialWeight,
      location: spool.location,
    })),
  };
}

export function inventoryStatsAnswer(
  inventories: readonly LoadResult[],
  groupBy: unknown,
  decisions: MatchDecisions,
  lowStock: LowStockRule,
) {
  const summaries = inventories.map((inv) => summarizeInventory(inv, lowStock));
  const group =
    groupBy === "brand" || groupBy === "source" || groupBy === "location" || groupBy === "material"
      ? groupBy
      : "material";

  let breakdown: Array<{ name: string; spools: number; remainingG: number }>;
  let totalRemainingG: number;
  if (group === "source") {
    breakdown = summaries.map((s) => ({
      name: SOURCE_LABELS[s.source] ?? s.source,
      spools: s.spools,
      remainingG: s.remainingGrams,
    }));
    totalRemainingG = summaries.reduce((sum, s) => sum + s.remainingGrams, 0);
  } else {
    const field = group === "brand" ? "vendor" : group;
    const result =
      field === "material"
        ? remainingByMaterial(inventories, decisions, 20)
        : remainingBy(field, inventories, decisions, 20);
    breakdown = result.rows.map((row) => ({
      name: row.material,
      spools: row.spools,
      remainingG: row.grams,
    }));
    totalRemainingG = result.totalGrams;
  }

  return {
    totalSpools: summaries.reduce((sum, s) => sum + s.spools, 0),
    totalRemainingG,
    groupBy: group,
    breakdown,
  };
}

export function healthReportAnswer(
  inventories: readonly LoadResult[],
  filters: { issue?: unknown; limit?: unknown },
) {
  const report = checkInventoryHealth(inventories);
  const issueFilter = HEALTH_ISSUES.find((issue) => issue === filters.issue);
  const limit = clampLimit(filters.limit, 25, 100);
  const byKey = new Map<string, CommonSpool>();
  for (const inv of inventories) {
    for (const spool of inv.spools) byKey.set(`${inv.source}:${spool.sourceId}`, spool);
  }
  const findings: Array<{
    spoolKey: string;
    issues: string[];
    brand: string | null;
    material: string | null;
    name: string | null;
  }> = [];
  for (const [key, issues] of report.byKey) {
    if (issueFilter && !issues.includes(issueFilter)) continue;
    const spool = byKey.get(key);
    findings.push({
      spoolKey: key,
      issues: issues.map((issue) => HEALTH_LABELS[issue] ?? issue),
      brand: spool?.vendor ?? null,
      material: spool?.material ?? null,
      name: spool?.name ?? null,
    });
    if (findings.length >= limit) break;
  }
  return {
    spoolsChecked: report.spools,
    affectedSpools: report.affected,
    issueCounts: Object.entries(report.counts)
      .filter(([, count]) => count > 0)
      .map(([issue, count]) => ({
        issue,
        label: HEALTH_LABELS[issue as HealthIssue] ?? issue,
        count,
      })),
    findings,
  };
}

export function reorderListAnswer(
  inventories: readonly LoadResult[],
  limitArgument: unknown,
  decisions: MatchDecisions,
  lowStock: LowStockRule,
  lowStockPercent: number,
) {
  const limit = clampLimit(limitArgument, 30, 100);
  const items = reorderItems(inventories, decisions, lowStock);
  return {
    lowStockPercent,
    totalItems: items.length,
    items: items.slice(0, limit).map(({ spool, fraction }) => ({
      spoolKey: `${spool.source}:${spool.sourceId}`,
      brand: spool.vendor,
      material: spool.material,
      name: spool.name,
      remainingG: spool.remainingWeight,
      initialG: spool.initialWeight,
      percentLeft: fraction === null ? null : Math.round(fraction * 100),
    })),
  };
}

export function duplicatesAnswer(
  inventories: readonly LoadResult[],
  limitArgument: unknown,
  decisions: MatchDecisions,
) {
  const limit = clampLimit(limitArgument, 20, 50);
  const rejected = new Set(decisions.rejected);
  const groups = findDuplicateSpools(inventories, {
    isDifferent: (a, b) => rejected.has(pairKey(spoolKey(a), spoolKey(b))),
  });
  return {
    totalGroups: groups.length,
    groups: groups.slice(0, limit).map((group) => ({
      id: group.id,
      source: group.source,
      reasons: group.reasons,
      spools: group.spools.map((spool) => ({
        spoolKey: `${spool.source}:${spool.sourceId}`,
        brand: spool.vendor,
        material: spool.material,
        name: spool.name,
        remainingG: spool.remainingWeight,
      })),
    })),
  };
}

export function openShelfSlots(shelves: readonly Shelf[], limit: number) {
  const open: Array<{
    location: string;
    unit: string;
    tier: string;
    slot: number;
    tierMaterials: string[];
  }> = [];
  for (const shelf of shelves) {
    for (const tier of shelf.tiers) {
      const tierMaterials = [
        ...new Set(
          tier.slots
            .flatMap((slot) => slot.cards.map((card) => card.spool.material?.trim() ?? ""))
            .filter(Boolean),
        ),
      ];
      if (tier.capacity > 0) {
        const used = tier.slots[0]?.cards.length ?? 0;
        if (used < tier.capacity) {
          open.push({
            location: tier.slots[0]?.location || shelf.unit,
            unit: shelf.unit,
            tier: tier.tier,
            slot: 0,
            tierMaterials,
          });
        }
        if (open.length >= limit) return open;
        continue;
      }
      for (const slot of tier.slots) {
        if (slot.slot <= 0 || slot.locked || slot.cards.length > 0) continue;
        open.push({
          location: slot.location,
          unit: shelf.unit,
          tier: tier.tier,
          slot: slot.slot,
          tierMaterials,
        });
        if (open.length >= limit) return open;
      }
    }
  }
  return open;
}
