/** Suggests a place for every spool: materials kept apart, colors together, extras further back. */
import { colorFamily, type ColorFamily } from "../../core/color";
import { formatShelfPosition, parseShelfPosition } from "../../core/shelf-position";
import { basePolymer, family, groupValue, makeComparator } from "./arrange-card-order";
import { ARRANGE_PRESETS, DEFAULT_ARRANGE_CONFIG, type ArrangeOptions } from "./arrange-config";
import { buildArrangeRows, type ArrangeRow } from "./arrange-rows";
import type { OrganizeCard, OrganizeState } from "./organize";

export {
  ARRANGE_GROUPINGS,
  ARRANGE_SORT_KEYS,
  ARRANGE_STRATEGIES,
  ARRANGE_PRESETS,
  DEFAULT_ARRANGE_CONFIG,
  type ArrangeGrouping,
  type ArrangeSortKey,
  type ArrangeConfig,
  type ArrangeStrategy,
  type ArrangeOptions,
} from "./arrange-config";

/** Materials that take up moisture quickly go to dryboxes and tubs first. */
const SENSITIVE = /^(TPU|TPE|PA|NYLON|PVA|BVOH|PC)(?![A-Z])/;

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
  const rows = buildArrangeRows(state);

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
  const needsDry = (card: OrganizeCard): boolean =>
    SENSITIVE.test(card.spool.material?.trim().toUpperCase() ?? "") ||
    customDry.has(family(card)) ||
    customDry.has(basePolymer(card.spool.material));
  let unplaced = 0;
  const unplacedBreakdown = { dry: 0, open: 0 };
  const placementOrder = [...firsts, ...neutrals, ...extras];
  const fits = (row: ArrangeRow) => (row.bin ? row.room > 0 : row.free.length > 0);
  const placed = new Set<string>();
  const place = (card: OrganizeCard, row: ArrangeRow, rowGroup: string) => {
    if (!row.dry && grouping !== "none") row.family = rowGroup;
    if (row.bin) row.room--;
    plan[card.key] = formatShelfPosition({
      unit: row.unit,
      tier: row.tier,
      slot: row.bin ? 0 : row.free.shift()!,
    });
    placed.add(card.key);
  };
  for (const card of placementOrder) {
    if (!needsBin(card)) continue;
    const row = bins.find(fits);
    if (row) place(card, row, "");
  }
  for (const card of placementOrder) {
    if (needsBin(card) || !needsDry(card)) continue;
    const row = dry.find(fits);
    if (row) place(card, row, "");
  }
  for (const card of placementOrder) {
    if (placed.has(card.key)) continue;
    const rowGroup = groupValue(card, grouping);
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
    const isSmall = needsBin(card);
    const isDry = needsDry(card);
    // 250g spools belong in totes/bins only — never on shelves or stands.
    const row = isSmall ? undefined : (onShelf() ?? dry.find(fits));
    if (!row) {
      plan[card.key] = "";
      unplaced++;
      unplacedBreakdown[isSmall || isDry ? "dry" : "open"]++;
      continue;
    }
    place(card, row, rowGroup);
  }
  return { state: { ...state, plan }, unplaced, unplacedBreakdown };
}

/** Finds a destination for one spool while keeping everyone else's assigned space reserved. */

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
