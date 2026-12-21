import { pairKey, type MatchDecisions } from "../core/match";
import type { CommonSpool, LoadResult } from "../core/model";
import { isRunningLow, type LowStockThreshold } from "../core/stock";
import { findDuplicateSpools } from "../workflow/health/duplicates";
import {
  checkInventoryHealth,
  HEALTH_ISSUES,
  HEALTH_LABELS,
  type HealthIssue,
} from "../workflow/health/health";
import { remainingBy } from "../workflow/insights/breakdown";
import { reorderItems } from "../workflow/insights/reorder";
import type { OrganizeState } from "../workflow/organize/organize";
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
  return Math.min(Math.max(1, Math.trunc(num)), max);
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
  lowStock: LowStockThreshold,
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
) {
  const group =
    groupBy === "brand" || groupBy === "source" || groupBy === "location" || groupBy === "material"
      ? groupBy
      : "material";

  const field = group === "brand" ? "vendor" : group;
  const result = remainingBy(field, inventories, decisions, group === "source" ? Infinity : 20);

  return {
    totalSpools: result.rows.reduce((sum, row) => sum + row.spools, 0),
    totalRemainingG: result.totalGrams,
    groupBy: group,
    breakdown: result.rows.map((row) => ({
      name: row.material,
      spools: row.spools,
      remainingG: row.grams,
    })),
  };
}

export function healthReportAnswer(
  inventories: readonly LoadResult[],
  filters: { issue?: unknown; limit?: unknown },
) {
  const requested = typeof filters.issue === "string" ? filters.issue.trim() : "";
  if (requested && !HEALTH_ISSUES.some((issue) => issue === requested))
    return {
      error: `Unknown issue ${requested}. Use one of: ${HEALTH_ISSUES.join(", ")}.`,
      validIssues: [...HEALTH_ISSUES],
    };
  const report = checkInventoryHealth(inventories);
  const issueFilter = HEALTH_ISSUES.find((issue) => issue === requested);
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
  lowStock: LowStockThreshold,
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

/** Lists free destinations within the saved layout, including bins without a capacity limit. */
export function openShelfSlots(
  shelves: readonly Shelf[],
  storage: Pick<OrganizeState, "layout" | "unitTypes">,
  limit: number,
) {
  const open: Array<{
    location: string;
    unit: string;
    tier: string;
    slot: number;
    tierMaterials: string[];
  }> = [];
  for (const shelf of shelves) {
    if (!Object.hasOwn(storage.unitTypes, shelf.unit)) continue;
    const saved = storage.layout[shelf.unit];
    if (!saved) continue;
    for (const tier of shelf.tiers) {
      const count = saved[tier.tier];
      if (count === undefined) continue;
      const tierMaterials = [
        ...new Set(
          tier.slots
            .flatMap((slot) => slot.cards.map((card) => card.spool.material?.trim() ?? ""))
            .filter(Boolean),
        ),
      ];
      if (!tier.tier) {
        const used = tier.slots[0]?.cards.length ?? 0;
        if (!count || used < count) {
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
        if (slot.slot <= 0 || slot.slot > count || slot.locked || slot.cards.length > 0) continue;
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
