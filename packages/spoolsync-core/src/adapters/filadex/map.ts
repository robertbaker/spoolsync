import type { CommonSpool } from "../../core/model";
import {
  toDate,
  toKilogramNumber,
  toNumber,
  toPositiveNumber,
  toText,
  uniqueHexes,
} from "../../core/normalize";
import type { FiladexRecord } from "./types";

/**
 * Filadex's catalog autofill adds the bed: `215°C / Bed 60°C`, `Bed 60°C / 215°C` or only `Bed
 * 60°C`.
 */
const BED_PART = /\bbed\b[^/;|]*/i;

/** `"200-220"`, `"210°C"` and `"215"` are all seen in the wild. */
export function parseTemp(value: unknown): {
  min: number | null;
  max: number | null;
} {
  const nozzle = (toText(value) ?? "").replace(BED_PART, "");
  const numbers = nozzle.match(/\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  if (!numbers.length) return { min: null, max: null };
  return { min: Math.min(...numbers), max: Math.max(...numbers) };
}

export function tempText(min: number | null, max: number | null): string {
  if (min === null && max === null) return "";
  return min === null || max === null || min === max ? String(min ?? max) : `${min}-${max}`;
}

export const bedPart = (value: unknown): string | null =>
  BED_PART.exec(toText(value) ?? "")?.[0].trim() ?? null;

/** The nozzle range as `tempText` writes it, keeping a bed part the record already had. */
export function printTempText(min: number | null, max: number | null, bed: string | null): string {
  const nozzle = tempText(min, max);
  return nozzle && bed ? `${nozzle} / ${bed}` : nozzle || bed || "";
}

export const round2 = (value: number) => Math.round(value * 100) / 100;

export function mapRecord(record: FiladexRecord, index: number): CommonSpool {
  const id =
    (typeof record["id"] === "string" && record["id"] !== "") || typeof record["id"] === "number"
      ? String(record["id"])
      : `row-${index + 1}`;
  const kg = toKilogramNumber(record["totalWeight"]);
  const initial = kg !== null && kg > 0 ? round2(kg * 1000) : null;
  const rawPercentage = toNumber(record["remainingPercentage"]);
  const percentage = rawPercentage === null ? null : Math.min(100, Math.max(0, rawPercentage));
  const temp = parseTemp(record["printTemp"]);
  return {
    source: "filadex",
    sourceId: id,
    crossIds: { filadexId: id },
    vendor: toText(record["manufacturer"]),
    material: toText(record["material"]),
    name: toText(record["colorName"]),
    colors: uniqueHexes([record["colorCode"]]),
    diameter: toPositiveNumber(record["diameter"]),
    // The API's filament list never returns density (it lives on the material catalog), so this
    // only reads a value SpoolSync wrote into a file; `density` stays out of SOURCE_FIELDS.
    density: toPositiveNumber(record["density"]),
    nozzleTempMin: temp.min,
    nozzleTempMax: temp.max,
    bedTempMin: null,
    bedTempMax: null,
    upc: toText(record["barcode"]),
    initialWeight: initial,
    remainingWeight: initial === null ? null : round2(initial * ((percentage ?? 100) / 100)),
    emptySpoolWeight: null,
    location: toText(record["storageLocation"]),
    price: toNumber(record["purchasePrice"]),
    purchasedOn: toDate(record["purchaseDate"]),
    lotNr: null,
    finish: null,
    td: null,
    comment: null,
    archived: false,
    raw: record,
  };
}
