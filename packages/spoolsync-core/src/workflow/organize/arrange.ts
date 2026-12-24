/** Suggests a place for every spool: materials kept apart, colors together, extras further back. */
import { colorFamily, hexToLab, type ColorFamily } from "../../core/color";
import { BOXES, formatShelfPosition, parseShelfPosition } from "../../core/shelf-position";
import type { OrganizeCard, OrganizeState } from "./organize";

const COLOR_ORDER: readonly ColorFamily[] = [
  "Red",
  "Orange",
  "Yellow",
  "Green",
  "Teal",
  "Blue",
  "Purple",
  "Pink",
  "Brown",
  "Black",
  "Gray",
  "White",
];
/** Materials that take up moisture quickly go to dryboxes and tubs first. */
const SENSITIVE = /^(TPU|TPE|PA|NYLON|PVA|BVOH|PC)(?![A-Z])/;

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/**
 * Standard grade/speed modifiers that belong to the same base material shelf (e.g. PLA, PLA+, PLA
 * Pro).
 */
const STANDARD_MODIFIERS = new Set([
  "PLUS",
  "PRO",
  "HF",
  "HS",
  "HIGH",
  "SPEED",
  "RAPID",
  "FAST",
  "BASIC",
  "STANDARD",
  "REGULAR",
  "TOUGH",
  "MAX",
  "META",
  "2.0",
  "V2",
  "3D",
  "ECO",
]);

const BASE_POLYMERS = new Set([
  "PLA",
  "PETG",
  "ABS",
  "ASA",
  "TPU",
  "TPE",
  "PA",
  "PA6",
  "PA12",
  "NYLON",
  "PC",
  "PVA",
  "BVOH",
  "HIPS",
  "PP",
  "PET",
]);

function splitMaterialTokens(material: string | null | undefined): string[] {
  return (material ?? "")
    .trim()
    .toUpperCase()
    .replaceAll("+", " ")
    .split(/[\s\-_/]+/)
    .filter(Boolean);
}

const basePolymer = (material: string | null | undefined): string =>
  splitMaterialTokens(material).find((token) => BASE_POLYMERS.has(token)) ??
  /^[A-Z]+/.exec(material?.trim().toUpperCase() ?? "")?.[0] ??
  "";

/**
 * Normalizes a material into its shelf family: `PLA`, `PLA+`, `PLA Plus`, and `PLA Pro` all group
 * as `PLA`, while specialty finishes (`Matte`, `Silk`, `Glitter`, `Glow`, `Water`, etc.) stay
 * distinct (e.g. `PLA MATTE`, `PLA SILK`).
 */
const family = ({ spool }: OrganizeCard): string => {
  const tokens = splitMaterialTokens(spool.material);
  if (tokens.length === 0) return "";
  const baseIndex = tokens.findIndex((token) => BASE_POLYMERS.has(token));
  const base = baseIndex >= 0 ? tokens[baseIndex]! : tokens[0]!;
  const modifiers = tokens
    .filter(
      (token, index) =>
        index !== (baseIndex >= 0 ? baseIndex : 0) && !STANDARD_MODIFIERS.has(token),
    )
    .toSorted((a, b) => collator.compare(a, b));
  return modifiers.length ? `${base} ${modifiers.join(" ")}` : base;
};

function colorRank({ spool }: OrganizeCard): number {
  const hex = spool.colors[0];
  const rank = hex ? COLOR_ORDER.indexOf(colorFamily(hex)) : -1;
  return rank < 0 ? COLOR_ORDER.length : rank;
}

/** Perceptual lightness/hue key within a color family (brighter/lighter first, then hue). */
function perceptualRank({ spool }: OrganizeCard): number {
  const hex = spool.colors[0];
  if (!hex) return 0;
  const [L, a, b] = hexToLab(hex);
  const hue = Math.atan2(b, a);
  return Math.round((100 - L) * 1000) + Math.round(((hue + Math.PI) / (2 * Math.PI)) * 999);
}

interface Row {
  unit: string;
  tier: string;
  /** Free slot numbers; a bin keeps none of its own. */
  free: number[];
  /** Spools a bin can still take. */
  room: number;
  bin: boolean;
  dry: boolean;
  /** 0 for the front row, 1 for the row behind it, and so on. */
  depth: number;
  family?: string;
}

export const ARRANGE_GROUPINGS = [
  "material-finish",
  "base-material",
  "exact-material",
  "brand",
  "none",
] as const;

