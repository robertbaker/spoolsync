import { SOURCE_LABELS, type CommonSpool } from "@spoolsync/core/core/model";
import { spoolName } from "@spoolsync/core/core/spool-name";
import {
  lowStockNameKey,
  lowStockSpoolKey,
  type LowStockOverrides,
} from "@spoolsync/core/core/stock";

import { tr } from "../../i18n";

/**
 * Choices and labels for the Inventory screen's low-stock rules editor. The rules themselves (how a
 * spool, material or brand rule resolves) stay in core `stock.ts`; storage stays in `./low-stock`.
 */

/** Percentages offered for a custom rule. */
export const RULE_PERCENTAGES = [5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90] as const;

export type RuleScope = keyof LowStockOverrides;

/** What a rule applies to, in the current language. */
export const scopeLabel = (scope: RuleScope): string => tr(`app.rules.scope.${scope}`);

/** The listed choices plus the saved value when a backup or import holds another percentage. */
export function percentChoices(listed: readonly number[], saved: number | null): number[] {
  return saved === null || listed.includes(saved)
    ? [...listed]
    : [...listed, saved].toSorted((a, b) => a - b);
}

/** Distinct brand or material names by rule key, in the casing first seen, sorted by name. */
export function normalizedNames(
  spools: readonly CommonSpool[],
  field: "vendor" | "material",
): Array<[key: string, name: string]> {
  const names = new Map<string, string>();
  for (const spool of spools) {
    const display = spool[field]?.replace(/\s+/g, " ").trim();
    const key = lowStockNameKey(display);
    if (key && display && !names.has(key)) names.set(key, display);
  }
  return [...names].toSorted((a, b) => a[1].localeCompare(b[1]));
}

/** `Spoolman · Polymaker PLA Blue (12)` */
export function spoolRuleLabel(spool: CommonSpool): string {
  const description = spoolName(spool);
  return `${SOURCE_LABELS[spool.source]} · ${description || spool.sourceId} (${spool.sourceId})`;
}

/** What a rule's item select offers for a scope, as value and label pairs. */
export function scopeChoices(
  spools: readonly CommonSpool[],
  scope: RuleScope,
): Array<[value: string, label: string]> {
  if (scope === "brands") return normalizedNames(spools, "vendor");
  if (scope === "materials") return normalizedNames(spools, "material");
  // Labels are built once per spool, not on every comparison, which matters with thousands of spools.
  const labelled = spools.map((spool): [string, string] => [
    lowStockSpoolKey(spool),
    spoolRuleLabel(spool),
  ]);
  return labelled.toSorted((a, b) => a[1].localeCompare(b[1]));
}

/** A readable name for a saved rule key; falls back to the key when nothing loaded matches it. */
export function overrideLabel(
  scope: RuleScope,
  key: string,
  spools: readonly CommonSpool[],
): string {
  if (scope === "brands")
    return spools.find((spool) => lowStockNameKey(spool.vendor) === key)?.vendor?.trim() ?? key;
  if (scope === "materials")
    return spools.find((spool) => lowStockNameKey(spool.material) === key)?.material?.trim() ?? key;
  const spool = spools.find((item) => lowStockSpoolKey(item) === key);
  return spool ? spoolRuleLabel(spool) : key;
}

export interface RuleEntry {
  scope: RuleScope;
  key: string;
  label: string;
  percent: number;
}

/** Every saved rule with its label, ordered by scope and then name. */
export function ruleEntries(
  overrides: LowStockOverrides,
  spools: readonly CommonSpool[],
): RuleEntry[] {
  return (["brands", "materials", "spools"] as const satisfies readonly RuleScope[])
    .flatMap((scope) =>
      Object.entries(overrides[scope]).map(([key, percent]) => ({
        scope,
        key,
        label: overrideLabel(scope, key, spools),
        percent,
      })),
    )
    .toSorted((a, b) => `${a.scope}:${a.label}`.localeCompare(`${b.scope}:${b.label}`));
}

/** A copy of the overrides with one rule set, or removed when `percent` is null. */
export function withOverride(
  overrides: LowStockOverrides,
  scope: RuleScope,
  key: string,
  percent: number | null,
): LowStockOverrides {
  const next: LowStockOverrides = {
    brands: { ...overrides.brands },
    materials: { ...overrides.materials },
    spools: { ...overrides.spools },
  };
  if (percent === null) delete next[scope][key];
  else next[scope][key] = percent;
  return next;
}
