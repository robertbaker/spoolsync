import { BOXES, formatShelfPosition, parseShelfPosition } from "../../core/shelf-position";
import {
  storageTypeSchema,
  type OrganizeCard,
  type OrganizeState,
  type StorageType,
} from "./organize";
import { buildUnitOrderMap, compareUnits, shelfCollator } from "./shelf-order";

/** Toggles whether a shelf slot is locked against auto-arrange. */
export function toggleLockedSlot(state: OrganizeState, location: string): OrganizeState {
  const normalized = formatShelfPosition(parseShelfPosition(location));
  if (!normalized || parseShelfPosition(normalized).slot <= 0) return state;
  const set = new Set(state.lockedSlots.map((loc) => formatShelfPosition(parseShelfPosition(loc))));
  if (set.has(normalized)) set.delete(normalized);
  else set.add(normalized);
  return { ...state, lockedSlots: [...set].toSorted((a, b) => shelfCollator.compare(a, b)) };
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
