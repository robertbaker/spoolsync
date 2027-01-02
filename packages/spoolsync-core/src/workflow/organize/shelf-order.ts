import type { OrganizeState } from "./organize";

export const shelfCollator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/**
 * Display order matches auto-arrange: units in `unitOrder` first, then the rest of the saved layout
 * in the order it was added. Units outside the layout (old locations) follow by name.
 */
export function buildUnitOrderMap(
  unitOrder: readonly string[],
  layout: OrganizeState["layout"],
): Map<string, number> {
  const order = new Map<string, number>();
  for (const unit of [...unitOrder, ...Object.keys(layout)]) {
    if (!order.has(unit)) order.set(unit, order.size);
  }
  return order;
}

export function compareUnits(a: string, b: string, order: ReadonlyMap<string, number>): number {
  const ia = order.get(a);
  const ib = order.get(b);
  if (ia !== undefined && ib !== undefined) return ia - ib;
  if (ia !== undefined) return -1;
  if (ib !== undefined) return 1;
  return shelfCollator.compare(a, b);
}
