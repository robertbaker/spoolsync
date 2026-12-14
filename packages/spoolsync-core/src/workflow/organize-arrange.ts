/** Suggests a place for every spool: materials kept apart, colors together, extras further back. */
import { colorFamily, hexToLab, type ColorFamily } from "../core/color";
import type { OrganizeCard, OrganizeState } from "./organize";
import { formatShelfPosition, parseShelfPosition } from "./organize-shelves";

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

/** "PLA+", "PLA-Matte" and "PLA Silk" are all PLA; PETG never counts as PLA. */
const family = ({ spool }: OrganizeCard) =>
  /^[A-Z]+/.exec(spool.material?.trim().toUpperCase() ?? "")?.[0] ?? "";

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

export type ArrangeStrategy = "material-color" | "brand-material" | "weight-asc";

export interface ArrangeOptions {
  /** When true, depleted spools (`remainingWeight <= 0`) are left unplaced. */
  skipEmpty?: boolean;
  /** When true (default), spools confirmed in place do not move. */
  keepPlaced?: boolean;
  /** Sorting order used when assigning spools to open slots (default `"material-color"`). */
  strategy?: ArrangeStrategy;
}

function compareColor(a: OrganizeCard, b: OrganizeCard): number {
  return colorRank(a) - colorRank(b) || perceptualRank(a) - perceptualRank(b);
}

function compareWeight(a: OrganizeCard, b: OrganizeCard): number {
  const wa = a.spool.remainingWeight ?? Infinity;
  const wb = b.spool.remainingWeight ?? Infinity;
  return wa === wb ? 0 : wa - wb;
}

function makeComparator(
  strategy: ArrangeStrategy,
  counts: Map<string, number>,
): (a: OrganizeCard, b: OrganizeCard) => number {
  const strategies: Record<ArrangeStrategy, (a: OrganizeCard, b: OrganizeCard) => number> = {
    "material-color": (a, b) =>
      // The most common material gets the easiest places.
      counts.get(family(b))! - counts.get(family(a))! ||
      collator.compare(family(a), family(b)) ||
      compareColor(a, b) ||
      collator.compare(a.spool.material ?? "", b.spool.material ?? "") ||
      collator.compare(a.spool.vendor ?? "", b.spool.vendor ?? "") ||
      collator.compare(a.key, b.key),
    "brand-material": (a, b) =>
      collator.compare(a.spool.vendor ?? "", b.spool.vendor ?? "") ||
      collator.compare(family(a), family(b)) ||
      compareColor(a, b) ||
      collator.compare(a.spool.material ?? "", b.spool.material ?? "") ||
      collator.compare(a.key, b.key),
    "weight-asc": (a, b) =>
      compareWeight(a, b) ||
      collator.compare(family(a), family(b)) ||
      compareColor(a, b) ||
      collator.compare(a.key, b.key),
  };
  return strategies[strategy];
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
            dry: bin || tier === "Boxes",
            depth: Math.max(0, (/, Row (\w)/.exec(tier)?.[1]?.charCodeAt(0) ?? 65) - 65),
          };
        }),
    );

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
    row.family ??= family(card);
  }

  const strategy = options.strategy ?? "material-color";
  const counts = new Map<string, number>();
  if (strategy === "material-color") {
    for (const card of cards) counts.set(family(card), (counts.get(family(card)) ?? 0) + 1);
  }
  const ordered = moving.toSorted(makeComparator(strategy, counts));
  const seen = new Set<string>();
  const firsts: OrganizeCard[] = [];
  const extras: OrganizeCard[] = [];
  for (const card of ordered) {
    const { vendor, material, colors } = card.spool;
    const same = JSON.stringify([vendor, material, colors]).toLowerCase();
    (seen.has(same) ? extras : firsts).push(card);
    seen.add(same);
  }

  const open = rows.filter((row) => !row.dry).toSorted((a, b) => a.depth - b.depth);
  const dry = rows.filter((row) => row.dry);
  const customDry = new Set((state.dryMaterials ?? []).map((m) => m.trim().toUpperCase()));
  let unplaced = 0;
  const unplacedBreakdown = { dry: 0, open: 0 };
  for (const card of [...firsts, ...extras]) {
    const kind = family(card);
    const fits = (row: Row) => (row.bin ? row.room > 0 : row.free.length > 0);
    // Bins and boxes separate spools themselves; a shelf row never mixes families.
    const onShelf = () =>
      open.find((item) => fits(item) && item.family === kind) ??
      open.find((item) => fits(item) && item.family === undefined);
    const inDry = () => dry.find(fits);
    const isDry =
      SENSITIVE.test(card.spool.material?.trim().toUpperCase() ?? "") || customDry.has(kind);
    const row = isDry ? (inDry() ?? onShelf()) : (onShelf() ?? inDry());
    if (!row) {
      plan[card.key] = "";
      unplaced++;
      unplacedBreakdown[isDry ? "dry" : "open"]++;
      continue;
    }
    if (!row.dry) row.family = kind;
    if (row.bin) row.room--;
    plan[card.key] = formatShelfPosition({
      unit: row.unit,
      tier: row.tier,
      slot: row.bin ? 0 : row.free.shift()!,
    });
  }
  return { state: { ...state, plan }, unplaced, unplacedBreakdown };
}
