import { SOURCE_LABELS, type CommonSpool, type SourceId } from "../../core/model";
import { isRunningLow, type LowStockThreshold } from "../../core/stock";
import type { UniqueSpool } from "./breakdown";
import {
  NO_BRAND,
  NO_MATERIAL,
  type InventoryReport,
  type LowRow,
  type ReportOptions,
  type ReportRow,
} from "./inventory-report-types";

const clean = (value: string | null | undefined): string =>
  (value ?? "").replace(/\s+/g, " ").trim();
const round1 = (value: number): number => Math.round(value * 10) / 10;

function title(spool: CommonSpool): string {
  return [clean(spool.material), clean(spool.name)].filter(Boolean).join(" ") || spool.sourceId;
}

function addTo(rows: Map<string, ReportRow>, label: string, spool: CommonSpool): void {
  const id = label.toLowerCase();
  const row = rows.get(id) ?? { label, spools: 0, remainingGrams: 0, fullGrams: 0, spend: null };
  row.spools += 1;
  if (spool.remainingWeight !== null && Number.isFinite(spool.remainingWeight)) {
    row.remainingGrams += Math.max(0, spool.remainingWeight);
  }
  if (
    spool.initialWeight !== null &&
    Number.isFinite(spool.initialWeight) &&
    spool.initialWeight > 0
  ) {
    row.fullGrams += spool.initialWeight;
  }
  if (spool.price !== null && Number.isFinite(spool.price) && spool.price >= 0) {
    row.spend = (row.spend ?? 0) + spool.price;
  }
  rows.set(id, row);
}

/** Largest first, ties by name, so the same inventory always produces the same report. */
function ranked(rows: Map<string, ReportRow>): ReportRow[] {
  return [...rows.values()]
    .map((row) => ({
      ...row,
      remainingGrams: Math.round(row.remainingGrams),
      fullGrams: Math.round(row.fullGrams),
      spend: row.spend === null ? null : Math.round(row.spend * 100) / 100,
    }))
    .sort((a, b) => b.remainingGrams - a.remainingGrams || a.label.localeCompare(b.label));
}

export function buildInventoryReport(
  unique: readonly UniqueSpool[],
  rule: LowStockThreshold,
  now: Date = new Date(),
  options: ReportOptions = {},
): InventoryReport {
  const includesArchived = options.includeArchived === true;
  const services = new Set<SourceId>();
  const materials = new Map<string, ReportRow>();
  const brands = new Map<string, ReportRow>();
  const low: Array<LowRow & { sort: number }> = [];
  let archived = 0;
  let spools = 0;
  let remaining = 0;
  let full = 0;
  let unknown = 0;
  let measuredRemaining = 0;
  let measuredFull = 0;
  let spend = 0;
  let priced = 0;
  let valueRemaining = 0;
  let valued = 0;

  for (const { spool, members } of unique) {
    for (const member of members) services.add(member.source);
    if (spool.archived) {
      archived += 1;
      if (!includesArchived) continue;
    }
    spools += 1;
    addTo(materials, clean(spool.material) || NO_MATERIAL, spool);
    addTo(brands, clean(spool.vendor) || NO_BRAND, spool);
    const rem =
      spool.remainingWeight !== null && Number.isFinite(spool.remainingWeight)
        ? Math.max(0, spool.remainingWeight)
        : null;
    const initial =
      spool.initialWeight !== null &&
      Number.isFinite(spool.initialWeight) &&
      spool.initialWeight > 0
        ? spool.initialWeight
        : null;
    if (rem === null) unknown += 1;
    else remaining += rem;
    if (initial !== null) full += initial;
    if (rem !== null && initial !== null) {
      measuredRemaining += Math.min(rem, initial);
      measuredFull += initial;
    }
    if (spool.price !== null && Number.isFinite(spool.price) && spool.price >= 0) {
      spend += spool.price;
      priced += 1;
      if (rem !== null && initial !== null) {
        valueRemaining += spool.price * Math.min(1, rem / initial);
        valued += 1;
      }
    }
    const lowSpool = isRunningLow(spool, rule)
      ? spool
      : members.find((member) => isRunningLow(member, rule));
    if (!spool.archived && lowSpool) {
      const remaining = Math.max(0, lowSpool.remainingWeight!);
      const fullWeight = lowSpool.initialWeight;
      const percent =
        fullWeight !== null && Number.isFinite(fullWeight) && fullWeight > 0
          ? round1((remaining / fullWeight) * 100)
          : null;
      low.push({
        label: title(lowSpool),
        brand: clean(lowSpool.vendor) || NO_BRAND,
        service: SOURCE_LABELS[lowSpool.source],
        remainingGrams: Math.round(remaining),
        percent,
        location: clean(lowSpool.location) || null,
        sort: percent ?? 101,
      });
    }
  }
  low.sort(
    (a, b) => a.sort - b.sort || a.brand.localeCompare(b.brand) || a.label.localeCompare(b.label),
  );

  return {
    generatedAt: now.toISOString(),
    services: [...services].map((source) => SOURCE_LABELS[source]).sort(),
    spools,
    archived,
    includesArchived,
    remainingGrams: Math.round(remaining),
    fullGrams: Math.round(full),
    unknownWeights: unknown,
    percentLeft: measuredFull > 0 ? round1((measuredRemaining / measuredFull) * 100) : null,
    spend: priced ? Math.round(spend * 100) / 100 : null,
    pricedSpools: priced,
    valueRemaining: valued ? Math.round(valueRemaining * 100) / 100 : null,
    byMaterial: ranked(materials),
    byBrand: ranked(brands),
    low: low.map(({ sort: _sort, ...row }) => row),
  };
}
