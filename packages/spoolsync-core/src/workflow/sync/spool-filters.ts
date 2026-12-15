import type { CommonSpool, SourceId } from "../../core/model";

export interface SpoolFilters {
  search: string;
  brand: string | null;
  material: string | null;
  source: SourceId | "";
}

export const emptySpoolFilters: Readonly<SpoolFilters> = {
  search: "",
  brand: null,
  material: null,
  source: "",
};

export function spoolFilterKey(value: string | null): string {
  return value?.trim().toLocaleLowerCase() ?? "";
}

export function matchesSpoolSearch(
  spool: Pick<CommonSpool, "name" | "vendor" | "material" | "location" | "sourceId">,
  query: string,
): boolean {
  return (
    !query ||
    [spool.name, spool.vendor, spool.material, spool.location, spool.sourceId]
      .filter(Boolean)
      .join(" ")
      .toLocaleLowerCase()
      .includes(query)
  );
}

export function hasSpoolFilters({ search, brand, material, source }: SpoolFilters): boolean {
  return Boolean(search.trim() || source || brand !== null || material !== null);
}

export function filterSpools(rows: readonly CommonSpool[], filters: SpoolFilters): CommonSpool[] {
  const query = spoolFilterKey(filters.search);
  return rows.filter(
    (spool) =>
      (!filters.source || spool.source === filters.source) &&
      (filters.brand === null || spoolFilterKey(spool.vendor) === filters.brand) &&
      (filters.material === null || spoolFilterKey(spool.material) === filters.material) &&
      matchesSpoolSearch(spool, query),
  );
}

export function spoolFilterOptions(rows: readonly CommonSpool[], field: "vendor" | "material") {
  const labels = new Map<string, string>();
  for (const spool of rows) {
    const key = spoolFilterKey(spool[field]);
    if (!labels.has(key)) labels.set(key, spool[field]?.trim() ?? "");
  }
  return [...labels].toSorted(([a], [b]) => Number(!a) - Number(!b) || a.localeCompare(b));
}
