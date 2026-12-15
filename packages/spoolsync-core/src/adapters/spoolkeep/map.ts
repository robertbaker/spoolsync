import type { CommonSpool } from "../../core/model";
import { toHex, toPositiveNumber, toText } from "../../core/normalize";
import type { SpoolKeepRecord } from "./schema";

export type SpoolKeepCondition = "new" | "used" | "none";

/**
 * SpoolKeep stores a colour name, or occasionally a hex code, in the same `color` field. A `#`
 * marks a hex code (`#rgb` or `#rrggbb`). Without one, six hex digits only count when at least one
 * is a digit, so colour words spelled with a-f ("Decade", "Facade", "Beaded") stay names.
 */
function colorFields(value: string | null | undefined): {
  name: string | null;
  colors: string[];
} {
  const text = toText(value);
  const isHex =
    text !== null &&
    (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(text) || /^(?=[a-f]*\d)[0-9a-f]{6}$/i.test(text));
  const hex = isHex ? toHex(text) : null;
  return { name: text, colors: hex ? [hex] : [] };
}

/** Notes, then the family when it adds to `exactType`. */
function commentText(record: SpoolKeepRecord): string | null {
  const family = toText(record.family);
  const exact = toText(record.exactType);
  const parts = [
    toText(record.note),
    family && exact && family.toLowerCase() !== exact.toLowerCase() ? `Family: ${family}` : null,
  ].filter((part): part is string => part !== null);
  return parts.length ? parts.join("\n") : null;
}

/**
 * Maps one stock entry. `index` is 1-based within the entry's expanded spools and `count` is how
 * many spools the entry expands to; a count of 1 keeps the backup's own ID.
 */
export function spoolKeepToCommon(
  record: SpoolKeepRecord,
  condition: SpoolKeepCondition,
  index: number,
  count: number,
): CommonSpool {
  const id = count === 1 ? record.id : `${record.id}:${condition}-${index}`;
  const { name, colors } = colorFields(record.color);
  return {
    source: "spoolkeep",
    sourceId: id,
    crossIds: { spoolkeepId: id },
    vendor: toText(record.brand),
    material: toText(record.exactType) ?? toText(record.family),
    name,
    colors,
    diameter: toPositiveNumber(record.diameter),
    density: null,
    nozzleTempMin: toPositiveNumber(record.nozzleTempMin),
    nozzleTempMax: toPositiveNumber(record.nozzleTempMax),
    bedTempMin: toPositiveNumber(record.bedTempMin),
    bedTempMax: toPositiveNumber(record.bedTempMax),
    upc: toText(record.reference),
    initialWeight: null,
    remainingWeight: null,
    emptySpoolWeight: null,
    location: null,
    price: record.price != null && record.price >= 0 ? record.price : null,
    purchasedOn: null,
    lotNr: null,
    finish: null,
    td: null,
    comment: commentText(record),
    archived: condition === "none",
    raw: record,
  };
}
