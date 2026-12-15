import { csvText } from "../../../file-formats/tabular";
import {
  GRAMS_PER_UNIT,
  validateMapping,
  type ColumnMapping,
  type MapField,
  type MapWeightUnit,
} from "./fields";
import type { SourceTable } from "./source-table";
import { parseFlag, parseHexColor, parseLooseNumber, safeText } from "./value-parsers";

// Public entry point: callers import the reading helpers from here.
export { MAX_MAPPER_ROWS, parseSourceTable } from "./source-table";
export type { SourceRow, SourceTable } from "./source-table";
export { parseFlag, parseHexColor, parseLooseNumber } from "./value-parsers";

/**
 * Turns a CSV or JSON file SpoolSync does not recognise into a Spoolman-format CSV, using a column
 * mapping the person confirmed. The result is a file to download, not an inventory: it is never
 * loaded as a service of its own (see docs/architecture.md, "Generic import column mapper").
 * Reasons are written in English, like every importer warning.
 */

// ---- Converting -----------------------------------------------------------------------------

export interface ConvertNote {
  /** 1-based number of the record: the first data row (or JSON record) is row 1. */
  row: number;
  reason: string;
}

export interface ConvertResult {
  csv: string;
  rowsRead: number;
  spoolCount: number;
  /** For each converted spool in order, the source row it came from. */
  sourceRows: number[];
  skipped: ConvertNote[];
  changed: ConvertNote[];
}

export interface ConvertOptions {
  weightUnit: MapWeightUnit;
}

const COLUMNS = [
  "id",
  "price",
  "initial_weight",
  "spool_weight",
  "remaining_weight",
  "location",
  "lot_nr",
  "comment",
  "archived",
  "filament.id",
  "filament.name",
  "filament.vendor.id",
  "filament.vendor.name",
  "filament.material",
  "filament.density",
  "filament.diameter",
  "filament.weight",
  "filament.color_hex",
  "filament.multi_color_hexes",
  "filament.multi_color_direction",
  "filament.article_number",
] as const;

const FIELD_NAMES: Record<MapField, string> = {
  vendor: "brand",
  material: "material",
  name: "name",
  color: "color",
  remainingWeight: "remaining weight",
  usedWeight: "used weight",
  initialWeight: "full spool weight",
  emptySpoolWeight: "empty spool weight",
  price: "price",
  location: "location",
  lotNr: "lot",
  comment: "notes",
  archived: "archived",
  diameter: "diameter",
  density: "density",
  articleNumber: "article number",
};

/** A single comma followed by three digits, which reads as a thousands group or a decimal. */
const AMBIGUOUS_GROUP = /^([^\d,.]*[+-]?\d{1,3}),(\d{3})(?=[^\d,.]*$)/;

const round = (value: number, digits = 2) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

/**
 * Converts the rows with a confirmed mapping. Rows that cannot become a spool are listed with the
 * reason; values that had to be dropped or reinterpreted are listed as adjustments. Throws when the
 * mapping itself is invalid, so a bad mapping can never produce a file.
 */
