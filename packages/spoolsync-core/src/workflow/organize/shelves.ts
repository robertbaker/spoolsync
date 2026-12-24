/** A 2D picture of the storage room, read from and written back to target location names. */
import { BOXES, formatShelfPosition, parseShelfPosition } from "../../core/shelf-position";
import {
  emptyOrganizeState,
  storageTypeSchema,
  type OrganizeCard,
  type OrganizeState,
  type StorageType,
} from "./organize";

export {
  formatShelfPosition,
  parseShelfPosition,
  type ShelfPosition,
} from "../../core/shelf-position";

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/**
 * Display order matches auto-arrange: units in `unitOrder` first, then the rest of the saved layout
 * in the order it was added. Units outside the layout (old locations) follow by name.
 */
function buildUnitOrderMap(
  unitOrder: readonly string[],
  layout: OrganizeState["layout"],
): Map<string, number> {
  const order = new Map<string, number>();
  for (const unit of [...unitOrder, ...Object.keys(layout)]) {
    if (!order.has(unit)) order.set(unit, order.size);
  }
  return order;
}

function compareUnits(a: string, b: string, order: ReadonlyMap<string, number>): number {
  const ia = order.get(a);
  const ib = order.get(b);
  if (ia !== undefined && ib !== undefined) return ia - ib;
  if (ia !== undefined) return -1;
  if (ib !== undefined) return 1;
  return collator.compare(a, b);
}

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
        .toSorted(([a], [b]) => collator.compare(a, b))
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

/** Toggles whether a shelf slot is locked against auto-arrange. */
export function toggleLockedSlot(state: OrganizeState, location: string): OrganizeState {
  const normalized = formatShelfPosition(parseShelfPosition(location));
  if (!normalized || parseShelfPosition(normalized).slot <= 0) return state;
  const set = new Set(state.lockedSlots.map((loc) => formatShelfPosition(parseShelfPosition(loc))));
  if (set.has(normalized)) set.delete(normalized);
  else set.add(normalized);
  return { ...state, lockedSlots: [...set].toSorted((a, b) => collator.compare(a, b)) };
}

/** Imports TigerTag storage racks (ignoring printer feed-bay racks) into the organize layout. */
export function importTigertagRacks(
  state: OrganizeState,
  racks: readonly {
    name: string;
    level: number;
    position: number;
    depth?: number;
    printer?: unknown;
  }[],
): OrganizeState {
  let next = state;
  for (const rack of racks) {
    if (rack.printer) continue;
    const name = rack.name.trim();
    if (!name || parseShelfPosition(name).unit !== name) continue;
    // A rack without usable dimensions is skipped rather than aborting the whole import.
    if (![rack.level, rack.position, rack.depth ?? 1].every(Number.isFinite)) continue;
    const rows = Math.min(26, Math.max(1, Math.round(rack.depth ?? 1)));
    const tiers = Math.min(100, Math.max(1, Math.round(rack.level)));
    const slots = Math.min(100, Math.max(1, Math.round(rack.position)));
    next = addStorage(next, name, {
      name: rows > 1 ? "Rolling cart" : "Shelf",
      arrangement: "shelf",
      tiers,
      rows,
      slots,
    });
  }
  return next;
}

/**
 * Gives a spool a new target. The saved storage is left alone: an old location outside it shows on
 * the map only while a spool is still there, and never becomes a place to arrange spools into.
 */
export function moveOrganizeSpool(
  state: OrganizeState,
  key: string,
  location: string,
): OrganizeState {
  return { ...state, plan: { ...state.plan, [key]: location } };
}

/** Swaps the target locations of two spools in a single undoable step. */
export function swapOrganizeSpools(
  state: OrganizeState,
  first: Pick<OrganizeCard, "key" | "target">,
  second: Pick<OrganizeCard, "key" | "target">,
): OrganizeState {
  if (first.key === second.key) return state;
  return {
    ...state,
    plan: {
      ...state.plan,
      [first.key]: second.target,
      [second.key]: first.target,
    },
  };
}

