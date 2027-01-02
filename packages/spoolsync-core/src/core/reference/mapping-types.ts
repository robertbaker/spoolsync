export const REFERENCE_KEYS = [
  "id",
  "vendor",
  "name",
  "material",
  "colorName",
  "colorHex",
  "colorHexes",
  "diameter",
  "density",
  "nozzleTempMin",
  "nozzleTempMax",
  "nozzleTempRange",
  "bedTempMin",
  "bedTempMax",
  "bedTempRange",
  "initialWeight",
  "emptySpoolWeight",
  "price",
  "barcode",
  "url",
  "sourceUrl",
  "imageUrl",
  "dryingTemp",
  "dryingHours",
  "buyLinks",
] as const;
export type ReferenceKey = (typeof REFERENCE_KEYS)[number];

export type WeightUnitSetting = "g" | "kg" | "auto";

export interface ReferenceMapping {
  /**
   * Where the list of records is in a JSON document: a path such as `data.filaments`, `""` for a
   * document that is itself a list, or `"auto"` to look for the one list of objects. Ignored for
   * CSV.
   */
  records: string;
  /** Paths to try, in order, per key. The first one that holds a value wins. */
  fields: Partial<Record<ReferenceKey, readonly string[]>>;
  /** How to read a weight written as a bare number. `auto` reads 10 or less as kilograms. */
  weightUnit: WeightUnitSetting;
}
