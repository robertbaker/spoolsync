import { SOURCE_LABELS, type CommonSpool, type SourceId } from "@spoolsync/core/core/model";
import {
  linkedSummary,
  matchesSpoolSearch,
  spoolIssues,
  type HealthIssue,
} from "@spoolsync/core/workflow";

import type { SortKey } from "~/lib/preferences";
import {
  groupSpools,
  matchesRange,
  type SpoolGroupSection,
  type ViewSettings,
} from "~/lib/saved-views";
import type { TableColumn } from "~/lib/table-columns";

import { tr } from "./i18n";

/**
 * Pure table rules for the app's Inventory screen: sort cycling, filtering, grouping and the
 * "linked to" summary. They mirror the Astro Load table (`src/scripts/load/inventory-table.ts` and
 * `inventory-row.ts`), whose modules also wire page DOM, so the app cannot import them directly.
 */

export type TableSort = { key: SortKey; direction: "asc" | "desc" } | null;

const NUMERIC_COLLATOR = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

/** Clicking a column sorts it ascending, then descending, then returns to the loaded order. */
export function nextSort(current: TableSort, key: SortKey): TableSort {
  if (current?.key !== key) return { key, direction: "asc" };
  return current.direction === "asc" ? { key, direction: "desc" } : null;
}

/** A sorted copy; empty values always sort last, whichever direction is chosen. */
export function sortSpools(spools: readonly CommonSpool[], sort: TableSort): CommonSpool[] {
  if (!sort) return [...spools];
  const value = (spool: CommonSpool): string | number | null => {
    switch (sort.key) {
      case "source":
        return SOURCE_LABELS[spool.source];
      case "remaining":
        return spool.remainingWeight;
      default:
        return spool[sort.key];
    }
  };
  const direction = sort.direction === "asc" ? 1 : -1;
  return spools.toSorted((a, b) => {
    const left = value(a);
    const right = value(b);
    if (left === null || left === "") return right === null || right === "" ? 0 : 1;
    if (right === null || right === "") return -1;
    const order =
      typeof left === "number" && typeof right === "number"
        ? left - right
        : NUMERIC_COLLATOR.compare(String(left), String(right));
    return order * direction;
  });
}

/** A column's heading in the current language. */
export const columnLabel = (column: TableColumn): string => tr(`col.${column}`);

export const COLUMN_SORT: Partial<Record<TableColumn, SortKey>> = {
  source: "source",
  vendor: "vendor",
  material: "material",
  name: "name",
  remaining: "remaining",
  location: "location",
};

/** `Spoolman #4, TigerTag 0A1B…`, or an em dash when the spool is linked to nothing else. */
export { linkedSummary };

export interface InventoryFilters {
  /** Free text; matched case-insensitively. */
  search: string;
  source: SourceId | "";
  issue: HealthIssue | undefined;
  lowOnly: boolean;
  isLow: (spool: CommonSpool) => boolean;
  view: Pick<ViewSettings, "material" | "minGrams" | "maxGrams" | "group" | "sort">;
}

export interface InventoryView {
  /** Matching spools in table order (sorted, then grouped). */
  spools: CommonSpool[];
  sections: SpoolGroupSection[];
}

/** Filters, sorts and groups the loaded spools the way the table shows them. */
export function inventoryView(
  rows: readonly CommonSpool[],
  filters: InventoryFilters,
): InventoryView {
  const query = filters.search.trim().toLocaleLowerCase();
  const matching = rows.filter(
    (spool) =>
      (!filters.source || spool.source === filters.source) &&
      (!filters.issue || spoolIssues(spool).includes(filters.issue)) &&
      (!filters.lowOnly || filters.isLow(spool)) &&
      matchesRange(spool, filters.view) &&
      matchesSpoolSearch(spool, query),
  );
  const sections = groupSpools(sortSpools(matching, filters.view.sort), filters.view.group);
  return { spools: sections.flatMap((section) => section.spools), sections };
}

/** Diagonal stripes for Organize tiles, which show a neutral fill when a spool has no color. */
export function diagonalSwatch(colors: readonly string[]): string {
  if (colors.length > 1)
    return `linear-gradient(135deg, ${colors.map((hex) => `#${hex}`).join(", ")})`;
  return colors[0] ? `#${colors[0]}` : "var(--secondary)";
}

/** `#1769aa` swatch background, or a conic gradient for multi-color spools. */
export function swatchBackground(colors: readonly string[]): string | undefined {
  const palette = colors.slice(0, 4).filter(Boolean);
  if (!palette.length) return undefined;
  if (palette.length === 1) return `#${palette[0]}`;
  const step = 360 / palette.length;
  const stops = palette.map((hex, index) => `#${hex} ${index * step}deg ${(index + 1) * step}deg`);
  return `conic-gradient(${stops.join(", ")})`;
}
