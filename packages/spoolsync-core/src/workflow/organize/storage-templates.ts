import { emptyOrganizeState, type OrganizeState } from "./organize";
import { addStorage, BUILTIN_STORAGE_TYPES } from "./storage-actions";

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
