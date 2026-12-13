/** Suggests a place for every spool: materials kept apart, colors together, extras further back. */
import { colorFamily, type ColorFamily } from "../core/color";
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

/**
 * Plans every spool into the current storage. Units fill in the order they were added, front rows
 * first, and one row holds one material family. Spools confirmed in place do not move. A spool with
 * no room left has its place cleared.
 */
export function arrangeOrganizeSpools(
  state: OrganizeState,
  cards: readonly OrganizeCard[],
): { state: OrganizeState; unplaced: number } {
  // Sizes come from the saved storage only: old locations outside it, whether another unit or a
  // tier or slot past its size, never become destinations. Units without a type were never added
  // as storage; older versions saved them when a spool was moved.
  const rows: Row[] = Object.entries(state.layout)
    .filter(([unit]) => Object.hasOwn(state.unitTypes, unit))
    .flatMap(([unit, tiers]) =>
      Object.entries(tiers)
        .toSorted(([a], [b]) => collator.compare(a, b))
        .map(([tier, count]): Row => ({
          unit,
          tier,
          free: Array.from({ length: count }, (_, i) => i + 1),
          bin: !tier,
          // A bin saved without a size has no limit.
          room: !tier && count ? count : Infinity,
          dry: !tier || tier === "Boxes",
          depth: Math.max(0, (/, Row (\w)/.exec(tier)?.[1]?.charCodeAt(0) ?? 65) - 65),
        })),
    );

  const plan = { ...state.plan };
  const moving: OrganizeCard[] = [];
  for (const card of cards) {
    if (card.status !== "placed" || !card.target) {
      moving.push(card);
      continue;
    }
    const { unit, tier, slot } = parseShelfPosition(card.target);
    const row = rows.find((item) => item.unit === unit && item.tier === tier);
    if (!row) continue;
    row.free = row.free.filter((free) => free !== slot);
    if (row.bin) row.room--;
    row.family ??= family(card);
  }

  const counts = new Map<string, number>();
  for (const card of cards) counts.set(family(card), (counts.get(family(card)) ?? 0) + 1);
  const ordered = moving.toSorted(
    (a, b) =>
      // The most common material gets the easiest places.
      counts.get(family(b))! - counts.get(family(a))! ||
      collator.compare(family(a), family(b)) ||
      colorRank(a) - colorRank(b) ||
      collator.compare(a.spool.material ?? "", b.spool.material ?? "") ||
      collator.compare(a.spool.vendor ?? "", b.spool.vendor ?? "") ||
      collator.compare(a.key, b.key),
  );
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
  let unplaced = 0;
  for (const card of [...firsts, ...extras]) {
    const kind = family(card);
    const fits = (row: Row) => (row.bin ? row.room > 0 : row.free.length > 0);
    // Bins and boxes separate spools themselves; a shelf row never mixes families.
    const onShelf = () =>
      open.find((item) => fits(item) && item.family === kind) ??
      open.find((item) => fits(item) && item.family === undefined);
    const inDry = () => dry.find(fits);
    const row = SENSITIVE.test(card.spool.material?.trim().toUpperCase() ?? "")
      ? (inDry() ?? onShelf())
      : (onShelf() ?? inDry());
    if (!row) {
      plan[card.key] = "";
      unplaced++;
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
  return { state: { ...state, plan }, unplaced };
}
