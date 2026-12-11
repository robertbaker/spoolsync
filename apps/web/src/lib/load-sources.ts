import {
  SOURCE_IDS,
  type CommonSpool,
  type LoadResult,
  type SourceId,
} from "@spoolsync/core/core/model";

import { local, read, write } from "~/lib/browser/storage/access";
import type { Preferences } from "~/lib/preferences";
import type { ServiceView } from "~/lib/services";

/** Same key as the Astro Load page, so the order means the same thing in both. */
export const RECENT_SOURCES_KEY = "spoolsync:recent-sources";
/** How many recently used services move to the front of the Load lists. */
export const MAX_RECENT_SOURCES = 4;

/** Services loaded most recently from the Load screen, newest first. */
export function readRecentSources(): SourceId[] {
  try {
    const parsed: unknown = JSON.parse(read(local, RECENT_SOURCES_KEY) ?? "[]");
    return Array.isArray(parsed)
      ? [
          ...new Set(
            parsed.filter((value): value is SourceId => SOURCE_IDS.includes(value as SourceId)),
          ),
        ].slice(0, MAX_RECENT_SOURCES)
      : [];
  } catch {
    return [];
  }
}

/** Remembers a service a file or server load stored. Sample and empty inventories are not counted. */
export function markSourceUsed(source: SourceId): void {
  write(
    local,
    RECENT_SOURCES_KEY,
    JSON.stringify(
      [source, ...readRecentSources().filter((entry) => entry !== source)].slice(
        0,
        MAX_RECENT_SOURCES,
      ),
    ),
  );
}

/**
 * Puts recently used services first, newest first, and keeps the registry order for the rest. Call
 * once when the screen opens so the list never shifts under the cursor.
 */
export function orderByRecent<T>(
  items: readonly T[],
  recent: readonly SourceId[],
  idOf: (item: T) => SourceId,
): T[] {
  const rank = new Map(recent.slice(0, MAX_RECENT_SOURCES).map((source, index) => [source, index]));
  return items
    .map((item, index) => ({ item, index, rank: rank.get(idOf(item)) ?? Number.POSITIVE_INFINITY }))
    .toSorted((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ item }) => item);
}

export type SourceFilter = NonNullable<Preferences["sourceFilter"]>;

export const SOURCE_FILTERS: ReadonlyArray<{ value: SourceFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "loaded", label: "Loaded" },
  { value: "api", label: "Direct connection" },
  { value: "readonly", label: "Read-only" },
];

/** Whether a service row passes the search text and filter chip. */
export function matchesSourceFilter(
  service: Pick<ServiceView, "id" | "searchText" | "apiInBrowser" | "canWrite">,
  filter: SourceFilter,
  query: string,
  loaded: ReadonlySet<SourceId>,
): boolean {
  const text = query.trim().toLowerCase();
  if (text && !service.searchText.includes(text)) return false;
  switch (filter) {
    case "loaded":
      return loaded.has(service.id);
    case "api":
      return service.apiInBrowser;
    case "readonly":
      return !service.canWrite;
    default:
      return true;
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function formatLoadedDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export const plural = (count: number, noun: string): string =>
  `${count} ${noun}${count === 1 ? "" : "s"}`;

/** Spools shown in a loaded file's preview, so a wrong service match is easy to spot. */
export const PREVIEW_SPOOLS = 5;
/** Notes shown in the preview; the import report lists every one. */
export const PREVIEW_NOTES = 3;

export interface PreviewSpool {
  key: string;
  label: string;
  /** A CSS color, or null when the spool has none. */
  color: string | null;
  remaining: string;
}

export interface LoadPreview {
  spools: PreviewSpool[];
  more: number;
  notes: string[];
  noteCount: number;
}

const spoolLabel = (spool: CommonSpool): string =>
  [spool.vendor, spool.material, spool.name].filter(Boolean).join(" ") || spool.sourceId;

/** The first spools and notes of a loaded file. */
export function loadPreview(result: Pick<LoadResult, "spools" | "warnings">): LoadPreview {
  const spools = result.spools.slice(0, PREVIEW_SPOOLS).map((spool, index) => {
    const color = spool.colors[0];
    return {
      key: `${index}-${spool.sourceId}`,
      label: spoolLabel(spool),
      color: color && /^[0-9a-f]{6,8}$/i.test(color) ? `#${color}` : null,
      remaining:
        spool.remainingWeight === null ? "" : `${Math.round(spool.remainingWeight)} g left`,
    };
  });
  return {
    spools,
    more: Math.max(0, result.spools.length - spools.length),
    notes: result.warnings.slice(0, PREVIEW_NOTES),
    noteCount: result.warnings.length,
  };
}

/** Whether auto-fetch should contact a service when the Load screen opens. */
export function shouldAutoFetch(
  source: SourceId,
  enabled: boolean,
  loadedAtOpen: ReadonlySet<SourceId>,
): boolean {
  return enabled && !loadedAtOpen.has(source);
}
