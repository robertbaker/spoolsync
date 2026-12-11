import { SOURCE_LABELS, type CommonSpool, type SourceId } from "@spoolsync/core/core/model";
import { matchesSpoolSearch, spoolIssues, type HealthIssue } from "@spoolsync/core/workflow";

import type { SortKey } from "~/lib/preferences";
import {
  groupSpools,
  matchesRange,
  type SpoolGroupSection,
  type ViewSettings,
} from "~/lib/saved-views";
import type { TableColumn } from "~/lib/table-columns";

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

/** Column headings, and the sort key of each sortable column. */
export const COLUMN_LABELS: Record<TableColumn, string> = {
  source: "Source",
  id: "ID",
  vendor: "Brand",
  material: "Material",
  name: "Name",
  color: "Color",
  remaining: "Remaining",
  location: "Location",
  linked: "Linked to",
};

export const COLUMN_SORT: Partial<Record<TableColumn, SortKey>> = {
  source: "source",
  vendor: "vendor",
  material: "material",
  name: "name",
  remaining: "remaining",
  location: "location",
};

/** The other services a spool is already linked to, in display order. */
const LINKS: ReadonlyArray<{
  source: SourceId;
  label: string;
  id: (ids: CommonSpool["crossIds"]) => string | undefined;
}> = [
  {
    source: "spoolman",
    label: "Spoolman",
    id: (ids) => (ids.spoolmanId !== undefined ? `#${ids.spoolmanId}` : undefined),
  },
  {
    source: "spoolstock",
    label: "Spoolstock",
    id: (ids) => ids.spoolstockShortId,
  },
  {
    source: "spoolio",
    label: "Spoolio",
    id: (ids) => ids.spoolioId?.slice(0, 8),
  },
  {
    source: "tigertag",
    label: "TigerTag",
    id: (ids) => ids.tigertagUid?.slice(0, 14),
  },
  {
    source: "threeDfp",
    label: "3DFP",
    id: (ids) => ids.threeDfpId?.slice(0, 8),
  },
  {
    source: "bambuddy",
    label: "Bambuddy",
    id: (ids) => (ids.bambuddyId !== undefined ? `#${ids.bambuddyId}` : undefined),
  },
  {
    source: "filameter",
    label: "FilaMeter",
    id: (ids) => ids.filameterId?.slice(0, 8),
  },
  {
    source: "filadex",
    label: "Filadex",
    id: (ids) => ids.filadexId?.slice(0, 8),
  },
  {
    source: "filamentdb",
    label: "FilamentDB",
    id: (ids) => ids.filamentdbSerial?.slice(0, 8),
  },
  {
    source: "filamentDbApp",
    label: "Filament DB",
    id: (ids) => ids.filamentDbAppId?.slice(0, 8),
  },
  {
    source: "spoolmaster",
    label: "SpoolMaster",
    id: (ids) => ids.spoolmasterId,
  },
  {
    source: "spoolhoarder",
    label: "Spool Hoarder",
    id: (ids) => ids.spoolhoarderId?.slice(0, 8),
  },
  {
    source: "spoolapp",
    label: "Spool",
    id: (ids) => ids.spoolappId?.slice(0, 8),
  },
  {
    source: "spoolkeep",
    label: "SpoolKeep",
    id: (ids) => ids.spoolkeepId?.slice(0, 8),
  },
];

/** `Spoolman #4, TigerTag 0A1B…`, or an em dash when the spool is linked to nothing else. */
export function linkedSummary(spool: CommonSpool): string {
  const parts: string[] = [];
  for (const link of LINKS) {
    if (link.source === spool.source) continue;
    const id = link.id(spool.crossIds);
    if (id) parts.push(`${link.label} ${id}`);
  }
  return parts.join(", ") || "—";
}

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

/** `#1769aa` swatch background, or a conic gradient for multi-color spools. */
export function swatchBackground(colors: readonly string[]): string | undefined {
  const palette = colors.slice(0, 4).filter(Boolean);
  if (!palette.length) return undefined;
  if (palette.length === 1) return `#${palette[0]}`;
  const step = 360 / palette.length;
  const stops = palette.map((hex, index) => `#${hex} ${index * step}deg ${(index + 1) * step}deg`);
  return `conic-gradient(${stops.join(", ")})`;
}
