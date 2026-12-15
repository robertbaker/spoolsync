import type { PlannedCreate, SpoolValues } from "../../core/comparison/types";
import { parseShelfPosition } from "../../core/shelf-position";

export const TIGERTAG_NOTE_LIMIT = 500;

export function enrichedNote(
  comment: string | null,
  values: Pick<SpoolValues, "location" | "price" | "purchasedOn" | "lotNr">,
  spoolmanId: number | undefined,
  purchaseUrl: string | null | undefined,
): string | null {
  const details: ReadonlyArray<readonly [label: string, value: string | null | undefined]> = [
    ["Location:", values.location],
    ["Price:", values.price == null ? null : `$${values.price.toFixed(2)}`],
    ["Purchased:", values.purchasedOn],
    ["Lot:", values.lotNr],
    ["Buy:", purchaseUrl],
  ];
  const additions = details.flatMap(([label, value]) =>
    value && !comment?.includes(label) ? [`${label} ${value}`] : [],
  );
  if (spoolmanId !== undefined && !comment) additions.push(`Spoolman #${spoolmanId}`);
  let result = comment;
  let length = Array.from(result ?? "").length;
  for (const addition of additions) {
    const suffix = result ? ` | ${addition}` : addition;
    const size = Array.from(suffix).length;
    if (length + size > TIGERTAG_NOTE_LIMIT) continue;
    result = (result ?? "") + suffix;
    length += size;
  }
  return result;
}

export function enrichmentTags(
  values: Partial<Pick<SpoolValues, "location" | "material" | "initialWeight" | "remainingWeight">>,
  metadata: PlannedCreate["metadata"],
): string[] {
  const tags = new Set(metadata?.tags);
  if (values.material) tags.add(values.material);
  if (values.location) {
    const { unit } = parseShelfPosition(values.location);
    if (unit) tags.add(unit);
  }
  const { initialWeight, remainingWeight } = values;
  if (initialWeight != null && initialWeight > 0 && initialWeight <= 250) tags.add("250g");
  if (remainingWeight != null && remainingWeight <= 0) tags.add("empty");
  return [...tags];
}

export function missingTags(existing: unknown, added: readonly string[]): string[] {
  const tags = new Set(Array.isArray(existing) ? existing : []);
  return added.filter((tag) => !tags.has(tag));
}
