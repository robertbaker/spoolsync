/** A 2D picture of the storage room, read from and written back to target location names. */
import {
  emptyOrganizeState,
  storageTypeSchema,
  type OrganizeCard,
  type OrganizeState,
  type StorageType,
} from "./organize";

export interface ShelfPosition {
  unit: string;
  /** "Tier 2", "Tier 1, Row B", "Boxes", or empty when the location names no tier. */
  tier: string;
  /** 1-based slot; 0 when the location names none. */
  slot: number;
}

const BOXES = "Boxes";
const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** Reads "Unit - Tier 1, Row A, Slot 3" or "Unit - Box 2"; any other text is a unit of its own. */
export function parseShelfPosition(location: string): ShelfPosition {
  const box = /^(.+) - Box (\d+)$/.exec(location);
  if (box) return { unit: box[1]!, tier: BOXES, slot: Number(box[2]) };
  const shelf = /^(.+?) - (Tier \d+(?:, Row \w+)?)(?:, Slot (\d+))?$/.exec(location);
  if (shelf) return { unit: shelf[1]!, tier: shelf[2]!, slot: Number(shelf[3] ?? 0) };
  return { unit: location, tier: "", slot: 0 };
}

export function formatShelfPosition({ unit, tier, slot }: ShelfPosition): string {
  if (!unit) return "";
  if (tier === BOXES) return `${unit} - Box ${slot}`;
  if (!tier) return unit;
  return slot ? `${unit} - ${tier}, Slot ${slot}` : `${unit} - ${tier}`;
}

export interface ShelfSlot {
  slot: number;
  location: string;
  cards: OrganizeCard[];
}

export interface Shelf {
  unit: string;
  /** `capacity` is how many spools a bin holds; 0 where slots or no limit apply. */
  tiers: Array<{ tier: string; capacity: number; slots: ShelfSlot[] }>;
}

/** Slot counts by unit and tier: what was saved, grown to hold every card. */
export function shelfSizes(
  cards: readonly OrganizeCard[],
  layout: OrganizeState["layout"],
): OrganizeState["layout"] {
  const sizes: OrganizeState["layout"] = {};
  const grow = (unit: string, tier: string, slots: number) => {
    const tiers = (sizes[unit] ??= {});
    tiers[tier] = Math.max(tiers[tier] ?? 0, slots);
  };
  for (const [unit, tiers] of Object.entries(layout))
    for (const [tier, slots] of Object.entries(tiers)) grow(unit, tier, slots);
  for (const { target } of cards) {
    if (!target) continue;
    const { unit, tier, slot } = parseShelfPosition(target);
    grow(unit, tier, slot);
  }
  return sizes;
}

/** Every shelf with its slots, empty ones included. Cards without a location are not placed. */
export function organizeShelves(
  cards: readonly OrganizeCard[],
  layout: OrganizeState["layout"],
): Shelf[] {
  const byLocation = new Map<string, OrganizeCard[]>();
  for (const card of cards) {
    if (!card.target) continue;
    // Re-formatting folds spellings of one position (such as "Slot 03") together.
    const location = formatShelfPosition(parseShelfPosition(card.target));
    byLocation.set(location, [...(byLocation.get(location) ?? []), card]);
  }
  return Object.entries(shelfSizes(cards, layout))
    .toSorted(([a], [b]) => collator.compare(a, b))
    .map(([unit, tiers]) => ({
      unit,
      tiers: Object.entries(tiers)
        .toSorted(([a], [b]) => collator.compare(a, b))
        .map(([tier, count]) => ({
          tier,
          capacity: tier ? 0 : count,
          // Slot 0 holds spools whose location names no slot.
          slots: Array.from({ length: tier ? count + 1 : 1 }, (_, slot): ShelfSlot => {
            const location = formatShelfPosition({ unit, tier, slot });
            return { slot, location, cards: byLocation.get(location) ?? [] };
          }).filter(({ slot, cards }) =>
            tier === BOXES || tier ? slot > 0 || cards.length : true,
          ),
        })),
    }));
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
  return { ...state, layout, unitTypes };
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
  ["Drybox - SUNLU", "Dryboxes", 1, 1, 1],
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