export function convertToSpoolmanCsv(
  table: SourceTable,
  mapping: ColumnMapping,
  options: ConvertOptions,
): ConvertResult {
  const check = validateMapping(mapping, table.headers);
  if (check.problems.length)
    throw new Error("The column mapping has problems; fix them before converting.");

  const skipped: ConvertNote[] = [];
  const changed: ConvertNote[] = [];
  const sourceRows: number[] = [];
  const output: Record<string, string | number>[] = [];
  const filamentIds = new Map<string, number>();
  const vendorIds = new Map<string, { id: number; name: string }>();
  const factor = GRAMS_PER_UNIT[options.weightUnit];

  for (const rowNumber of table.extraCellRows ?? [])
    changed.push({
      row: rowNumber,
      reason: "the row has more cells than the header has columns; the extra cells were ignored.",
    });

  table.rows.forEach((row, index) => {
    const rowNumber = index + 1;
    const cell = (field: MapField): string => {
      const header = mapping[field];
      return header !== undefined && Object.hasOwn(row, header) ? (row[header] ?? "").trim() : "";
    };
    const note = (reason: string) => changed.push({ row: rowNumber, reason });
    const number = (
      field: MapField,
      accept: (value: number) => boolean,
      why: string,
      commaIsDecimal = false,
    ): number | null => {
      const raw = cell(field);
      if (!raw) return null;
      // `1,250` is 1250 in grams but 1.25 in kilograms, pounds or ounces: nobody keeps a 1250 kg spool.
      const value = parseLooseNumber(commaIsDecimal ? raw.replace(AMBIGUOUS_GROUP, "$1.$2") : raw);
      if (value === null) {
        note(`${FIELD_NAMES[field]} "${raw.slice(0, 40)}" is not a number; left empty.`);
        return null;
      }
      if (!accept(value)) {
        note(`${FIELD_NAMES[field]} ${why}; left empty.`);
        return null;
      }
      return value;
    };
    const grams = (field: MapField): number | null => {
      const value = number(field, (candidate) => candidate >= 0, "is negative", factor !== 1);
      return value === null ? null : round(value * factor);
    };

    const vendorCell = cell("vendor");
    const material = cell("material");
    const name = cell("name");
    const mapped = (Object.keys(mapping) as MapField[]).some((field) => cell(field));
    if (!mapped) {
      skipped.push({ row: rowNumber, reason: "Every mapped column is empty." });
      return;
    }
    if (!vendorCell && !material && !name) {
      skipped.push({
        row: rowNumber,
        reason: "No brand, material, or name, so the spool cannot be told apart.",
      });
      return;
    }

    const initial = grams("initialWeight");
    const empty = grams("emptySpoolWeight");
    let remaining = grams("remainingWeight");
    let used = grams("usedWeight");
    if (remaining !== null && used !== null) {
      note("used weight ignored because remaining weight is also mapped and takes precedence.");
      used = null;
    }
    if (used !== null && initial === null) {
      note(
        "used weight needs a full spool weight to work out what is left; remaining weight left unknown.",
      );
      used = null;
    }
    if (used !== null && initial !== null) {
      if (used > initial)
        note("used weight is more than the full spool weight; remaining weight set to 0.");
      // Spoolman's importer rejects an empty `used_weight` cell, so the converter works it out here.
      remaining = round(Math.max(0, initial - used));
    }

    if (remaining !== null && initial !== null && remaining > initial)
      note("remaining weight is more than the full spool weight; check the weight unit.");

    const colors: string[] = [];
    const rawColor = cell("color");
    if (rawColor) {
      for (const part of rawColor.split(/[\s,;/|]+/).filter(Boolean)) {
        const hex = parseHexColor(part);
        if (hex) colors.push(hex);
        else note(`color "${part.slice(0, 20)}" is not a hex color; ignored.`);
      }
    }

    const flagText = cell("archived");
    const archived = parseFlag(flagText);
    if (archived === null)
      note(`archived "${flagText.slice(0, 20)}" is not yes or no; treated as not archived.`);

    const price = number("price", (value) => value >= 0, "is negative");
    const diameter = number(
      "diameter",
      (value) => value > 0 && value <= 10,
      "is outside 0 to 10 mm",
    );
    const density = number(
      "density",
      (value) => value > 0 && value <= 30,
      "is outside 0 to 30 g/cm3",
    );

    // Vendors match without regard to case; the first spelling seen names the vendor everywhere.
    let vendorEntry = vendorCell ? vendorIds.get(vendorCell.toLowerCase()) : undefined;
    if (vendorCell && !vendorEntry) {
      vendorEntry = { id: vendorIds.size + 1, name: vendorCell };
      vendorIds.set(vendorCell.toLowerCase(), vendorEntry);
    }
    const vendor = vendorEntry?.name ?? "";

    const filamentKey = [
      vendor,
      material,
      name,
      colors.join(","),
      diameter ?? "",
      density ?? "",
      cell("articleNumber"),
      initial ?? "",
    ].join("\u0000");
    let filamentId = filamentIds.get(filamentKey);
    if (filamentId === undefined) {
      filamentId = filamentIds.size + 1;
      filamentIds.set(filamentKey, filamentId);
    }
    const vendorId: number | "" = vendorEntry?.id ?? "";

    sourceRows.push(rowNumber);
    output.push({
      id: output.length + 1,
      price: price ?? "",
      initial_weight: initial ?? "",
      spool_weight: empty ?? "",
      remaining_weight: remaining ?? "",
      location: safeText(cell("location")),
      lot_nr: safeText(cell("lotNr")),
      comment: safeText(cell("comment")),
      archived: archived ? "true" : "false",
      "filament.id": filamentId,
      "filament.name": safeText(name),
      "filament.vendor.id": vendorId,
      "filament.vendor.name": safeText(vendor),
      "filament.material": safeText(material),
      "filament.density": density ?? "",
      "filament.diameter": diameter ?? "",
      "filament.weight": initial ?? "",
      "filament.color_hex": colors[0] ?? "",
      "filament.multi_color_hexes": colors.length > 1 ? colors.join(",") : "",
      "filament.multi_color_direction": colors.length > 1 ? "coaxial" : "",
      "filament.article_number": safeText(cell("articleNumber")),
    });
  });

  return {
    csv: csvText(output, COLUMNS),
    rowsRead: table.rows.length,
    spoolCount: output.length,
    sourceRows,
    skipped,
    changed,
  };
}

/** A few distinct non-empty example values per column, for the mapping table. */
export function sampleValues(table: SourceTable, header: string, count = 3): string[] {
  const samples: string[] = [];
  for (const row of table.rows) {
    const value = Object.hasOwn(row, header) ? (row[header] ?? "") : "";
    if (value && !samples.includes(value))
      samples.push(value.length > 40 ? `${value.slice(0, 39)}…` : value);
    if (samples.length >= count) break;
  }
  return samples;
}
