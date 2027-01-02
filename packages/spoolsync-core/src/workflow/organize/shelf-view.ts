import { BOXES, formatShelfPosition, parseShelfPosition } from "../../core/shelf-position";
import type { OrganizeCard, OrganizeState } from "./organize";
import { buildUnitOrderMap, compareUnits, shelfCollator } from "./shelf-order";

export interface ShelfSlot {
  slot: number;
  location: string;
  locked?: boolean;
  outsideLayout?: boolean;
  cards: OrganizeCard[];
}

export interface Shelf {
  unit: string;
  /** `capacity` is how many spools a bin holds; 0 where slots or no limit apply. */
  tiers: Array<{ tier: string; capacity: number; slots: ShelfSlot[] }>;
}

export interface ShelfStats {
  units: number;
  totalSlots: number;
  lockedSlots: number;
  lockedEmpty: number;
  usableSlots: number;
  filledSlots: number;
  freeSlots: number;
  fillPercent: number;
  depletedCount: number;
}

/**
 * Computes global capacity and occupancy metrics across all shelves, matching TigerTag's
 * usable-capacity model (locked empty slots reduce usable capacity; locked filled slots count as
 * occupied).
 */
export function shelfStats(shelves: readonly Shelf[], cards: readonly OrganizeCard[]): ShelfStats {
  let totalSlots = 0;
  let lockedSlots = 0;
  let lockedEmpty = 0;
  let filledSlots = 0;
  for (const shelf of shelves) {
    for (const tier of shelf.tiers) {
      if (tier.capacity > 0) {
        totalSlots += tier.capacity;
        filledSlots += Math.min(tier.capacity, tier.slots[0]?.cards.length ?? 0);
        continue;
      }
      for (const slot of tier.slots) {
        if (slot.slot <= 0 || slot.outsideLayout) continue;
        totalSlots++;
        if (slot.locked) {
          lockedSlots++;
          if (slot.cards.length === 0) lockedEmpty++;
        }
        if (slot.cards.length > 0) filledSlots++;
      }
    }
  }
  const usableSlots = Math.max(0, totalSlots - lockedEmpty);
  const freeSlots = Math.max(0, usableSlots - filledSlots);
  const fillPercent = usableSlots > 0 ? Math.round((filledSlots / usableSlots) * 100) : 0;
  const depletedCount = cards.filter(
    ({ spool }) => spool.remainingWeight !== null && spool.remainingWeight <= 0,
  ).length;
  return {
    units: shelves.length,
    totalSlots,
    lockedSlots,
    lockedEmpty,
    usableSlots,
    filledSlots,
    freeSlots,
    fillPercent,
    depletedCount,
  };
}

/** Slot counts by unit and tier: what was saved, grown to hold every card. */
export function shelfSizes(
  cards: readonly OrganizeCard[],
  layout: OrganizeState["layout"],
): OrganizeState["layout"] {
  const sizes = new Map<string, Map<string, number>>();
  const grow = (unit: string, tier: string, slots: number) => {
    const tiers = sizes.get(unit) ?? new Map<string, number>();
    tiers.set(tier, Math.max(tiers.get(tier) ?? 0, slots));
    sizes.set(unit, tiers);
  };
  for (const [unit, tiers] of Object.entries(layout))
    for (const [tier, slots] of Object.entries(tiers)) grow(unit, tier, slots);
  for (const { target } of cards) {
    if (!target) continue;
    const { unit, tier, slot } = parseShelfPosition(target);
    grow(unit, tier, slot);
  }
  return Object.fromEntries(
    sizes.entries().map(([unit, tiers]) => [unit, Object.fromEntries(tiers)]),
  );
}

/** Every shelf with its slots, empty ones included. Cards without a location are not placed. */
export function organizeShelves(
  cards: readonly OrganizeCard[],
  layout: OrganizeState["layout"],
  lockedSlots: readonly string[] = [],
  unitOrder: readonly string[] = [],
): Shelf[] {
  const order = buildUnitOrderMap(unitOrder, layout);
  const locked = new Set(lockedSlots.map((loc) => formatShelfPosition(parseShelfPosition(loc))));
  const byLocation = new Map<string, OrganizeCard[]>();
  const observed = new Map<string, Set<number>>();
  for (const card of cards) {
    if (!card.target) continue;
    // Re-formatting folds spellings of one position (such as "Slot 03") together.
    const position = parseShelfPosition(card.target);
    const location = formatShelfPosition(position);
    byLocation.set(location, [...(byLocation.get(location) ?? []), card]);
    const row = formatShelfPosition({ ...position, slot: 0 });
    const slots = observed.get(row) ?? new Set<number>();
    slots.add(position.slot);
    observed.set(row, slots);
  }
  return Object.entries(shelfSizes(cards, layout))
    .toSorted(([a], [b]) => compareUnits(a, b, order))
    .map(([unit, tiers]) => ({
      unit,
      tiers: Object.entries(tiers)
        .toSorted(([a], [b]) => shelfCollator.compare(a, b))
        .map(([tier, count]) => {
          const saved =
            Object.hasOwn(layout, unit) && Object.hasOwn(layout[unit]!, tier)
              ? layout[unit]![tier]!
              : 0;
          const row = formatShelfPosition({ unit, tier, slot: 0 });
          const extra = [...(observed.get(row) ?? [])].filter((slot) => slot > saved);
          const slots = tier
            ? [
                ...Array.from({ length: saved + 1 }, (_, slot) => slot),
                ...extra.toSorted((a, b) => a - b),
              ]
            : [0];
          return {
            tier,
            capacity: tier ? 0 : count,
            // Slot 0 holds spools whose location names no slot.
            slots: slots
              .map((slot): ShelfSlot => {
                const location = formatShelfPosition({ unit, tier, slot });
                return {
                  slot,
                  location,
                  ...(slot > saved ? { outsideLayout: true } : {}),
                  ...(slot > 0 && locked.has(location) ? { locked: true } : {}),
                  cards: byLocation.get(location) ?? [],
                };
              })
              .filter(({ slot, cards }) =>
                tier === BOXES || tier ? slot > 0 || cards.length : true,
              ),
          };
        }),
    }));
}