export type ArrangeGrouping = (typeof ARRANGE_GROUPINGS)[number];

export const ARRANGE_SORT_KEYS = [
  "material-popular",
  "material-az",
  "color",
  "brand",
  "weight-asc",
  "weight-desc",
] as const;

export type ArrangeSortKey = (typeof ARRANGE_SORT_KEYS)[number];

export interface ArrangeConfig {
  grouping: ArrangeGrouping;
  sortBy: readonly ArrangeSortKey[];
  neutralsBack?: boolean;
  smallSpoolsToBins?: boolean;
}

export const ARRANGE_STRATEGIES = [
  "material-color",
  "material-az",
  "color-material",
  "brand-material",
  "weight-asc",
  "weight-desc",
] as const;

export type ArrangeStrategy = (typeof ARRANGE_STRATEGIES)[number];

export const ARRANGE_PRESETS: Record<ArrangeStrategy, ArrangeConfig> = {
  "material-color": {
    grouping: "material-finish",
    sortBy: ["material-popular", "color", "brand"],
  },
  "material-az": {
    grouping: "material-finish",
    sortBy: ["material-az", "color", "brand"],
  },
  "color-material": {
    grouping: "none",
    sortBy: ["color", "material-az", "brand"],
  },
  "brand-material": {
    grouping: "material-finish",
    sortBy: ["brand", "material-az", "color"],
  },
  "weight-asc": {
    grouping: "material-finish",
    sortBy: ["weight-asc", "material-az", "color"],
  },
  "weight-desc": {
    grouping: "material-finish",
    sortBy: ["weight-desc", "material-az", "color"],
  },
};

export const DEFAULT_ARRANGE_CONFIG: ArrangeConfig = ARRANGE_PRESETS["material-color"];

export interface ArrangeOptions {
  /** When true, depleted spools (`remainingWeight <= 0`) are left unplaced. */
  skipEmpty?: boolean;
  /** When true (default), spools confirmed in place do not move. */
  keepPlaced?: boolean;
  /** Preset sorting order used when `grouping`/`sortBy` are omitted (default `"material-color"`). */
  strategy?: ArrangeStrategy;
  /** Custom row grouping rule (overrides `strategy` and `state.arrangeConfig`). */
  grouping?: ArrangeGrouping;
  /** Custom ordered sort keys (overrides `strategy` and `state.arrangeConfig`). */
  sortBy?: readonly ArrangeSortKey[];
  /** When true, White/Black/Gray standard spools go after colorful spools into back rows. */
  neutralsBack?: boolean;
  /** When true, spools with initialWeight <= 250g are placed in totes/bins only (never shelves). */
  smallSpoolsToBins?: boolean;
}

function compareColor(a: OrganizeCard, b: OrganizeCard): number {
  return colorRank(a) - colorRank(b) || perceptualRank(a) - perceptualRank(b);
}

function compareWeight(a: OrganizeCard, b: OrganizeCard, descending = false): number {
  const wa = a.spool.remainingWeight;
  const wb = b.spool.remainingWeight;
  if (wa == null && wb == null) return 0;
  if (wa == null) return 1;
  if (wb == null) return -1;
  return descending ? wb - wa : wa - wb;
}

function groupValue(card: OrganizeCard, grouping: ArrangeGrouping): string {
  switch (grouping) {
    case "material-finish":
      return family(card);
    case "base-material":
      return basePolymer(card.spool.material);
    case "exact-material":
      return card.spool.material?.trim().toUpperCase() ?? "";
    case "brand":
      return card.spool.vendor?.trim().toUpperCase() ?? "";
    case "none":
      return "";
  }
}

function compareByKey(
  a: OrganizeCard,
  b: OrganizeCard,
  key: ArrangeSortKey,
  counts: Map<string, number>,
): number {
  switch (key) {
    case "material-popular":
      return (
        (counts.get(family(b)) ?? 0) - (counts.get(family(a)) ?? 0) ||
        collator.compare(family(a), family(b))
      );
    case "material-az":
      return collator.compare(family(a), family(b));
    case "color":
      return compareColor(a, b);
    case "brand":
      return collator.compare(a.spool.vendor ?? "", b.spool.vendor ?? "");
    case "weight-asc":
      return compareWeight(a, b, false);
    case "weight-desc":
      return compareWeight(a, b, true);
  }
}

