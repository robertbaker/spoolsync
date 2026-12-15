// What the Organize screens show and select: filters, shelf lookups, highlights, and presets.
import { colorFamily, type ColorFamily } from "../core/color";
import type { LoadResult, WritableSourceId } from "../core/model";
import { parseShelfPosition } from "../core/shelf-position";
import {
  isOrganizeMove,
  planOrganizeLocations,
  type OrganizeCard,
  type OrganizeState,
} from "./organize";
import { ARRANGE_PRESETS, ARRANGE_STRATEGIES, type ArrangeConfig } from "./organize-arrange";
import { toggleLockedSlot, type Shelf, type ShelfSlot } from "./organize-shelves";

export const ORGANIZE_STATUS_FILTERS = [
  "all",
  "pending",
  "moves",
  "placed",
  "missing",
  "unplaced",
] as const;
export type OrganizeStatusFilter = (typeof ORGANIZE_STATUS_FILTERS)[number];

const STATUS_TESTS = {
  all: () => true,
  pending: (card) => card.status === "pending",
  moves: (card) => isOrganizeMove(card),
  placed: (card) => card.status === "placed",
  missing: (card) => card.status === "missing",
  unplaced: (card) => !card.target,
} satisfies Record<OrganizeStatusFilter, (card: OrganizeCard) => boolean>;

export function filterOrganizeCards(
  cards: readonly OrganizeCard[],
  filter: OrganizeStatusFilter,
): OrganizeCard[] {
  return cards.filter(STATUS_TESTS[filter]);
}

/** Every location the storage map offers, once each, in map order. */
export function shelfLocations(shelves: readonly Shelf[]): string[] {
  return [
    ...new Set(
      shelves.flatMap((shelf) =>
        shelf.tiers.flatMap((tier) => tier.slots.map((slot) => slot.location).filter(Boolean)),
      ),
    ),
  ];
}

export interface ShelfLocator {
  unit: string;
  tier: string;
  targetSlot: number;
  slots: readonly ShelfSlot[];
}

/** Where a numbered slot sits within its tier; null when there is nothing to point out. */
export function locateShelfSlot(shelves: readonly Shelf[], location: string): ShelfLocator | null {
  if (!location) return null;
  const { unit, tier, slot } = parseShelfPosition(location);
  if (!slot) return null;
  const found = shelves
    .find((shelf) => shelf.unit === unit)
    ?.tiers.find((candidate) => candidate.tier === tier);
  if (!found || found.slots.length <= 1) return null;
  return { unit, tier, targetSlot: slot, slots: found.slots };
}

/** Storage racks a loaded inventory carries, leaving out printer feed bays. */
export function storageRacks(inventories: readonly LoadResult[]) {
  return inventories.flatMap((inventory) =>
    "racks" in inventory && Array.isArray(inventory.racks)
      ? (
          inventory.racks as readonly {
            name: string;
            level: number;
            position: number;
            depth?: number;
            printer?: unknown;
          }[]
        ).filter((rack) => !rack.printer)
      : [],
  );
}

/** Location updates for server inventories only; files are never written here. */
export function organizeLocationWrites(
  inventories: readonly LoadResult[],
  state: OrganizeState,
  writable: readonly WritableSourceId[],
) {
  return [...planOrganizeLocations(inventories, state)].flatMap(([source, changes]) => {
    const target = writable.find((id) => id === source);
    const loaded = inventories.find((inventory) => inventory.source === source);
    return target && changes.length && loaded?.origin === "api"
      ? [{ source: target, changes }]
      : [];
  });
}

/** Locks every slot in a tier, or unlocks them all when they are already locked. */
export function toggleLockedTier(
  state: OrganizeState,
  locations: readonly string[],
): { state: OrganizeState; locked: boolean } {
  const locked = new Set(state.lockedSlots);
  const unlock = locations.every((location) => locked.has(location));
  let next = state;
  for (const location of locations)
    if (locked.has(location) === unlock) next = toggleLockedSlot(next, location);
  return { state: next, locked: !unlock };
}

/** "PLA-CF" and "PLA+" both belong to "PLA". */
export const materialFamily = (card: OrganizeCard): string =>
  /^[A-Z]+/.exec(card.spool.material?.trim().toUpperCase() ?? "")?.[0] ?? "";

/** Material families and their spool counts, most common first. */
export function countMaterialFamilies(cards: readonly OrganizeCard[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const card of cards) {
    const family = materialFamily(card);
    if (family) counts.set(family, (counts.get(family) ?? 0) + 1);
  }
  return [...counts].toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

const spoolColorFamily = (card: OrganizeCard): ColorFamily | null => {
  const hex = card.spool.colors[0];
  return hex ? colorFamily(hex) : null;
};

export function countColorFamilies(cards: readonly OrganizeCard[]): Map<ColorFamily, number> {
  const counts = new Map<ColorFamily, number>();
  for (const card of cards) {
    const family = spoolColorFamily(card);
    if (family) counts.set(family, (counts.get(family) ?? 0) + 1);
  }
  return counts;
}

/** The shelf map's "running low" mark: a fixed weight, unlike the inventory's low-stock rules. */
export const SHELF_LOW_GRAMS = 200;

export function isLowOnShelf({ spool }: OrganizeCard): boolean {
  const grams = spool.remainingWeight;
  return grams !== null && grams > 0 && grams <= SHELF_LOW_GRAMS;
}

export interface OrganizeHighlight {
  matches: ReadonlySet<string> | null;
  material: string | null;
  color: ColorFamily | null;
  low: boolean;
}

/** Whether a card passes every active search and highlight choice. */
export function isHighlighted(card: OrganizeCard, highlight: OrganizeHighlight): boolean {
  if (highlight.matches && !highlight.matches.has(card.key)) return false;
  if (highlight.material && materialFamily(card) !== highlight.material) return false;
  if (highlight.color && spoolColorFamily(card) !== highlight.color) return false;
  return !highlight.low || isLowOnShelf(card);
}

/** The preset a configuration matches; the neutrals and bins options do not count. */
export function matchArrangePreset(config: ArrangeConfig) {
  return (
    ARRANGE_STRATEGIES.find((strategy) => {
      const preset = ARRANGE_PRESETS[strategy];
      return (
        preset.grouping === config.grouping &&
        preset.sortBy.length === config.sortBy.length &&
        preset.sortBy.every((key, index) => key === config.sortBy[index])
      );
    }) ?? "custom"
  );
}