export const BUILTIN_STORAGE_TYPES: readonly StorageType[] = [
  { name: "Shelf", arrangement: "shelf", tiers: 3, rows: 1, slots: 10 },
  { name: "Rolling cart", arrangement: "shelf", tiers: 3, rows: 2, slots: 10 },
  { name: "Dryboxes", arrangement: "boxes", tiers: 1, rows: 1, slots: 4 },
  { name: "Tub or bin", arrangement: "bin", tiers: 1, rows: 1, slots: 12 },
];

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function storageTypes(state: OrganizeState): StorageType[] {
  return [...BUILTIN_STORAGE_TYPES, ...state.types];
}

/** Adds a user's storage type, or replaces their type of the same name. */
export function saveStorageType(state: OrganizeState, type: StorageType): OrganizeState {
  const parsed = storageTypeSchema.safeParse(type);
  if (!parsed.success)
    throw new Error("A storage type needs a name, 1 to 100 tiers and spools, and 1 to 26 rows.");
  const { name } = parsed.data;
  if (BUILTIN_STORAGE_TYPES.some((item) => sameName(item.name, name)))
    throw new Error(`${name} is built in; give your type another name.`);
  return {
    ...state,
    types: [...state.types.filter((item) => !sameName(item.name, name)), parsed.data],
  };
}

/** Forgets a user's type. Storage already made from it stays as it is. */
export function removeStorageType(state: OrganizeState, name: string): OrganizeState {
  return { ...state, types: state.types.filter((item) => !sameName(item.name, name)) };
}

/**
 * Adds a storage unit of the given type, or resizes the unit of that name. Slots that hold spools
 * stay even when the new size is smaller.
 */
export function addStorage(state: OrganizeState, name: string, type: StorageType): OrganizeState {
  const unit = name.trim();
  if (!unit || parseShelfPosition(unit).unit !== unit)
    throw new Error("Give the storage a name that does not end like a tier or box position.");
  const size = storageTypeSchema.safeParse(type);
  if (!size.success) throw new Error("Storage needs 1 to 100 tiers and spools, and 1 to 26 rows.");
  const { arrangement, tiers, rows, slots } = size.data;
  const added: Record<string, number> = {};
  if (arrangement === "bin") added[""] = slots;
  else if (arrangement === "boxes") added[BOXES] = slots;
  else
    for (let tier = 1; tier <= tiers; tier++)
      for (let row = 0; row < rows; row++)
        added[rows > 1 ? `Tier ${tier}, Row ${String.fromCharCode(65 + row)}` : `Tier ${tier}`] =
          slots;
  return {
    ...state,
    layout: { ...state.layout, [unit]: added },
    unitTypes: { ...state.unitTypes, [unit]: size.data.name },
  };
}

export function removeStorage(
  state: OrganizeState,
  cards: readonly OrganizeCard[],
  unit: string,
): OrganizeState {
  if (cards.some((card) => card.target && parseShelfPosition(card.target).unit === unit))
    throw new Error(`Move the spools out of ${unit} before removing it.`);
  const { [unit]: _layout, ...layout } = state.layout;
  const { [unit]: _type, ...unitTypes } = state.unitTypes;
  const unitOrder = state.unitOrder.filter((item) => item !== unit);
  const lockedSlots = state.lockedSlots.filter((loc) => parseShelfPosition(loc).unit !== unit);
  return { ...state, layout, unitTypes, unitOrder, lockedSlots };
}

/** Unplaces every spool currently assigned to `unit` in a single undoable step. */
export function emptyStorage(
  state: OrganizeState,
  cards: readonly OrganizeCard[],
  unit: string,
): OrganizeState {
  const plan = { ...state.plan };
  let changed = false;
  for (const card of cards) {
    if (card.target && parseShelfPosition(card.target).unit === unit) {
      plan[card.key] = "";
      changed = true;
    }
  }
  return changed ? { ...state, plan } : state;
}

