export interface ShelfPosition {
  unit: string;
  /** "Tier 2", "Tier 1, Row B", "Boxes", or empty when the location names no tier. */
  tier: string;
  /** 1-based slot; 0 when the location names none. */
  slot: number;
}

export const BOXES = "Boxes";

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
