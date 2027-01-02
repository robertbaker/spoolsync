import { BOXES, formatShelfPosition, parseShelfPosition } from "../../core/shelf-position";
import { collator } from "./arrange-card-order";
import type { OrganizeState } from "./organize";

export interface ArrangeRow {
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

/** Build destinations only from saved storage, excluding locked slots. */
export function buildArrangeRows(state: OrganizeState): ArrangeRow[] {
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
  const rows: ArrangeRow[] = Object.entries(state.layout)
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
        .map(([tier, count]): ArrangeRow => {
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
  return rows;
}