/** Renames a storage unit and stages the new name for spools assigned to it. */
export function renameStorage(
  state: OrganizeState,
  oldUnit: string,
  newUnit: string,
  cards: readonly Pick<OrganizeCard, "key" | "target">[] = [],
): OrganizeState {
  const next = newUnit.trim();
  if (!next || parseShelfPosition(next).unit !== next)
    throw new Error("Give the storage a name that does not end like a tier or box position.");
  if (oldUnit === next) return state;
  if (Object.hasOwn(state.layout, next)) throw new Error(`${next} already exists.`);
  if (!Object.hasOwn(state.layout, oldUnit)) throw new Error(`Unknown storage unit: ${oldUnit}.`);

  // Auto-arrange uses the saved layout order for units without an explicit order.
  const renameUnit = (unit: string) => (unit === oldUnit ? next : unit);
  const entries = Object.entries(state.layout).map(
    ([unit, tiers]) => [renameUnit(unit), tiers] as const,
  );
  const layout = Object.fromEntries(entries);

  const { [oldUnit]: oldType, ...restTypes } = state.unitTypes;
  const unitTypes = oldType ? { ...restTypes, [next]: oldType } : restTypes;

  const plan: Record<string, string> = {};
  for (const [key, location] of Object.entries(state.plan)) {
    if (!location) {
      plan[key] = location;
      continue;
    }
    const parsed = parseShelfPosition(location);
    plan[key] = parsed.unit === oldUnit ? formatShelfPosition({ ...parsed, unit: next }) : location;
  }
  for (const { key, target } of cards) {
    const parsed = parseShelfPosition(target);
    if (parsed.unit === oldUnit) plan[key] = formatShelfPosition({ ...parsed, unit: next });
  }
  const unitOrder = state.unitOrder.map(renameUnit);
  // Integer-like names enumerate first in objects. Record the order explicitly if that moved a unit.
  if (Object.keys(layout).some((unit, index) => unit !== entries[index]?.[0])) {
    for (const [unit] of entries) if (!unitOrder.includes(unit)) unitOrder.push(unit);
  }
  const lockedSlots = state.lockedSlots.map((loc) => {
    const parsed = parseShelfPosition(loc);
    return parsed.unit === oldUnit ? formatShelfPosition({ ...parsed, unit: next }) : loc;
  });
  // An answer counts only while its location matches the spool's target, so it moves with the unit.
  const decisions = Object.fromEntries(
    Object.entries(state.decisions).map(([key, decision]) => {
      const parsed = parseShelfPosition(decision.location);
      return parsed.unit === oldUnit
        ? [key, { ...decision, location: formatShelfPosition({ ...parsed, unit: next }) }]
        : [key, decision];
    }),
  );
  return { ...state, layout, unitTypes, plan, unitOrder, lockedSlots, decisions };
}

/** Moves a storage unit one step earlier (-1) or later (+1) in the display order. */
export function moveStorageUnit(
  state: OrganizeState,
  unit: string,
  direction: -1 | 1,
  currentUnits?: readonly string[],
): OrganizeState {
  const order = buildUnitOrderMap(state.unitOrder, state.layout);
  const units = currentUnits
    ? [...currentUnits]
    : Object.keys(state.layout).toSorted((a, b) => compareUnits(a, b, order));
  const index = units.indexOf(unit);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= units.length) return state;
  [units[index], units[target]] = [units[target]!, units[index]!];
  return { ...state, unitOrder: units };
}

/** Clones a storage unit's layout and type into a new unit placed right after it. */
export function duplicateStorage(
  state: OrganizeState,
  unit: string,
  newName?: string,
): OrganizeState {
  if (!Object.hasOwn(state.layout, unit)) throw new Error(`Unknown storage unit: ${unit}.`);
  let next: string;
  if (newName !== undefined) {
    next = newName.trim();
    if (!next || parseShelfPosition(next).unit !== next)
      throw new Error("Give the storage a name that does not end like a tier or box position.");
    if (Object.hasOwn(state.layout, next)) throw new Error(`${next} already exists.`);
  } else {
    next = `${unit} (copy)`;
    let suffix = 2;
    while (Object.hasOwn(state.layout, next)) {
      next = `${unit} (copy ${suffix++})`;
    }
  }

  const layout = { ...state.layout, [next]: { ...state.layout[unit]! } };
  const unitType = state.unitTypes[unit];
  const unitTypes = unitType ? { ...state.unitTypes, [next]: unitType } : state.unitTypes;

  const order = buildUnitOrderMap(state.unitOrder, state.layout);
  const base = state.unitOrder.includes(unit)
    ? [...state.unitOrder]
    : Object.keys(state.layout).toSorted((a, b) => compareUnits(a, b, order));
  const index = base.indexOf(unit);
  const unitOrder = [...base.slice(0, index + 1), next, ...base.slice(index + 1)];

  return { ...state, layout, unitTypes, unitOrder };
}