function makeComparator(
  sortBy: readonly ArrangeSortKey[],
  counts: Map<string, number>,
): (a: OrganizeCard, b: OrganizeCard) => number {
  return (a, b) => {
    for (const key of sortBy) {
      const diff = compareByKey(a, b, key, counts);
      if (diff !== 0) return diff;
    }
    return (
      collator.compare(family(a), family(b)) ||
      compareColor(a, b) ||
      collator.compare(a.spool.material ?? "", b.spool.material ?? "") ||
      collator.compare(a.spool.vendor ?? "", b.spool.vendor ?? "") ||
      collator.compare(a.key, b.key)
    );
  };
}

/**
 * Plans every spool into the current storage. Units fill in the order they were added, front rows
 * first, and one row holds one material family. Spools confirmed in place do not move. Locked slots
 * are skipped. A spool with no room left has its place cleared.
 */
export function arrangeOrganizeSpools(
  state: OrganizeState,
  cards: readonly OrganizeCard[],
  options: ArrangeOptions = {},
): { state: OrganizeState; unplaced: number; unplacedBreakdown: { dry: number; open: number } } {
  const locked = new Set(
    (state.lockedSlots ?? []).map((loc) => formatShelfPosition(parseShelfPosition(loc))),
  );
  // Sizes come from the saved storage only: old locations outside it, whether another unit or a
  // tier or slot past its size, never become destinations. Units without a type were never added
  // as storage; older versions saved them when a spool was moved.
  const order = new Map<string, number>();
  for (const unit of state.unitOrder ?? []) {
    if (!order.has(unit)) order.set(unit, order.size);
  }
  const rows: Row[] = Object.entries(state.layout)
    .filter(([unit]) => Object.hasOwn(state.unitTypes, unit))
    .toSorted(([a], [b]) => {
      const ia = order.get(a);
      const ib = order.get(b);
      if (ia !== undefined && ib !== undefined) return ia - ib;
      if (ia !== undefined) return -1;
      if (ib !== undefined) return 1;
      return 0;
    })
    .flatMap(([unit, tiers]) =>
      Object.entries(tiers)
        .toSorted(([a], [b]) => collator.compare(a, b))
        .map(([tier, count]): Row => {
          const bin = !tier;
          const free = bin
            ? []
            : Array.from({ length: count }, (_, i) => i + 1).filter(
                (slot) => !locked.has(formatShelfPosition({ unit, tier, slot })),
              );
          return {
            unit,
            tier,
            free,
            bin,
            // A bin saved without a size has no limit.
            room: bin && count ? count : Infinity,
            dry: bin || tier === BOXES,
            depth: Math.max(0, (/, Row (\w)/.exec(tier)?.[1]?.charCodeAt(0) ?? 65) - 65),
          };
        }),
    );

  const preset = options.strategy ? ARRANGE_PRESETS[options.strategy] : undefined;
  const grouping =
    options.grouping ??
    preset?.grouping ??
    state.arrangeConfig?.grouping ??
    DEFAULT_ARRANGE_CONFIG.grouping;
  const sortBy = options.sortBy?.length
    ? options.sortBy
    : (preset?.sortBy ??
      (state.arrangeConfig?.sortBy.length
        ? state.arrangeConfig.sortBy
        : DEFAULT_ARRANGE_CONFIG.sortBy));

  const keepPlaced = options.keepPlaced ?? true;
  const plan = { ...state.plan };
  const moving: OrganizeCard[] = [];
  for (const card of cards) {
    if (!keepPlaced || card.status !== "placed" || !card.target) {
      if (
        options.skipEmpty &&
        card.spool.remainingWeight !== null &&
        card.spool.remainingWeight <= 0
      ) {
        plan[card.key] = "";
      } else {
        moving.push(card);
      }
      continue;
    }
    const { unit, tier, slot } = parseShelfPosition(card.target);
    const row = rows.find((item) => item.unit === unit && item.tier === tier);
    if (!row) continue;
    row.free = row.free.filter((free) => free !== slot);
    if (row.bin) row.room--;
    if (grouping !== "none") row.family ??= groupValue(card, grouping);
  }

  const counts = new Map<string, number>();
  if (sortBy.includes("material-popular")) {
    for (const card of cards) counts.set(family(card), (counts.get(family(card)) ?? 0) + 1);
  }
  const neutralsBack = options.neutralsBack ?? state.arrangeConfig?.neutralsBack ?? false;
  const smallSpoolsToBins =
    options.smallSpoolsToBins ?? state.arrangeConfig?.smallSpoolsToBins ?? false;
  const needsBin = ({ spool }: OrganizeCard): boolean =>
    smallSpoolsToBins &&
    spool.initialWeight != null &&
    spool.initialWeight > 0 &&
    spool.initialWeight <= 250;
  const NEUTRAL_COLORS = new Set<ColorFamily>(["White", "Black", "Gray"]);
  const isNeutralStandard = (card: OrganizeCard): boolean => {
    const hex = card.spool.colors[0];
    if (!hex || !NEUTRAL_COLORS.has(colorFamily(hex))) return false;
    // Standard grades (no specialty finish like Matte/Silk/Glitter/Glow) go to back rows.
    return family(card) === basePolymer(card.spool.material);
  };

  const ordered = moving.toSorted(makeComparator(sortBy, counts));
  const seen = new Set<string>();
  const firsts: OrganizeCard[] = [];
  const neutrals: OrganizeCard[] = [];
  const extras: OrganizeCard[] = [];
  for (const card of ordered) {
    const { vendor, material, colors } = card.spool;
    const same = JSON.stringify([vendor, material, colors]).toLowerCase();
    if (seen.has(same)) extras.push(card);
    else if (neutralsBack && isNeutralStandard(card)) neutrals.push(card);
    else firsts.push(card);
    seen.add(same);
  }

  const open = rows.filter((row) => !row.dry).toSorted((a, b) => a.depth - b.depth);
  const back = open.filter((row) => row.depth > 0).toSorted((a, b) => b.depth - a.depth);
  const dry = rows.filter((row) => row.dry);
  const bins = rows.filter((row) => row.bin);
  const customDry = new Set((state.dryMaterials ?? []).map((m) => m.trim().toUpperCase()));
  let unplaced = 0;
  const unplacedBreakdown = { dry: 0, open: 0 };
  const placementOrder = [...firsts, ...neutrals, ...extras];
  const prioritized = smallSpoolsToBins
    ? [...placementOrder.filter(needsBin), ...placementOrder.filter((card) => !needsBin(card))]
    : placementOrder;
  for (const card of prioritized) {
    const kind = family(card);
    const rowGroup = groupValue(card, grouping);
    const fits = (row: Row) => (row.bin ? row.room > 0 : row.free.length > 0);
    // Bins and boxes separate spools themselves; shelf rows follow the chosen grouping rule.
    const onShelf = () => {
      const rear =
        neutralsBack && isNeutralStandard(card)
          ? back.find(
              (row) =>
                fits(row) &&
                (grouping === "none" || row.family === rowGroup || row.family === undefined),
            )
          : undefined;
      return (
        rear ??
        (grouping === "none"
          ? open.find(fits)
          : (open.find((item) => fits(item) && item.family === rowGroup) ??
            open.find((item) => fits(item) && item.family === undefined)))
      );
    };
    const inDry = () => dry.find(fits);
    const inBin = () => bins.find(fits);
    const isSmall = needsBin(card);
    const isDry =
      SENSITIVE.test(card.spool.material?.trim().toUpperCase() ?? "") ||
      customDry.has(kind) ||
      customDry.has(basePolymer(card.spool.material));
    // 250g spools belong in totes/bins only — never on shelves or stands.
    const row = isSmall ? inBin() : isDry ? (inDry() ?? onShelf()) : (onShelf() ?? inDry());
    if (!row) {
      plan[card.key] = "";
      unplaced++;
      unplacedBreakdown[isSmall || isDry ? "dry" : "open"]++;
      continue;
    }
    if (!row.dry && grouping !== "none") row.family = rowGroup;
    if (row.bin) row.room--;
    plan[card.key] = formatShelfPosition({
      unit: row.unit,
      tier: row.tier,
      slot: row.bin ? 0 : row.free.shift()!,
    });
  }
  return { state: { ...state, plan }, unplaced, unplacedBreakdown };
}

/** Finds a destination for one spool while keeping everyone else's assigned space reserved. */
export function suggestOrganizeSpot(
  state: OrganizeState,
  cards: readonly OrganizeCard[],
  key: string,
): string | null {
  // Other spools with no place have nothing to reserve, and would otherwise be arranged first.
  const fixed = cards
    .filter((card) => card.key === key || card.target)
    .map((card): OrganizeCard => ({ ...card, status: card.key === key ? "pending" : "placed" }));
  return arrangeOrganizeSpools(state, fixed).state.plan[key] || null;
}