type TemplateUnit = readonly [
  name: string,
  type: string,
  tiers: number,
  rows: number,
  slots: number,
];

const EXAMPLE_ROOM: readonly TemplateUnit[] = [
  ["Wall Shelf A", "Shelf", 2, 1, 12],
  ["Wall Shelf B", "Shelf", 1, 1, 9],
  ["Wall Shelf C", "Shelf", 1, 1, 9],
  ["White Rolling Shelf", "Shelf", 5, 1, 12],
  ["Black Rolling Shelf", "Shelf", 5, 1, 12],
  ["Rolling Cart 1", "Rolling cart", 3, 2, 10],
  ["Rolling Cart 2", "Rolling cart", 3, 2, 10],
  ["S1 Max Stand", "Shelf", 2, 3, 10],
  ["K2 Plus Stand", "Shelf", 2, 3, 10],
  ["K3 Max Stand", "Shelf", 1, 2, 8],
  ["Drybox - YOOPAI Direct Feed", "Dryboxes", 1, 1, 8],
  ["Drybox - Hygrometer 6-Pack", "Dryboxes", 1, 1, 6],
  ["Drybox - SUNLU", "Dryboxes", 1, 1, 2],
  ["Drybox - DEEPLEE 4-Pack", "Dryboxes", 1, 1, 4],
  ["Drybox - YSJOMJHYS 2-Pack", "Dryboxes", 1, 1, 2],
  ["Drybox - YOOPAI Basic 8-Pack", "Dryboxes", 1, 1, 8],
  ["Weatherseal Tub 1", "Tub or bin", 1, 1, 12],
  ["Weatherseal Tub 2", "Tub or bin", 1, 1, 12],
];

export interface StorageTemplate {
  id: string;
  label: string;
  units: readonly TemplateUnit[];
}

const tubs = (count: number): TemplateUnit[] =>
  Array.from({ length: count }, (_, i): TemplateUnit => [`Tub ${i + 1}`, "Tub or bin", 1, 1, 12]);

/** Starting points to adjust. The first is what a new session opens with. */
export const STORAGE_TEMPLATES: readonly StorageTemplate[] = [
  { id: "room", label: "Full filament room (example)", units: EXAMPLE_ROOM },
  { id: "shelf", label: "One bookshelf", units: [["Bookshelf", "Shelf", 5, 1, 10]] },
  {
    id: "shelves-dryboxes",
    label: "Two shelves and dryboxes",
    units: [
      ["Shelf 1", "Shelf", 4, 1, 10],
      ["Shelf 2", "Shelf", 4, 1, 10],
      ["Dryboxes", "Dryboxes", 1, 1, 6],
    ],
  },
  {
    id: "printer",
    label: "Printer corner",
    units: [
      ["Printer Stand", "Shelf", 2, 2, 8],
      ["Rolling Cart", "Rolling cart", 3, 2, 10],
      ["Dryboxes", "Dryboxes", 1, 1, 4],
    ],
  },
  { id: "tubs", label: "Storage tubs", units: tubs(4) },
  { id: "blank", label: "Blank slate", units: [] },
];

/**
 * Replaces the storage units with a template's. Spools keep their assigned places, except with the
 * blank slate, which forgets those too. Answers and the user's storage types are kept.
 */
export function applyStorageTemplate(state: OrganizeState, id: string): OrganizeState {
  const template = STORAGE_TEMPLATES.find((item) => item.id === id);
  if (!template)
    throw new Error(
      `Unknown template. Choose one of: ${STORAGE_TEMPLATES.map((item) => item.id).join(", ")}.`,
    );
  const empty: OrganizeState = {
    ...state,
    layout: {},
    unitTypes: {},
    plan: template.units.length ? state.plan : {},
  };
  return template.units.reduce((next, [name, typeName, tiers, rows, slots]) => {
    const type = BUILTIN_STORAGE_TYPES.find((item) => item.name === typeName)!;
    return addStorage(next, name, { ...type, tiers, rows, slots });
  }, empty);
}

export function defaultOrganizeState(): OrganizeState {
  return applyStorageTemplate(emptyOrganizeState(), STORAGE_TEMPLATES[0]!.id);
}
